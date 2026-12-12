import {
  getConcurrencyKey,
  resolveReviewer,
  prepareRecord,
  pathExists
} from './cross-model-review-preparation'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import {
  getCustomApiTokenStore,
  type CustomApiTokenStore
} from '../api-tokens/custom-api-token-store'
import {
  CROSS_MODEL_REVIEW_LIMITS,
  type CrossModelReviewEvent,
  type CrossModelReviewRecord,
  type CrossModelReviewRequest
} from '../../shared/pipelines/cross-model-review-types'
import type { BotPipelineStep } from '../../shared/pipelines/pipeline-types'
import type { PipelineFetchImpl } from './pipeline-api-executor'
import { executePipelineAgentStep, type PipelineAgentStepRunner } from './pipeline-step-runner'
import {
  buildCrossModelReviewPrompt,
  parseCrossModelReviewOutput
} from './cross-model-review-prompt'
import * as reviewGit from './cross-model-review-git'
import { scheduleReviewTaskCenterProjection } from '../task-center/task-center-projectors'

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

function broadcastCrossModelReviewEvent(event: CrossModelReviewEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('pipelines:crossReviewEvent', event)
    }
  }
}

export class CrossModelReviewService {
  private readonly tokenStore: CrossModelReviewTokenStore
  private readonly detectCli?: (command: string) => string | null
  private readonly fetchImpl?: PipelineFetchImpl
  private readonly customAgentRunner?: PipelineAgentStepRunner
  private readonly gitDiffReader?: (workDir: string) => Promise<string>
  private readonly emitEvent: (event: CrossModelReviewEvent) => void
  private readonly activeByReviewId = new Map<
    string,
    { controller: AbortController; concurrencyKey: string; sessionKey: string }
  >()
  private readonly activeReviewIdByScope = new Map<string, string>()
  private readonly recordsBySession = new Map<string, CrossModelReviewRecord[]>()

  constructor(deps: CrossModelReviewServiceDeps) {
    this.tokenStore = deps.tokenStore
    this.detectCli = deps.detectCli
    this.fetchImpl = deps.fetchImpl
    this.customAgentRunner = deps.agentRunner
    this.gitDiffReader = deps.gitDiffReader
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
    if (!activeId || this.activeByReviewId.get(activeId)?.sessionKey !== scope.sessionKey) {
      return false
    }
    return this.cancelReview(activeId)
  }

  beginReviewTurn = reviewGit.beginReviewTurn
  async hasWorkspaceGitDiff(workDir: string, baselineId?: string): Promise<boolean> {
    return reviewGit.hasWorkspaceGitDiffReadOnly(workDir, baselineId)
  }

  private upsertRecord(record: CrossModelReviewRecord): void {
    const list = this.recordsBySession.get(record.sessionKey) ?? []
    const next = [record, ...list.filter((item) => item.reviewId !== record.reviewId)].slice(
      0,
      MAX_STORED_REVIEWS_PER_SESSION
    )
    this.recordsBySession.set(record.sessionKey, next)
    scheduleReviewTaskCenterProjection(record)
  }

  async startReview(request: CrossModelReviewRequest): Promise<CrossModelReviewRecord> {
    const concurrencyKey = getConcurrencyKey(request)
    if (this.activeReviewIdByScope.has(concurrencyKey)) {
      throw new Error('当前工作区已有跨模型评审正在运行，请等待完成或先取消后再试。')
    }

    const reviewId = `cmr_${randomUUID().slice(0, 12)}`
    const startedAt = Date.now()
    const shouldReadDiff = request.targetMode === 'workspace-diff' || request.includeGitDiff
    const controller = new AbortController()
    const artifactsDir = join(tmpdir(), 'coco-cross-review', reviewId)
    // Reserve the concurrency lock synchronously before the first await so back-to-back calls cannot race.
    this.activeByReviewId.set(reviewId, {
      controller,
      concurrencyKey,
      sessionKey: request.sessionKey
    })
    this.activeReviewIdByScope.set(concurrencyKey, reviewId)
    const timeout = setTimeout(
      () => controller.abort(new Error('评审超时')),
      Math.max(1, request.timeoutSec ?? CROSS_MODEL_REVIEW_LIMITS.defaultTimeoutSec) * 1000
    )
    let running: CrossModelReviewRecord | undefined
    const wait = <T>(work: Promise<T>): Promise<T> =>
      new Promise((accept, reject) => {
        const signal = controller.signal
        const cancel = () => reject(signal.reason)
        signal.addEventListener('abort', cancel, { once: true })
        work.then(accept, reject).finally(() => signal.removeEventListener('abort', cancel))
        if (signal.aborted) {
          cancel()
        }
      })
    try {
      const { chosenModel, sameEngineFallback } = await resolveReviewer(request, {
        tokenStore: this.tokenStore,
        detectCli: this.detectCli
      })
      const scope =
        shouldReadDiff && !this.gitDiffReader
          ? await wait(
              reviewGit.collectReviewDiff(
                request.workDir,
                request.targetMode === 'message' ? request.baselineId || 'missing' : undefined
              )
            )
          : undefined
      const gitDiffText =
        shouldReadDiff && this.gitDiffReader
          ? await wait(this.gitDiffReader(request.workDir))
          : (scope?.text ?? '')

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

      const initialRecord = prepareRecord(
        request,
        chosenModel,
        sameEngineFallback,
        reviewId,
        startedAt,
        truncatedSections,
        gitDiffIncluded,
        scope?.coverage
      )
      await wait(mkdir(artifactsDir, { recursive: true }))
      running = initialRecord
      this.upsertRecord(initialRecord)
      this.emitEvent({ type: 'started', record: initialRecord })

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

      controller.signal.throwIfAborted()
      const outcome = await wait(
        executePipelineAgentStep({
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
      )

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
      controller.signal.throwIfAborted()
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
    } catch (error) {
      if (!running) {
        throw error
      }
      const cancelled = controller.signal.aborted && controller.signal.reason?.name === 'AbortError'
      const failed: CrossModelReviewRecord = {
        ...running,
        status: cancelled ? 'cancelled' : 'failed',
        failureClass: cancelled ? 'cancelled' : 'agent_error',
        errorMessage: cancelled
          ? '评审已取消'
          : error instanceof Error
            ? error.message
            : '评审失败',
        finishedAt: Date.now(),
        durationMs: Date.now() - startedAt
      }
      this.upsertRecord(failed)
      this.emitEvent({ type: cancelled ? 'cancelled' : 'failed', record: failed })
      return failed
    } finally {
      clearTimeout(timeout)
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
