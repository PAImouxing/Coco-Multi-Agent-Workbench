export type CodexConnectionPath = 'relay_reattach' | 'relay_spawn' | 'standby_hit' | 'direct_spawn'

export type CodexTimingStage =
  | 'send_clicked'
  | 'connect_done'
  | 'thread_ready'
  | 'turn_dispatched'
  | 'first_text_delta'
  | 'first_frame_published'
  | 'first_paint'

export type CodexTimingDeltaMethod = 'item/agentMessage/delta' | 'item/plan/delta'

/** Scalar-only timing sample; never stores prompts, delta text, env values, tokens, or paths. */
export type CodexTimingSample = {
  timestamp: number
  sessionId?: string
  correlationId?: string
  stage: CodexTimingStage
  path?: CodexConnectionPath
  standbyMissReason?: string
  connectMs?: number
  initializeMs?: number
  threadOpenMs?: number
  openTotalMs?: number
  resumed?: boolean
  keptRunning?: boolean
  via?: 'start' | 'steer'
  dispatchMs?: number
  sinceClickMs?: number
  sinceDispatchMs?: number
  sinceConnectMs?: number
  sinceThreadReadyMs?: number
  publishMs?: number
  paintDelayMs?: number
  deltaMethod?: CodexTimingDeltaMethod
}

export type CodexTimingSummary = {
  count: number
  connectMsP50: number | null
  connectMsP95: number | null
  threadOpenMsP50: number | null
  threadOpenMsP95: number | null
  firstDeltaMsP50: number | null
  firstDeltaMsP95: number | null
  firstPaintMsP50: number | null
  firstPaintMsP95: number | null
  byPath: Record<CodexConnectionPath, number>
}
