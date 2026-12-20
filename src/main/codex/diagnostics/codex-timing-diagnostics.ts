import { startSpan } from '../../observability/tracer'
import { summarizeCodexTimingSamples } from './codex-timing-summary'
import {
  markStructuredAgentPromptDispatched,
  recordStructuredAgentConnectDone,
  recordStructuredAgentFirstTextDelta,
  recordStructuredAgentHandshakeDone
} from '../../runtime/agent-session/diagnostics/structured-agent-timing-diagnostics'
import type {
  CodexConnectionPath,
  CodexTimingDeltaMethod,
  CodexTimingSample,
  CodexTimingSummary
} from './codex-timing-diagnostics-types'

export type {
  CodexConnectionPath,
  CodexTimingDeltaMethod,
  CodexTimingSample,
  CodexTimingStage,
  CodexTimingSummary
} from './codex-timing-diagnostics-types'

type SessionTimingState = {
  path?: CodexConnectionPath
  connectDoneAt?: number
  connectMs?: number
  threadReadyAt?: number
  turnDispatchedAt?: number
  turnVia?: 'start' | 'steer'
  firstDeltaRecordedForTurn: boolean
  firstDeltaAt?: number
  pendingFirstFrame: boolean
}

const MAX_SAMPLES = 100
const MAX_TRACKED_SESSIONS = 200

const samples: CodexTimingSample[] = []
const sessionStates = new Map<string, SessionTimingState>()

function sanitizeMs(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0
  }
  return value
}

function getOrCreateSessionState(sessionId: string): SessionTimingState {
  let state = sessionStates.get(sessionId)
  if (!state) {
    // Why: bound per-session state map so long-lived desktop processes never leak memory.
    if (sessionStates.size >= MAX_TRACKED_SESSIONS) {
      const oldestKey = sessionStates.keys().next().value
      if (oldestKey !== undefined) {
        sessionStates.delete(oldestKey)
      }
    }
    state = {
      firstDeltaRecordedForTurn: false,
      pendingFirstFrame: false
    }
    sessionStates.set(sessionId, state)
  }
  return state
}

