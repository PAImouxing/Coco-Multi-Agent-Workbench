import type { CustomApiTokenProvider } from '../api-tokens/custom-api-tokens'

export const PIPELINE_MAX_STEPS = 10
export const PIPELINE_MAX_GATE_RETRIES = 2
export const PIPELINE_MAX_API_TOOL_ROUNDS = 12
export const PIPELINE_MAX_TOTAL_STEP_EXECUTIONS = 16
export const PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC = 300
export const PIPELINE_MAX_AGENT_TIMEOUT_SEC = 900
export const PIPELINE_DEFAULT_SHELL_TIMEOUT_SEC = 120
export const PIPELINE_MAX_SHELL_TIMEOUT_SEC = 600

export type PipelineStepKind = 'agent' | 'shell' | 'approval'
export type PipelineStepPermission = 'read-only' | 'workspace-write' | 'shell-gate' | 'human'
export type PipelineSlotRole = 'planner' | 'coder' | 'reviewer' | 'gate' | 'human'
export type PipelineModelChannel = 'cli' | 'api-token' | 'web'

export type PipelineFailureClass =
  | 'cli_missing'
  | 'auth_blocked'
  | 'gate_failed'
  | 'timeout'
  | 'cancelled'
  | 'agent_error'

export type PipelineIsolationKind = 'git-worktree' | 'snapshot-sandbox' | 'read-only'

export type PipelineRunStatus =
  | 'idle'
  | 'running'
  | 'awaiting_approval'
  | 'applied'
  | 'kept_branch'
  | 'discarded'
  | 'failed'
  | 'cancelled'

export type PipelineStepStatus = 'idle' | 'running' | 'done' | 'awaiting' | 'failed' | 'skipped'

export type PipelineModelOption = {
  /** 统一模型 ID，如 `cli:claude:default` 或 `api:<tokenId>:<modelId>` */
  id: string
  label: string
  channel: PipelineModelChannel
  provider: string
  /** CLI 命令名（仅 channel === 'cli'） */
  cliCommand?: string
  /** CLI 内建标识（如 claude / codex / gemini / antigravity / qwen-code / kimi / custom-cli） */
  cliId?: string
  /** CLI 驱动协议（默认 headless，支持标准 ACP JSON-RPC stdio） */
  cliProtocol?: 'headless' | 'acp'
  /** ACP 启动参数（如 ['--acp'] / ['acp'] / ['--profile', 'acp']） */
  acpArgs?: string[]
  /** 自定义 API 令牌 ID（仅 channel === 'api-token'） */
  tokenId?: string
  /** 自定义 API 令牌协议 */
  tokenProvider?: CustomApiTokenProvider
  /** 模型 ID（如 deepseek-chat / gpt-5 / claude-sonnet-4） */
  modelName?: string
  available: boolean
  supportsWrite: boolean
  disabledReason?: string
  modeNote: string
}

export type BotPipelineStep = {
  id: string
  kind: PipelineStepKind
  permission: PipelineStepPermission
  slotRole: PipelineSlotRole
  name: string
  description: string
  /** agent 步绑定的模型 ID（来自 PipelineModelOption.id） */
  modelId: string
  /** 步级覆盖模型名（可选） */
  modelOverride?: string
  /** agent 步指令提示词 */
  prompt: string
  /** 上一步输入契约说明或文件名 */
  inputArtifacts: string[]
  /** 本步期望落盘的产物文件名（如 01-plan.md） */
  outputArtifact: string
  /** shell 门禁命令（仅 kind === 'shell'） */
  command?: string
  /** 门禁失败时回退修复的步骤 ID（仅 kind === 'shell'） */
  retryTargetStepId?: string
  /** 门禁失败自动修复上限（硬限制 0..2） */
  maxRetries?: number
  /** 超时秒数（approval 步为 0） */
  timeoutSec: number
}

export type BotPipelineDefinition = {
  id: string
  name: string
  /** 目标项目目录（为空时在运行前提示选择） */
  projectDir: string
  /** 本次运行要达成的具体任务目标 */
  goal: string
  steps: BotPipelineStep[]
  createdAt: number
  updatedAt: number
}

export type PipelineStepExecutionRecord = {
  stepId: string
  name: string
  kind: PipelineStepKind
  permission: PipelineStepPermission
  modelId: string
  status: PipelineStepStatus
  attempt: number
  startedAt: number | null
  finishedAt: number | null
  durationMs: number
  exitCode: number | null
  outputArtifactPath: string | null
  outputPreview: string
  logTail: string
  failureClass: PipelineFailureClass | null
  errorMessage: string | null
}

export type PipelineDiffFile = {
  path: string
  status: 'added' | 'modified' | 'deleted'
  additions: number
  deletions: number
  patch: string
}

export type PipelineIsolationReceipt = {
  kind: PipelineIsolationKind
  sourceDir: string
  isolatedDir: string
  branchName: string | null
  cleanedUp: boolean
}

export type PipelineRunRecord = {
  id: string
  pipelineId: string
  pipelineName: string
  goal: string
  status: PipelineRunStatus
  createdAt: number
  updatedAt: number
  finishedAt: number | null
  totalExecutions: number
  activeStepIndex: number
  retryCountsByGateStep: Record<string, number>
  retryNotice: string | null
  rejectionFeedback: string | null
  artifactsDir: string
  isolation: PipelineIsolationReceipt | null
  steps: PipelineStepExecutionRecord[]
  diffs: PipelineDiffFile[]
  failureClass: PipelineFailureClass | null
  errorMessage: string | null
}

export type PipelinePreflightIssue = {
  level: 'error' | 'warning'
  stepId?: string
  code: 'no_models' | 'step_model_unavailable' | 'missing_project_dir' | 'non_git_fallback'
  message: string
}

export type PipelinePreflightReport = {
  ready: boolean
  hasWriteStep: boolean
  isGitRepo: boolean
  hasHeadCommit: boolean
  isolationKind: PipelineIsolationKind
  recommendedGateCommand: string | null
  detectedStackLabel: string | null
  readyAgentSteps: number
  totalAgentSteps: number
  issues: PipelinePreflightIssue[]
}

export type PipelineCatalogSnapshot = {
  models: PipelineModelOption[]
  cliCount: number
  apiTokenModelCount: number
}

export type PipelineRunEvent = {
  type: 'run-updated'
  run: PipelineRunRecord
}

export function clampPipelineTimeout(kind: PipelineStepKind, value: unknown): number {
  if (kind === 'approval') {
    return 0
  }
  const fallback =
    kind === 'shell' ? PIPELINE_DEFAULT_SHELL_TIMEOUT_SEC : PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC
  const max = kind === 'shell' ? PIPELINE_MAX_SHELL_TIMEOUT_SEC : PIPELINE_MAX_AGENT_TIMEOUT_SEC
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback
  }
  return Math.max(10, Math.min(max, Math.floor(value)))
}

export function clampPipelineRetries(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0
  }
  return Math.max(0, Math.min(PIPELINE_MAX_GATE_RETRIES, Math.floor(value)))
}

export function pipelineHasWriteStep(
  steps: readonly Pick<BotPipelineStep, 'permission'>[]
): boolean {
  return steps.some((step) => step.permission === 'workspace-write')
}
