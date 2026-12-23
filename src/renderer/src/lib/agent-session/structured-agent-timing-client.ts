import { useEffect } from 'react'

const SEND_CLICKED_EVENT = 'structured_agent_timing_send_clicked'
const TAB_OPENED_EVENT = 'structured_agent_timing_tab_opened'
const CREATE_DISPATCHED_EVENT = 'structured_agent_timing_create_dispatched'
const FIRST_PAINT_EVENT = 'structured_agent_timing_first_paint'
const MAX_TRACKED_ROWS = 256

type PendingRenderTurn = {
  agent: string
  correlationId: string
  clickedAt: number
}

const pendingBySession = new Map<string, PendingRenderTurn>()
const lastCorrelationByAgent = new Map<string, string>()
const paintedRows = new Set<string>()
let correlationSeq = 0

function createOpaqueCorrelationId(now: number): string {
  correlationSeq = (correlationSeq + 1) % 0xffffff
  const timePart = (Math.floor(now) >>> 0).toString(16).padStart(8, '0').slice(-8)
  const seqPart = correlationSeq.toString(16).padStart(4, '0').slice(-4)
  return `t-${timePart}${seqPart}`
}

function emitTimingEvent(
  name:
    | typeof SEND_CLICKED_EVENT
    | typeof TAB_OPENED_EVENT
    | typeof CREATE_DISPATCHED_EVENT
    | typeof FIRST_PAINT_EVENT,
  data: Record<string, string | number>
): void {
  try {
    if (typeof window === 'undefined') {
      return
    }
    window.api?.crashReports?.recordBreadcrumb?.({ name, data })
  } catch {
    // Diagnostics must never block user send or rendering.
  }
}

/** Records the user's send click with an opaque correlation token (zero prompt/path/credential data). */
export function reportStructuredAgentSendClicked(input: {
  agent: string
  sessionId?: string | null
  now?: number
}): string {
  const at = input.now ?? Date.now()
  const correlationId = createOpaqueCorrelationId(at)
  const sessionId = input.sessionId?.trim() || undefined
  if (lastCorrelationByAgent.size >= MAX_TRACKED_ROWS) {
    const oldestAgent = lastCorrelationByAgent.keys().next().value
    if (oldestAgent !== undefined) {
      lastCorrelationByAgent.delete(oldestAgent)
    }
  }
  lastCorrelationByAgent.set(input.agent, correlationId)
  if (sessionId) {
    if (pendingBySession.size >= MAX_TRACKED_ROWS) {
      const oldest = pendingBySession.keys().next().value
      if (oldest !== undefined) {
        pendingBySession.delete(oldest)
      }
    }
    pendingBySession.set(sessionId, { agent: input.agent, correlationId, clickedAt: at })
  }
  emitTimingEvent(SEND_CLICKED_EVENT, {
    agent: input.agent,
    ...(sessionId ? { sessionId } : {}),
    correlationId,
    at
  })
  return correlationId
}

function emitPrePrepareTimingEvent(
  eventName: typeof TAB_OPENED_EVENT | typeof CREATE_DISPATCHED_EVENT,
  input: { agent: string; sessionId?: string | null; correlationId?: string; now?: number }
): void {
  const sessionId = input.sessionId?.trim() || undefined
  const correlationId = input.correlationId?.trim() || lastCorrelationByAgent.get(input.agent)
  emitTimingEvent(eventName, {
    agent: input.agent,
    ...(sessionId ? { sessionId } : {}),
    ...(correlationId ? { correlationId } : {}),
    at: input.now ?? Date.now()
  })
}

export function reportStructuredAgentTabOpened(input: {
  agent: string
  sessionId?: string | null
  correlationId?: string
  now?: number
}): void {
  emitPrePrepareTimingEvent(TAB_OPENED_EVENT, input)
}

export function reportStructuredAgentCreateDispatched(input: {
  agent: string
  sessionId?: string | null
  correlationId?: string
  now?: number
}): void {
  emitPrePrepareTimingEvent(CREATE_DISPATCHED_EVENT, input)
}

/** Records the actual renderer paint frame when the first visible assistant text lands on screen. */
export function reportStructuredAgentFirstPaint(input: {
  sessionId?: string
  rowKey: string
  now?: number
}): boolean {
  const sessionId = input.sessionId?.trim()
  if (!sessionId) {
    return false
  }
  const dedupeKey = `${sessionId}\0${input.rowKey}`
  if (paintedRows.has(dedupeKey)) {
    return false
  }
  if (paintedRows.size >= MAX_TRACKED_ROWS) {
    paintedRows.clear()
  }
  paintedRows.add(dedupeKey)
  const pending = pendingBySession.get(sessionId)
  const at = input.now ?? Date.now()
  emitTimingEvent(FIRST_PAINT_EVENT, {
    ...(pending?.agent ? { agent: pending.agent } : {}),
    sessionId,
    ...(pending?.correlationId ? { correlationId: pending.correlationId } : {}),
    at
  })
  return true
}

/** Schedules first_paint reporting on the next animation frame after DOM commit; returns cleanup. */
export function scheduleStructuredAgentFirstPaint(
  sessionId: string,
  rowKey: string
): (() => void) | undefined {
  if (typeof requestAnimationFrame === 'function') {
    const id = requestAnimationFrame(() => {
      reportStructuredAgentFirstPaint({ sessionId, rowKey })
    })
    return () => cancelAnimationFrame(id)
  }
  reportStructuredAgentFirstPaint({ sessionId, rowKey })
  return undefined
}

export function useStructuredAgentFirstPaint(
  sessionId: string | undefined,
  rowKey: string,
  visible: boolean
): void {
  useEffect(
    () => (visible && sessionId ? scheduleStructuredAgentFirstPaint(sessionId, rowKey) : undefined),
    [visible, sessionId, rowKey]
  )
}
