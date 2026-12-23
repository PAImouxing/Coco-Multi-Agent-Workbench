export type StructuredAgentConnectionPath =
  | 'relay_reattach'
  | 'relay_spawn'
  | 'standby_hit'
  | 'direct_spawn'

export type StructuredAgentTimingStage =
  | 'send_clicked'
  | 'tab_opened'
  | 'create_dispatched'
  | 'prepare_done'
  | 'connect_done'
  | 'handshake_done'
  | 'prompt_dispatched'
  | 'first_text_delta'
  | 'first_paint'
  | 'turn_completed'

/** Scalar-only timing sample; never stores prompts, delta text, env values, tokens, or paths. */
export type StructuredAgentTimingSample = {
  timestamp: number
  agent: string
  sessionId?: string
  correlationId?: string
  stage: StructuredAgentTimingStage
  path?: StructuredAgentConnectionPath
  standbyMissReason?: string
  prepareMs?: number
  connectMs?: number
  initializeMs?: number
  sessionOpenMs?: number
  handshakeTotalMs?: number
  sinceClickMs?: number
  sinceDispatchMs?: number
  sinceConnectMs?: number
  paintDelayMs?: number
  totalMs?: number
  resumed?: boolean
  cancelled?: boolean
}

export type StructuredAgentTimingSummary = {
  count: number
  clickToPrepareMsP50: number | null
  clickToPrepareMsP95: number | null
  prepareMsP50: number | null
  prepareMsP95: number | null
  connectMsP50: number | null
  connectMsP95: number | null
  handshakeMsP50: number | null
  handshakeMsP95: number | null
  firstDeltaMsP50: number | null
  firstDeltaMsP95: number | null
  firstPaintMsP50: number | null
  firstPaintMsP95: number | null
  clickToFirstPaintMsP50: number | null
  clickToFirstPaintMsP95: number | null
  byPath: Record<StructuredAgentConnectionPath, number>
}
