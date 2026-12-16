import type {
  CrossModelReviewEvent,
  CrossModelReviewRecord,
  CrossModelReviewRequest
} from '../../../shared/pipelines/cross-model-review-types'
import type {
  BotPipelineDefinition,
  PipelineCatalogSnapshot,
  PipelinePreflightReport,
  PipelineRunEvent,
  PipelineRunRecord
} from '../../../shared/pipelines/pipeline-types'
import type {
  TaskCenterListResponse,
  TaskManualLinkRequest,
  TaskManualUnlinkRequest,
  TaskRecord,
  TaskRecordEventInput
} from '../../../shared/task-center/task-center-types'

export type PipelineCustomAgentHint = {
  id: string
  name: string
  kind: 'cli' | 'web'
  commandOrUrl?: string
}

export type PipelinesApi = {
  list: () => Promise<BotPipelineDefinition[]>
  save: (definition: BotPipelineDefinition) => Promise<BotPipelineDefinition[]>
  delete: (id: string) => Promise<BotPipelineDefinition[]>
  listRuns: (pipelineId?: string) => Promise<PipelineRunRecord[]>
  catalog: (customAgents?: readonly PipelineCustomAgentHint[]) => Promise<PipelineCatalogSnapshot>
  preflight: (args: {
    definition: BotPipelineDefinition
    customAgents?: readonly PipelineCustomAgentHint[]
  }) => Promise<PipelinePreflightReport>
  startRun: (args: {
    definition: BotPipelineDefinition
    customAgents?: readonly PipelineCustomAgentHint[]
  }) => Promise<PipelineRunRecord>
  resumeRun: (args: {
    runId: string
    definition: BotPipelineDefinition
    customAgents?: readonly PipelineCustomAgentHint[]
  }) => Promise<PipelineRunRecord>
  rejectAndRerun: (args: {
    runId: string
    definition: BotPipelineDefinition
    feedback: string
    customAgents?: readonly PipelineCustomAgentHint[]
  }) => Promise<PipelineRunRecord>
  stopRun: (runId: string) => Promise<boolean>
  approveDiff: (runId: string) => Promise<PipelineRunRecord>
  keepBranch: (runId: string) => Promise<PipelineRunRecord>
  discardDiff: (runId: string) => Promise<PipelineRunRecord>
  readArtifact: (args: { runId: string; fileName: string }) => Promise<string>
  pickProjectDir: () => Promise<string | null>
  onEvent: (listener: (event: PipelineRunEvent) => void) => () => void
  startCrossModelReview: (request: CrossModelReviewRequest) => Promise<CrossModelReviewRecord>
  cancelCrossModelReview: (reviewId: string) => Promise<boolean>
  cancelCrossModelReviewByScope: (scope: {
    workDir: string
    sessionKey: string
  }) => Promise<boolean>
  listCrossModelReviews: (sessionKey?: string) => Promise<CrossModelReviewRecord[]>
  beginReviewTurn: (workDir: string) => Promise<string>
  hasWorkspaceGitDiff: (workDir: string, baselineId?: string) => Promise<boolean>
  onCrossReviewEvent: (listener: (event: CrossModelReviewEvent) => void) => () => void
  listTaskCenter: (options?: { checkLiveVersions?: boolean }) => Promise<TaskCenterListResponse>
  recordTaskEvidence: (input: TaskRecordEventInput) => Promise<TaskRecord>
  linkTaskSession: (request: TaskManualLinkRequest) => Promise<TaskRecord>
  unlinkTaskSession: (request: TaskManualUnlinkRequest) => Promise<TaskRecord | null>
  prewarmStandby?: (request: {
    agent: string
    workDir: string
    permissionMode?: 'ask' | 'auto'
  }) => Promise<{ started: boolean; reason?: string }>
  clearStandby?: (reason?: string) => Promise<void>
}
