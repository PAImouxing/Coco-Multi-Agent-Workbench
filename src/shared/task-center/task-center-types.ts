export type TaskVersionStamp = {
  versionLabel: string
  gitHeadSha: string | null
  dirtyFingerprint: string | null
  changedFilesCount: number
  excludedSensitiveCount?: number
  capturedAt: number
}

export type TaskEvidenceKind = 'chat' | 'flow' | 'file' | 'review' | 'repair' | 'verify' | 'link'

export type TaskTimelineGlyphKind = TaskEvidenceKind | 'clock'

export type TaskRepairState = 'submitted' | 'applied' | 'failed'

export type TaskVerificationCheck = {
  name: string
  passed: boolean
  exitCode: number | null
}

export type TaskEvidenceItem = {
  id: string
  kind: TaskEvidenceKind
  createdAt: number
  title: string
  detail: string
  refId: string
  versionLabel: string | null
  versionStamp?: TaskVersionStamp | null
  summaryLines: string[]
  repairState?: TaskRepairState
  relatedReviewId?: string
  reviewVerdict?: 'pass' | 'changes-requested' | 'blocked' | null
  verificationChecks?: TaskVerificationCheck[]
  verificationPassed?: boolean
  sourceSessionId?: string
  manuallyLinked?: boolean
}

export type TaskRecord = {
  id: string
  projectId: string
  projectName: string
  workspaceId: string
  workspaceName: string
  workDir: string
  branch: string
  title: string
  sessionId?: string
  createdAt: number
  updatedAt: number
  currentVersion: TaskVersionStamp | null
  evidence: TaskEvidenceItem[]
}

export type TaskDerivedStatus =
  | 'verified'
  | 'needs-reverify'
  | 'repair-submitted'
  | 'pending-review'
  | 'pending-verify'
  | 'unlinked'
  | 'scope-unknown'

export type TaskStatusTone = 'ok' | 'warn' | 'muted'

export type TaskAuditSourceRoute = 'chat' | 'timeline-pipeline' | 'cross-review'

export type TaskTimelineViewItem = {
  id: string
  kind: TaskTimelineGlyphKind
  createdAt: number | null
  title: string
  detail: string
  refId: string
  versionLabel: string
  summaryLines: string[]
  stale: boolean
  isChangeEvidence: boolean
  isProofEvidence: boolean
  repairState?: TaskRepairState
  relatedReviewId?: string
  reviewVerdict?: string
  sourceRoute?: TaskAuditSourceRoute
  sourceLabel?: string
  sourceSessionId?: string
  manuallyLinked?: boolean
}

export type TaskDerivedView = {
  status: TaskDerivedStatus
  statusLabel: string
  statusTone: TaskStatusTone
  summaryText: string
  currentVersionLabel: string
  hasStaleVerification: boolean
  items: TaskTimelineViewItem[]
}

export type TaskLinkCandidate = {
  projectId: string
  projectName: string
  workspaceId: string
  workspaceName: string
  workDir: string
  branch?: string
  sessionId: string
  title: string
  agentName: string
  updatedAt: number
}

export type TaskCenterListItem = {
  task: TaskRecord
  liveVersion: TaskVersionStamp | null
}

export type TaskCenterListResponse = {
  items: TaskCenterListItem[]
  checkedAt: number
}

export type TaskRecordEventInput = {
  taskId?: string
  projectId: string
  projectName: string
  workspaceId: string
  workspaceName: string
  workDir: string
  branch: string
  title: string
  sessionId?: string
  evidence: Omit<TaskEvidenceItem, 'id' | 'createdAt' | 'versionLabel' | 'versionStamp'> & {
    id?: string
    createdAt?: number
    versionLabel?: string | null
    versionStamp?: TaskVersionStamp | null
  }
  captureWorkspaceStamp?: boolean
}

export type TaskManualLinkRequest = {
  taskId?: string
  taskTitle?: string
  candidate: TaskLinkCandidate
}

export type TaskManualUnlinkRequest = {
  taskId: string
  evidenceId?: string
}

export type TaskCenterStoreFile = {
  schemaVersion: 1
  tasks: TaskRecord[]
}
