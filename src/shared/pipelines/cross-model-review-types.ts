import type { PipelineFailureClass, PipelineModelOption } from './pipeline-types'

export type CrossModelReviewGuardMode = 'manual' | 'smart-guard' | 'auto-repair'
export type CrossModelReviewTargetMode = 'message' | 'workspace-diff'
export type CrossModelReviewFocus = 'code-defects' | 'architecture' | 'fact-check'
export type CrossModelReviewSeverity = 'P0' | 'P1' | 'P2'
export type CrossModelReviewVerdict = 'pass' | 'changes-requested' | 'blocked'
export type CrossModelReviewStatus = 'idle' | 'running' | 'done' | 'failed' | 'cancelled'

export const CROSS_MODEL_REVIEW_LIMITS = {
  maxUserPromptChars: 4_000,
  maxAssistantChars: 16_000,
  maxGitDiffChars: 8_000,
  defaultTimeoutSec: 180,
  maxAutoRepairRoundsPerTurn: 1
} as const

export type CrossModelReviewFinding = {
  severity: CrossModelReviewSeverity
  title: string
  detail: string
  suggestion: string
}

export type ReviewCoverage = { included: string[]; excluded: string[]; scope: string }

export type CrossModelReviewRequest = {
  baselineId?: string
  /** 会话键（用于结果留存与并发隔离） */
  sessionKey: string
  /** 工作区绝对路径（可选，空则仅审纯文本且跳过工作区指纹与 git diff） */
  workDir: string
  targetMode: CrossModelReviewTargetMode
  /** 被审结构化消息 ID（可选） */
  messageId?: string
  /** 当前主对话引擎标识（如 claude / codex / antigravity） */
  authorAgentId: string
  authorModelName?: string
  /** 可选指定评委模型 ID（留空时自动选首个异模型） */
  reviewerModelId?: string
  focus: CrossModelReviewFocus
  includeGitDiff: boolean
  userPrompt?: string
  assistantMarkdown?: string
  customSnippet?: string
  /** 由智能护航/全自动托管触发时标 true，便于前端展示触发来源 */
  triggeredAutomatically?: boolean
  timeoutSec?: number
  customAgents?: readonly {
    id: string
    name: string
    kind: 'cli' | 'web'
    commandOrUrl?: string
  }[]
}

export type CrossModelReviewRecord = {
  coverage?: ReviewCoverage
  baselineId?: string
  reviewId: string
  sessionKey: string
  workDir: string
  targetMode: CrossModelReviewTargetMode
  messageId?: string
  authorAgentId: string
  reviewerModelId: string
  reviewerLabel: string
  reviewerTransport: string
  focus: CrossModelReviewFocus
  includeGitDiff: boolean
  triggeredAutomatically: boolean
  sameEngineFallback: boolean
  status: CrossModelReviewStatus
  verdict: CrossModelReviewVerdict | null
  summary: string
  findings: CrossModelReviewFinding[]
  rawMarkdown: string
  truncatedSections: string[]
  gitDiffIncluded: boolean
  workspaceClean: boolean
  workspaceMutationWarning: string | null
  failureClass: PipelineFailureClass | null
  errorMessage: string | null
  startedAt: number
  finishedAt: number | null
  durationMs: number
}

export type CrossModelReviewEvent = {
  type: 'started' | 'completed' | 'failed' | 'cancelled'
  record: CrossModelReviewRecord
}

export type CrossModelReviewerSelection = {
  selected: PipelineModelOption | null
  candidates: PipelineModelOption[]
  distinctEngineCount: number
  sameEngineFallback: boolean
}
