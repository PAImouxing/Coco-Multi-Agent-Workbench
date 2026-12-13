export const TIMELINE_DEFAULT_WIDTH = 276
export const TIMELINE_MIN_WIDTH = 208
export const TIMELINE_MAX_WIDTH = 580

export type TimelineDialect = 'group' | 'pipeline' | 'task-audit' | 'automation'

export type TimelineTrack = 'trunk' | 'sub'

export type TimelineNodeKind =
  | 'user'
  | 'turn'
  | 'approval'
  | 'remote-ask'
  | 'sub-worker'
  | 'sub-fold'
  | 'step'
  | 'gate-fail'
  | 'retry-fix'
  | 'gate-pass'
  | 'auto-run'
  | 'auto-ok'
  | 'auto-skip'
  | 'auto-err'
  | 'audit-chat'
  | 'audit-flow'
  | 'audit-file'
  | 'audit-review'
  | 'audit-repair'
  | 'audit-verify'
  | 'audit-clock'
  | 'audit-link'

export type TimelineNodeState = 'done' | 'running' | 'waiting' | 'error' | 'skipped' | 'cancelled'

export type TimelineTone = 'ok' | 'alt' | 'wait' | 'err' | 'warn' | 'muted'

export type TimelineArcKind =
  | 'roundtrip'
  | 'broken'
  | 'inbound'
  | 'outbound'
  | 'pending'
  | 'retry'
  | 'sub-branch'

export type TimelineFilterKey = 'all' | 'exchange' | 'error'

export type TimelineFilterDef = {
  key: TimelineFilterKey
  label: string
  count: number
  isErr?: boolean
}

export type TimelineNode = {
  id: string
  anchorId: string
  kind: TimelineNodeKind
  track: TimelineTrack
  title: string
  subtitle?: string
  body: string
  time: string
  agent: string
  state: TimelineNodeState
  statusText?: string
  statusTone: TimelineTone
  isExchange: boolean
  isError: boolean
  provenUnsent?: boolean
  jumpLabel?: string
  jumpTargetId?: string
  sourceRoute?: string
  foldBadge?: string
  messageId?: string
  operationId?: string
  createdAt?: number
  durationText?: string
  durationEstimated?: boolean
}

export type TimelineArc = {
  id: string
  kind: TimelineArcKind
  fromIdx: number
  toIdx: number
  fromNodeId: string
  toNodeId: string
  agent: string
  durationText?: string
  durationEstimated?: boolean
  tone: TimelineTone
  foldBadge?: string
  lane: 0 | 1
  progress: 'opening' | 'complete'
}

export type TimelineGraph = {
  dialect: TimelineDialect
  nodes: TimelineNode[]
  arcs: TimelineArc[]
  filterDefs: TimelineFilterDef[]
}

export type TimelineRailMetrics = {
  tier: 'compact' | 'standard' | 'wide'
  railW: number
  commanderX: number
  trunkX: number
  laneXs: readonly [number, number]
  subX: number
  rowCyOffset: number
}

export type TimelineTransitionPlan = {
  isInitialHydration: boolean
  addedNodeIds: string[]
  addedTrunkNodeIds: string[]
  openedArcIds: string[]
  completedArcIds: string[]
  addedInstantArcIds: string[]
  commanderTargetNodeId: string | null
  commanderLeadLineTrunkNodeId: string | null
}
