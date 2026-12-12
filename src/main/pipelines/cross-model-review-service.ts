import { randomUUID } from 'node:crypto'
import { access, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import {
  getCustomApiTokenStore,
  type CustomApiTokenStore
} from '../api-tokens/custom-api-token-store'
import { selectCrossModelReviewer } from '../../shared/pipelines/cross-model-review-rules'
import {
  CROSS_MODEL_REVIEW_LIMITS,
  type CrossModelReviewEvent,
  type CrossModelReviewRecord,
  type CrossModelReviewRequest
} from '../../shared/pipelines/cross-model-review-types'
import type { BotPipelineStep } from '../../shared/pipelines/pipeline-types'
import type { PipelineFetchImpl } from './pipeline-api-executor'
import { buildPipelineModelCatalog } from './pipeline-model-catalog'
import { executePipelineAgentStep, type PipelineAgentStepRunner } from './pipeline-step-runner'
import {
  buildCrossModelReviewPrompt,
  parseCrossModelReviewOutput
} from './cross-model-review-prompt'
import { hasWorkspaceGitDiffReadOnly, readWorkspaceGitDiffReadOnly } from './cross-model-review-git'

const MAX_STORED_REVIEWS_PER_SESSION = 20

export type CrossModelReviewTokenStore = Pick<CustomApiTokenStore, 'listSummaries' | 'resolveById'>

export type CrossModelReviewServiceDeps = {
  tokenStore: CrossModelReviewTokenStore
  detectCli?: (command: string) => string | null
  fetchImpl?: PipelineFetchImpl
  agentRunner?: PipelineAgentStepRunner
  gitDiffReader?: (workDir: string) => Promise<string>
  emitEvent?: (event: CrossModelReviewEvent) => void
}

async function pathExists(target: string): Promise<boolean> {
  if (!target) {
    return false
  }
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

function broadcastCrossModelReviewEvent(event: CrossModelReviewEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('pipelines:crossReviewEvent', event)
    }
  }
}

function getConcurrencyKey(
  request: Pick<CrossModelReviewRequest, 'workDir' | 'sessionKey'>
): string {
  const normalizedDir = request.workDir.trim().toLowerCase()
  return normalizedDir || `session:${request.sessionKey}`
}

export class CrossModelReviewService {
  private readonly tokenStore: CrossModelReviewTokenStore
  private readonly detectCli?: (command: string) => string | null
  private readonly fetchImpl?: PipelineFetchImpl
  private readonly customAgentRunner?: PipelineAgentStepRunner
  private readonly gitDiffReader: (workDir: string) => Promise<string>
  private readonly emitEvent: (event: CrossModelReviewEvent) => void
  private readonly activeByReviewId = new Map<
    string,
    { controller: AbortController; concurrencyKey: string }
  >()
  private readonly activeReviewIdByScope = new Map<string, string>()
  private readonly recordsBySession = new Map<string, CrossModelReviewRecord[]>()

  constructor(deps: CrossModelReviewServiceDeps) {
    this.tokenStore = deps.tokenStore
    this.detectCli = deps.detectCli
    this.fetchImpl = deps.fetchImpl
    this.customAgentRunner = deps.agentRunner
    this.gitDiffReader = deps.gitDiffReader ?? readWorkspaceGitDiffReadOnly
    this.emitEvent = deps.emitEvent ?? broadcastCrossModelReviewEvent
  }

  listReviews(sessionKey?: string): CrossModelReviewRecord[] {
    if (sessionKey) {
      return [...(this.recordsBySession.get(sessionKey) ?? [])]
    }
    const all: CrossModelReviewRecord[] = []
    for (const rows of this.recordsBySession.values()) {
      all.push(...rows)
    }
    return all.sort((a, b) => b.startedAt - a.startedAt)
  }

  cancelReview(reviewId: string): boolean {
    const active = this.activeByReviewId.get(reviewId)
    if (!active) {
      return false
    }
    active.controller.abort()
    return true
  }