function emitSample(sample: CodexTimingSample): void {
  try {
    if (samples.length >= MAX_SAMPLES) {
      samples.shift()
    }
    samples.push(sample)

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

export function recordCodexConnectDone(input: {
  sessionId?: string
  path: CodexConnectionPath
  connectMs: number
  standbyMissReason?: string
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const connectMs = sanitizeMs(input.connectMs)
    if (input.sessionId) {
      const state = getOrCreateSessionState(input.sessionId)
      state.path = input.path
      state.connectDoneAt = now
      state.connectMs = connectMs
    }
    emitSample({
      timestamp: now,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      stage: 'connect_done',
      path: input.path,
      ...(input.standbyMissReason ? { standbyMissReason: input.standbyMissReason } : {}),
      connectMs
    })
    recordStructuredAgentConnectDone({
      agent: 'codex',
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      path: input.path,
      connectMs,
      ...(input.standbyMissReason ? { standbyMissReason: input.standbyMissReason } : {}),
      now
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function recordCodexThreadReady(input: {
  sessionId: string
  path?: CodexConnectionPath
  connectMs?: number
  initializeMs: number
  threadOpenMs: number
  openTotalMs: number
  resumed: boolean
  keptRunning: boolean
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const state = getOrCreateSessionState(input.sessionId)
    const resolvedPath = input.path ?? state.path
    const resolvedConnectMs =
      input.connectMs !== undefined ? sanitizeMs(input.connectMs) : state.connectMs
    if (resolvedPath) {
      state.path = resolvedPath
    }
    if (resolvedConnectMs !== undefined) {
      state.connectMs = resolvedConnectMs
    }
    state.threadReadyAt = now
    const sinceConnectMs =
      state.connectDoneAt !== undefined ? sanitizeMs(now - state.connectDoneAt) : undefined
    emitSample({
      timestamp: now,
      sessionId: input.sessionId,
      stage: 'thread_ready',
      ...(resolvedPath ? { path: resolvedPath } : {}),
      ...(resolvedConnectMs !== undefined ? { connectMs: resolvedConnectMs } : {}),
      initializeMs: sanitizeMs(input.initializeMs),
      threadOpenMs: sanitizeMs(input.threadOpenMs),
      openTotalMs: sanitizeMs(input.openTotalMs),
      resumed: input.resumed,
      keptRunning: input.keptRunning,
      ...(sinceConnectMs !== undefined ? { sinceConnectMs } : {})
    })
    recordStructuredAgentHandshakeDone({
      agent: 'codex',
      sessionId: input.sessionId,
      initializeMs: input.initializeMs,
      sessionOpenMs: input.threadOpenMs,
      handshakeTotalMs: input.openTotalMs,
      resumed: input.resumed,
      now
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function markCodexTurnDispatched(input: {
  sessionId: string
  via: 'start' | 'steer'
  dispatchedAt: number
}): void {
  try {
    const state = getOrCreateSessionState(input.sessionId)
    state.turnDispatchedAt = input.dispatchedAt
    state.turnVia = input.via
    state.firstDeltaRecordedForTurn = false
    state.firstDeltaAt = undefined
    state.pendingFirstFrame = false
    markStructuredAgentPromptDispatched({
      agent: 'codex',
      sessionId: input.sessionId,
      now: input.dispatchedAt
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function recordCodexTurnAck(input: {
  sessionId: string
  via: 'start' | 'steer'
  dispatchMs: number
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const dispatchMs = sanitizeMs(input.dispatchMs)
    const state = getOrCreateSessionState(input.sessionId)
    state.turnVia = input.via
    if (state.turnDispatchedAt === undefined) {
      state.turnDispatchedAt = now - dispatchMs
    }
    emitSample({
      timestamp: now,
      sessionId: input.sessionId,
      stage: 'turn_dispatched',
      ...(state.path ? { path: state.path } : {}),
      via: input.via,
      dispatchMs
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function recordCodexFirstTextDelta(input: {
  sessionId: string
  deltaMethod: CodexTimingDeltaMethod
  now?: number
}): boolean {
  try {
    const state = getOrCreateSessionState(input.sessionId)
    if (state.firstDeltaRecordedForTurn) {
      return false
    }
    const now = input.now ?? Date.now()
    state.firstDeltaRecordedForTurn = true
    state.firstDeltaAt = now
    state.pendingFirstFrame = true
    const sinceDispatchMs =
      state.turnDispatchedAt !== undefined ? sanitizeMs(now - state.turnDispatchedAt) : undefined
    const sinceConnectMs =
      state.connectDoneAt !== undefined ? sanitizeMs(now - state.connectDoneAt) : undefined
    const sinceThreadReadyMs =
      state.threadReadyAt !== undefined ? sanitizeMs(now - state.threadReadyAt) : undefined
    emitSample({
      timestamp: now,
      sessionId: input.sessionId,
      stage: 'first_text_delta',
      ...(state.path ? { path: state.path } : {}),
      ...(state.turnVia ? { via: state.turnVia } : {}),
      deltaMethod: input.deltaMethod,
      ...(sinceDispatchMs !== undefined ? { sinceDispatchMs } : {}),
      ...(sinceConnectMs !== undefined ? { sinceConnectMs } : {}),
      ...(sinceThreadReadyMs !== undefined ? { sinceThreadReadyMs } : {})
    })
    recordStructuredAgentFirstTextDelta({
      agent: 'codex',
      sessionId: input.sessionId,
      now
    })
    return true
  } catch {
    return false
  }
}

export function recordCodexFirstFramePublished(input: { sessionId: string; now?: number }): void {
  try {
    const state = sessionStates.get(input.sessionId)
    if (!state || !state.pendingFirstFrame) {
      return
    }
    state.pendingFirstFrame = false
    const now = input.now ?? Date.now()
    const publishMs = state.firstDeltaAt !== undefined ? sanitizeMs(now - state.firstDeltaAt) : 0
    const sinceDispatchMs =
      state.turnDispatchedAt !== undefined ? sanitizeMs(now - state.turnDispatchedAt) : undefined
    emitSample({
      timestamp: now,
      sessionId: input.sessionId,
      stage: 'first_frame_published',
      ...(state.path ? { path: state.path } : {}),
      ...(state.turnVia ? { via: state.turnVia } : {}),
      publishMs,
      ...(sinceDispatchMs !== undefined ? { sinceDispatchMs } : {})
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function getCodexTimingSamples(): readonly CodexTimingSample[] {
  return [...samples]
}

export function getCodexTimingSummary(): CodexTimingSummary {
  return summarizeCodexTimingSamples(samples)
}

export function resetCodexTimingDiagnostics(): void {
  samples.length = 0
  sessionStates.clear()
}
