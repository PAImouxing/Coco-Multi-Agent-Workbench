import { summarizeCodexTimingSamples } from './codex-timing-summary'
import {
  claimPendingCodexClick,
  clearPendingCodexClick,
  codexSessionTimingStates as sessionStates,
  codexTimingSamples as samples,
  emitCodexTimingSample as emitSample,
  getOrCreateCodexSessionState as getOrCreateSessionState,
  recordCodexFirstPaint,
  recordCodexSendClicked,
  sanitizeCodexMs as sanitizeMs
} from './codex-timing-state'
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

export { recordCodexFirstPaint, recordCodexSendClicked }
export type {
  CodexConnectionPath,
  CodexTimingDeltaMethod,
  CodexTimingSample,
  CodexTimingStage,
  CodexTimingSummary
} from './codex-timing-diagnostics-types'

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
    let sinceClickMs: number | undefined
    let correlationId: string | undefined
    if (input.sessionId) {
      const state = getOrCreateSessionState(input.sessionId)
      claimPendingCodexClick(state, now)
      state.path = input.path
      state.connectDoneAt = now
      state.connectMs = connectMs
      correlationId = state.correlationId
      if (state.clickAt !== undefined) {
        sinceClickMs = sanitizeMs(now - state.clickAt)
      }
    }
    emitSample({
      timestamp: now,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      ...(correlationId ? { correlationId } : {}),
      stage: 'connect_done',
      path: input.path,
      ...(input.standbyMissReason ? { standbyMissReason: input.standbyMissReason } : {}),
      connectMs,
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {})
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
    claimPendingCodexClick(state, now)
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
    const sinceClickMs = state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
    emitSample({
      timestamp: now,
      sessionId: input.sessionId,
      ...(state.correlationId ? { correlationId: state.correlationId } : {}),
      stage: 'thread_ready',
      ...(resolvedPath ? { path: resolvedPath } : {}),
      ...(resolvedConnectMs !== undefined ? { connectMs: resolvedConnectMs } : {}),
      initializeMs: sanitizeMs(input.initializeMs),
      threadOpenMs: sanitizeMs(input.threadOpenMs),
      openTotalMs: sanitizeMs(input.openTotalMs),
      resumed: input.resumed,
      keptRunning: input.keptRunning,
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {}),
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
    claimPendingCodexClick(state, input.dispatchedAt)
    state.turnDispatchedAt = input.dispatchedAt
    state.turnVia = input.via
    state.firstDeltaRecordedForTurn = false
    state.firstDeltaAt = undefined
    state.pendingFirstFrame = false
    state.firstPaintRecordedForTurn = false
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
    const sinceClickMs = state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
    emitSample({
      timestamp: now,
      sessionId: input.sessionId,
      ...(state.correlationId ? { correlationId: state.correlationId } : {}),
      stage: 'turn_dispatched',
      ...(state.path ? { path: state.path } : {}),
      via: input.via,
      dispatchMs,
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {})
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
    const sinceClickMs = state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
    const sinceDispatchMs =
      state.turnDispatchedAt !== undefined ? sanitizeMs(now - state.turnDispatchedAt) : undefined
    const sinceConnectMs =
      state.connectDoneAt !== undefined ? sanitizeMs(now - state.connectDoneAt) : undefined
    const sinceThreadReadyMs =
      state.threadReadyAt !== undefined ? sanitizeMs(now - state.threadReadyAt) : undefined
    emitSample({
      timestamp: now,
      sessionId: input.sessionId,
      ...(state.correlationId ? { correlationId: state.correlationId } : {}),
      stage: 'first_text_delta',
      ...(state.path ? { path: state.path } : {}),
      ...(state.turnVia ? { via: state.turnVia } : {}),
      deltaMethod: input.deltaMethod,
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {}),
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
    const sinceClickMs = state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
    const sinceDispatchMs =
      state.turnDispatchedAt !== undefined ? sanitizeMs(now - state.turnDispatchedAt) : undefined
    emitSample({
      timestamp: now,
      sessionId: input.sessionId,
      ...(state.correlationId ? { correlationId: state.correlationId } : {}),
      stage: 'first_frame_published',
      ...(state.path ? { path: state.path } : {}),
      ...(state.turnVia ? { via: state.turnVia } : {}),
      publishMs,
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {}),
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
  clearPendingCodexClick()
}
