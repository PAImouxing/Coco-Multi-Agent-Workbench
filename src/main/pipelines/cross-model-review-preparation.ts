import { resolve } from 'node:path'
import { access } from 'node:fs/promises'
import {
  isDesktopBridgeReviewIdentifier,
  selectCrossModelReviewer
} from '../../shared/pipelines/cross-model-review-rules'
import type {
  CrossModelReviewRecord,
  CrossModelReviewRequest
} from '../../shared/pipelines/cross-model-review-types'
import { buildPipelineModelCatalog } from './pipeline-model-catalog'
import type { CrossModelReviewServiceDeps } from './cross-model-review-service'
import type { PipelineModelOption } from '../../shared/pipelines/pipeline-types'
export async function resolveReviewer(
  request: CrossModelReviewRequest,
  { tokenStore, detectCli }: CrossModelReviewServiceDeps
) {
  if (
    isDesktopBridgeReviewIdentifier(request.reviewerModelId) ||
    isDesktopBridgeReviewIdentifier(request.authorAgentId)
  ) {
    throw new Error('全链路拦截：跨模型评审禁止使用 Gemini 桌面端桥接通道。')
  }
  const catalog = buildPipelineModelCatalog({
    tokens: await tokenStore.listSummaries(),
    customAgents: request.customAgents,
    detectCli: detectCli
  })
  const selection = selectCrossModelReviewer({
    models: catalog.models,
    authorAgentId: request.authorAgentId,
    authorModelName: request.authorModelName,
    preferredModelId: request.reviewerModelId
  })
  if (!selection.selected) {
    throw new Error(
      '当前本机未检测到可用的 CLI 引擎或官方 API Key，请先在「设置 → 代理与 API Key」配置。'
    )
  }

  if (request.reviewerModelId && selection.selected.id !== request.reviewerModelId) {
    throw new Error('所选评委已不可用，请重新选择')
  }
  if (
    request.triggeredAutomatically &&
    (selection.sameEngineFallback || selection.distinctEngineCount < 2)
  ) {
    throw new Error('单模型或同源评委仅允许手动复核')
  }
  const chosenModel = selection.selected
  return { chosenModel, sameEngineFallback: selection.sameEngineFallback }
}
export function prepareRecord(
  request: CrossModelReviewRequest,
  chosenModel: PipelineModelOption,
  sameEngineFallback: boolean,
  reviewId: string,
  startedAt: number,
  truncatedSections: string[],
  gitDiffIncluded: boolean,
  coverage: CrossModelReviewRecord['coverage']
) {
  const initialRecord: CrossModelReviewRecord = {
    reviewId,
    coverage: coverage,
    baselineId: request.baselineId,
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
    sameEngineFallback: sameEngineFallback,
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

  return initialRecord
}
export async function pathExists(target: string): Promise<boolean> {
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

export function getConcurrencyKey(
  request: Pick<CrossModelReviewRequest, 'workDir' | 'sessionKey'>
): string {
  const normalizedDir = request.workDir.trim() && resolve(request.workDir.trim()).toLowerCase()
  return normalizedDir || `session:${request.sessionKey}`
}
