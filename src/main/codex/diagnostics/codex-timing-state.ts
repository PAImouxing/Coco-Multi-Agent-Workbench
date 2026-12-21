import { startSpan } from '../../observability/tracer'
import { sanitizeTimingCorrelationId } from '../../runtime/agent-session/diagnostics/structured-agent-timing-diagnostics'
import type { CodexConnectionPath, CodexTimingSample } from './codex-timing-diagnostics-types'

export type CodexSessionTimingState = {
  path?: CodexConnectionPath
  correlationId?: string
  clickAt?: number
  connectDoneAt?: number
  connectMs?: number
  threadReadyAt?: number
  turnDispatchedAt?: number
  turnVia?: 'start' | 'steer'
  firstDeltaRecordedForTurn: boolean
  firstDeltaAt?: number
  pendingFirstFrame: boolean
  firstPaintRecordedForTurn: boolean
}

type PendingCodexClick = {
  clickAt: number
  correlationId?: string
}

const MAX_SAMPLES = 100
const MAX_TRACKED_SESSIONS = 200
const PENDING_CLICK_TTL_MS = 60_000

export const codexTimingSamples: CodexTimingSample[] = []
export const codexSessionTimingStates = new Map<string, CodexSessionTimingState>()
let pendingCodexClick: PendingCodexClick | null = null

export function sanitizeCodexMs(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0
  }
  return value
}

export function setPendingCodexClick(clickAt: number, correlationId?: string): void {
  pendingCodexClick = {
    clickAt,
    ...(correlationId ? { correlationId } : {})
  }
}

export function clearPendingCodexClick(): void {
  pendingCodexClick = null
}

export function claimPendingCodexClick(state: CodexSessionTimingState, now: number): void {
  if (state.clickAt !== undefined || !pendingCodexClick) {
    return
  }
  const pending = pendingCodexClick
  pendingCodexClick = null
  if (now - pending.clickAt <= PENDING_CLICK_TTL_MS && now >= pending.clickAt) {
    state.clickAt = pending.clickAt
    if (pending.correlationId) {
      state.correlationId = pending.correlationId
    }
  }
}

export function getOrCreateCodexSessionState(sessionId: string): CodexSessionTimingState {
  let state = codexSessionTimingStates.get(sessionId)
  if (!state) {
    // Why: bound per-session state map so long-lived desktop processes never leak memory.
    if (codexSessionTimingStates.size >= MAX_TRACKED_SESSIONS) {
      const oldestKey = codexSessionTimingStates.keys().next().value
      if (oldestKey !== undefined) {
        codexSessionTimingStates.delete(oldestKey)
      }
    }
    state = {
      firstDeltaRecordedForTurn: false,
      pendingFirstFrame: false,
      firstPaintRecordedForTurn: false
    }
    codexSessionTimingStates.set(sessionId, state)
  }
  return state
}

export function emitCodexTimingSample(sample: CodexTimingSample): void {
  try {
    if (codexTimingSamples.length >= MAX_SAMPLES) {
      codexTimingSamples.shift()
    }
    codexTimingSamples.push(sample)

    const attributes: Record<string, string | number | boolean> = {}
    for (const [key, value] of Object.entries(sample)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        attributes[key] = value
      }
    }

    const span = startSpan(`codex.timing.${sample.stage}`, { attributes })
    span.end()

    if (process.env.COCO_CODEX_TIMING_DEBUG === '1') {
      console.info('[codex-timing]', JSON.stringify(sample))
    }
  } catch {
    // Diagnostics must never interfere with session startup or streaming.
  }
}

export function recordCodexSendClicked(input: {
  sessionId?: string
  correlationId?: string
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const correlationId = sanitizeTimingCorrelationId(input.correlationId)
    if (input.sessionId) {
      const state = getOrCreateCodexSessionState(input.sessionId)
      state.clickAt = now
      if (correlationId) {
        state.correlationId = correlationId
      }
      state.firstDeltaRecordedForTurn = false
      state.firstDeltaAt = undefined
      state.pendingFirstFrame = false
      state.firstPaintRecordedForTurn = false
    } else {
      setPendingCodexClick(now, correlationId)
    }
    emitCodexTimingSample({
      timestamp: now,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      ...(correlationId ? { correlationId } : {}),
      stage: 'send_clicked'
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function recordCodexFirstPaint(input: {
  sessionId: string
  correlationId?: string
  now?: number
  onlyTracked?: boolean
}): boolean {
  try {
    const state = input.onlyTracked
      ? codexSessionTimingStates.get(input.sessionId)
      : getOrCreateCodexSessionState(input.sessionId)
    if (!state || state.firstPaintRecordedForTurn) {
      return false
    }
    state.firstPaintRecordedForTurn = true
    const now = input.now ?? Date.now()
    const correlationId = state.correlationId ?? sanitizeTimingCorrelationId(input.correlationId)
    const sinceClickMs =
      state.clickAt !== undefined ? sanitizeCodexMs(now - state.clickAt) : undefined
    const sinceDispatchMs =
      state.turnDispatchedAt !== undefined
        ? sanitizeCodexMs(now - state.turnDispatchedAt)
        : undefined
    const paintDelayMs =
      state.firstDeltaAt !== undefined ? sanitizeCodexMs(now - state.firstDeltaAt) : undefined
    emitCodexTimingSample({
      timestamp: now,
      sessionId: input.sessionId,
      ...(correlationId ? { correlationId } : {}),
      stage: 'first_paint',
      ...(state.path ? { path: state.path } : {}),
      ...(state.turnVia ? { via: state.turnVia } : {}),
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {}),
      ...(sinceDispatchMs !== undefined ? { sinceDispatchMs } : {}),
      ...(paintDelayMs !== undefined ? { paintDelayMs } : {})
    })
    return true
  } catch {
    return false
  }
}