  cancelByScope(scope: { workDir: string; sessionKey: string }): boolean {
    const key = getConcurrencyKey(scope)
    const activeId = this.activeReviewIdByScope.get(key)
    if (!activeId) {
      return false
    }
    return this.cancelReview(activeId)
  }

  async hasWorkspaceGitDiff(workDir: string): Promise<boolean> {
    return hasWorkspaceGitDiffReadOnly(workDir)
  }

  private upsertRecord(record: CrossModelReviewRecord): void {
    const list = this.recordsBySession.get(record.sessionKey) ?? []
    const next = [record, ...list.filter((item) => item.reviewId !== record.reviewId)].slice(
      0,
      MAX_STORED_REVIEWS_PER_SESSION
    )
    this.recordsBySession.set(record.sessionKey, next)
  }

  async startReview(request: CrossModelReviewRequest): Promise<CrossModelReviewRecord> {
    const concurrencyKey = getConcurrencyKey(request)
    if (this.activeReviewIdByScope.has(concurrencyKey)) {
      throw new Error('当前工作区已有跨模型评审正在运行，请等待完成或先取消后再试。')
    }

    const catalog = buildPipelineModelCatalog({
      tokens: this.tokenStore.listSummaries(),
      customAgents: request.customAgents,
      detectCli: this.detectCli
    })
    const selection = selectCrossModelReviewer({
      models: catalog.models,
      authorAgentId: request.authorAgentId,
      preferredModelId: request.reviewerModelId
    })
    if (!selection.selected) {
      throw new Error(
        '当前本机未检测到可用的 CLI 引擎或官方 API Key，请先在「设置 → 代理与 API Key」配置。'
      )
    }

    const chosenModel = selection.selected
    const reviewId = `cmr_${randomUUID().slice(0, 12)}`
    const startedAt = Date.now()
    const shouldReadDiff = request.targetMode === 'workspace-diff' || request.includeGitDiff
    const gitDiffText = shouldReadDiff ? await this.gitDiffReader(request.workDir) : ''

    if (
      request.targetMode === 'workspace-diff' &&
      !gitDiffText.trim() &&
      !(request.customSnippet ?? '').trim()
    ) {
      throw new Error('当前工作区暂无 git diff，且未粘贴待审代码片段。')
    }
    if (
      request.targetMode === 'message' &&
      !(request.assistantMarkdown ?? '').trim() &&
      !gitDiffText.trim()
    ) {
      throw new Error('未读取到可评审的回复正文。')
    }

    const { prompt, truncatedSections, gitDiffIncluded } = buildCrossModelReviewPrompt({
      request,
      gitDiffText
    })

    const initialRecord: CrossModelReviewRecord = {
      reviewId,
      sessionKey: request.sessionKey,
      workDir: request.workDir,
      targetMode: request.targetMode,
      messageId: request.messageId,
      authorAgentId: request.authorAgentId,
      reviewerModelId: chosenModel.id,
      reviewerLabel: chosenModel.label,
      reviewerTransport:
        chosenModel.channel === 'api-token'
          ? '官方 API'
          : chosenModel.cliProtocol === 'acp'
            ? 'ACP 只读'
            : 'CLI 无头',
      focus: request.focus,
      includeGitDiff: request.includeGitDiff,
      triggeredAutomatically: Boolean(request.triggeredAutomatically),
      sameEngineFallback: selection.sameEngineFallback,
      status: 'running',
      verdict: null,
      summary: '',
      findings: [],
      rawMarkdown: '',
      truncatedSections,
      gitDiffIncluded,
      workspaceClean: true,
      workspaceMutationWarning: null,
      failureClass: null,
      errorMessage: null,
      startedAt,
      finishedAt: null,
      durationMs: 0
    }

    const controller = new AbortController()
    this.activeByReviewId.set(reviewId, { controller, concurrencyKey })
    this.activeReviewIdByScope.set(concurrencyKey, reviewId)
    this.upsertRecord(initialRecord)
    this.emitEvent({ type: 'started', record: initialRecord })

    const artifactsDir = join(tmpdir(), 'coco-cross-review', reviewId)
    await mkdir(artifactsDir, { recursive: true })
    const effectiveWorkDir = (await pathExists(request.workDir)) ? request.workDir : artifactsDir

    const step: BotPipelineStep = {
      id: reviewId,
      kind: 'agent',
      permission: 'read-only',
      slotRole: 'reviewer',
      name: '单聊跨模型只读评审',
      description: '单聊单步只读跨模型评审',
      modelId: chosenModel.id,
      prompt,
      inputArtifacts: [],
      outputArtifact: 'review.md',
      timeoutSec: request.timeoutSec ?? CROSS_MODEL_REVIEW_LIMITS.defaultTimeoutSec
    }

    try {
      const outcome = await executePipelineAgentStep({
        step,
        model: chosenModel,
        workDir: effectiveWorkDir,
        artifactsDir,
        prompt,
        signal: controller.signal,
        tokenStore: this.tokenStore,
        fetchImpl: this.fetchImpl,
        customAgentRunner: this.customAgentRunner
      })

      const finishedAt = Date.now()
      const durationMs = Math.max(1, outcome.durationMs || finishedAt - startedAt)

      if (!outcome.ok) {
        const isCancelled = controller.signal.aborted || outcome.failureClass === 'cancelled'
        const mutationDetected = Boolean(
          outcome.errorMessage && outcome.errorMessage.includes('只读步骤越权改动了目标目录文件')
        )
        const finalRecord: CrossModelReviewRecord = {
          ...initialRecord,
          status: isCancelled ? 'cancelled' : 'failed',
          workspaceClean: !mutationDetected,
          workspaceMutationWarning: mutationDetected ? (outcome.errorMessage ?? null) : null,
          failureClass: isCancelled ? 'cancelled' : (outcome.failureClass ?? 'agent_error'),
          errorMessage: isCancelled ? '评审已取消' : (outcome.errorMessage ?? '跨模型评审执行失败'),
          finishedAt,
          durationMs
        }
        this.upsertRecord(finalRecord)
        this.emitEvent({ type: isCancelled ? 'cancelled' : 'failed', record: finalRecord })
        return finalRecord
      }

      const rawMarkdown =
        outcome.outputArtifactPath && (await pathExists(outcome.outputArtifactPath))
          ? await readFile(outcome.outputArtifactPath, 'utf8')
          : (outcome.outputPreview ?? '')
      const parsed = parseCrossModelReviewOutput(rawMarkdown)

      const completedRecord: CrossModelReviewRecord = {
        ...initialRecord,
        status: 'done',
        verdict: parsed.verdict,
        summary: parsed.summary,
        findings: parsed.findings,
        rawMarkdown,
        workspaceClean: true,
        workspaceMutationWarning: null,
        finishedAt,
        durationMs
      }
      this.upsertRecord(completedRecord)
      this.emitEvent({ type: 'completed', record: completedRecord })
      return completedRecord
    } finally {
      this.activeByReviewId.delete(reviewId)
      if (this.activeReviewIdByScope.get(concurrencyKey) === reviewId) {
        this.activeReviewIdByScope.delete(concurrencyKey)
      }
      try {
        await rm(artifactsDir, { recursive: true, force: true })
      } catch {
        // Ignore temp artifact cleanup errors on Windows file lock races
      }
    }
  }
}

let sharedCrossModelReviewService: CrossModelReviewService | null = null

export function getCrossModelReviewService(): CrossModelReviewService {
  if (!sharedCrossModelReviewService) {
    sharedCrossModelReviewService = new CrossModelReviewService({
      tokenStore: getCustomApiTokenStore()
    })
  }
  return sharedCrossModelReviewService
}
