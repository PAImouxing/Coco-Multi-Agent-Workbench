import { summarizeStructuredAgentTimingSamples } from './structured-agent-timing-summary'
import {
  claimPendingClick,
  emitStructuredAgentTimingSample as emitSample,
  findSessionTimingStateBySessionId as findSessionStateBySessionId,
  getOrCreateSessionTimingState as getOrCreateSessionState,
  pendingClicksByAgent,
  sanitizeTimingCorrelationId,
  sanitizeTimingMs as sanitizeMs,
  sessionTimingStates as sessionStates,
  timingSamples as samples
} from './structured-agent-timing-state'
import type {
  StructuredAgentConnectionPath,
  StructuredAgentTimingSample,
  StructuredAgentTimingSummary
} from './structured-agent-timing-diagnostics-types'

export { sanitizeTimingCorrelationId }
export type {
  StructuredAgentConnectionPath,
  StructuredAgentTimingSample,
  StructuredAgentTimingStage,
  StructuredAgentTimingSummary
} from './structured-agent-timing-diagnostics-types'

export function recordStructuredAgentSendClicked(input: {
  agent: string
  sessionId?: string
  correlationId?: string
  now?: number
}): string | undefined {
  try {
    const now = input.now ?? Date.now()
    const correlationId =
      sanitizeTimingCorrelationId(input.correlationId) ??
      sanitizeTimingCorrelationId(`${input.agent}:${input.sessionId ?? 'new'}:${now}`)
    if (input.sessionId) {
      const state = getOrCreateSessionState(input.agent, input.sessionId)
      state.clickAt = now
      state.correlationId = correlationId
      state.firstDeltaAt = undefined
      state.firstDeltaRecordedForTurn = false
      state.firstPaintRecordedForTurn = false
    } else if (correlationId) {
      pendingClicksByAgent.set(input.agent, { clickAt: now, correlationId })
    }
    emitSample({
      timestamp: now,
      agent: input.agent,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      ...(correlationId ? { correlationId } : {}),
      stage: 'send_clicked'
    })
    return correlationId
  } catch {
    return undefined
  }
}

export function recordStructuredAgentPrepareDone(input: {
  agent: string
  sessionId?: string
  prepareMs: number
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const prepareMs = sanitizeMs(input.prepareMs)
    let correlationId: string | undefined
    if (input.sessionId) {
      const state = getOrCreateSessionState(input.agent, input.sessionId)
      claimPendingClick(input.agent, state, now)
      correlationId = state.correlationId
    }
    emitSample({
      timestamp: now,
      agent: input.agent,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      ...(correlationId ? { correlationId } : {}),
      stage: 'prepare_done',
      prepareMs
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function recordStructuredAgentConnectDone(input: {
  agent: string
  sessionId?: string
  path: StructuredAgentConnectionPath
  connectMs: number
  standbyMissReason?: string
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const connectMs = sanitizeMs(input.connectMs)
    let correlationId: string | undefined
    if (input.sessionId) {
      const state = getOrCreateSessionState(input.agent, input.sessionId)
      claimPendingClick(input.agent, state, now)
      state.path = input.path
      state.connectDoneAt = now
      state.connectMs = connectMs
      correlationId = state.correlationId
    }
    emitSample({
      timestamp: now,
      agent: input.agent,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      ...(correlationId ? { correlationId } : {}),
      stage: 'connect_done',
      path: input.path,
      ...(input.standbyMissReason ? { standbyMissReason: input.standbyMissReason } : {}),
      connectMs
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function recordStructuredAgentHandshakeDone(input: {
  agent: string
  sessionId: string
  initializeMs: number
  sessionOpenMs: number
  handshakeTotalMs: number
  resumed: boolean
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const state = getOrCreateSessionState(input.agent, input.sessionId)
    claimPendingClick(input.agent, state, now)
    const sinceConnectMs =
      state.connectDoneAt !== undefined ? sanitizeMs(now - state.connectDoneAt) : undefined
    emitSample({
      timestamp: now,
      agent: input.agent,
      sessionId: input.sessionId,
      ...(state.correlationId ? { correlationId: state.correlationId } : {}),
      stage: 'handshake_done',
      ...(state.path ? { path: state.path } : {}),
      ...(state.connectMs !== undefined ? { connectMs: state.connectMs } : {}),
      initializeMs: sanitizeMs(input.initializeMs),
      sessionOpenMs: sanitizeMs(input.sessionOpenMs),
      handshakeTotalMs: sanitizeMs(input.handshakeTotalMs),
      resumed: input.resumed,
      ...(sinceConnectMs !== undefined ? { sinceConnectMs } : {})
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function markStructuredAgentPromptDispatched(input: {
  agent: string
  sessionId: string
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const state = getOrCreateSessionState(input.agent, input.sessionId)
    claimPendingClick(input.agent, state, now)
    state.turnDispatchedAt = now
    state.firstDeltaAt = undefined
    state.firstDeltaRecordedForTurn = false
    state.firstPaintRecordedForTurn = false
    const sinceClickMs = state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
    emitSample({
      timestamp: now,
      agent: input.agent,
      sessionId: input.sessionId,
      ...(state.correlationId ? { correlationId: state.correlationId } : {}),
      stage: 'prompt_dispatched',
      ...(state.path ? { path: state.path } : {}),
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {})
    })
  } catch {
    // Ignore diagnostics failures.
  }
}

export function recordStructuredAgentFirstTextDelta(input: {
  agent: string
  sessionId: string
  now?: number
}): boolean {
  try {
    const state = getOrCreateSessionState(input.agent, input.sessionId)
    if (state.firstDeltaRecordedForTurn) {
      return false
    }
    const now = input.now ?? Date.now()
    state.firstDeltaRecordedForTurn = true
    state.firstDeltaAt = now
    const sinceClickMs = state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
    const sinceDispatchMs =
      state.turnDispatchedAt !== undefined ? sanitizeMs(now - state.turnDispatchedAt) : undefined
    const sinceConnectMs =
      state.connectDoneAt !== undefined ? sanitizeMs(now - state.connectDoneAt) : undefined
    emitSample({
      timestamp: now,
      agent: input.agent,
      sessionId: input.sessionId,
      ...(state.correlationId ? { correlationId: state.correlationId } : {}),
      stage: 'first_text_delta',
      ...(state.path ? { path: state.path } : {}),
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {}),
      ...(sinceDispatchMs !== undefined ? { sinceDispatchMs } : {}),
      ...(sinceConnectMs !== undefined ? { sinceConnectMs } : {})
    })
    return true
  } catch {
    return false
  }
}

export function recordStructuredAgentFirstPaint(input: {
  agent?: string
  sessionId: string
  correlationId?: string
  now?: number
}): boolean {
  try {
    const existing = input.agent
      ? getOrCreateSessionState(input.agent, input.sessionId)
      : findSessionStateBySessionId(input.sessionId)
    const resolvedAgent = input.agent ?? existing?.agent ?? 'unknown'
    const state = existing ?? getOrCreateSessionState(resolvedAgent, input.sessionId)
    if (state.firstPaintRecordedForTurn) {
      return false
    }
    const now = input.now ?? Date.now()
    state.firstPaintRecordedForTurn = true
    const correlationId = state.correlationId ?? sanitizeTimingCorrelationId(input.correlationId)
    const sinceClickMs = state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
    const sinceDispatchMs =
      state.turnDispatchedAt !== undefined ? sanitizeMs(now - state.turnDispatchedAt) : undefined
    const paintDelayMs =
      state.firstDeltaAt !== undefined ? sanitizeMs(now - state.firstDeltaAt) : undefined
    emitSample({
      timestamp: now,
      agent: resolvedAgent,
      sessionId: input.sessionId,
      ...(correlationId ? { correlationId } : {}),
      stage: 'first_paint',
      ...(state.path ? { path: state.path } : {}),
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {}),
      ...(sinceDispatchMs !== undefined ? { sinceDispatchMs } : {}),
      ...(paintDelayMs !== undefined ? { paintDelayMs } : {})
    })
    return true
  } catch {
    return false
  }
}

export function recordStructuredAgentTurnCompleted(input: {
  agent: string
  sessionId: string
  cancelled?: boolean
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const state = getOrCreateSessionState(input.agent, input.sessionId)
    const totalMs =
      state.turnDispatchedAt !== undefined ? sanitizeMs(now - state.turnDispatchedAt) : undefined
    const sinceClickMs = state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
    emitSample({
      timestamp: now,
      agent: input.agent,
      sessionId: input.sessionId,
      ...(state.correlationId ? { correlationId: state.correlationId } : {}),
      stage: 'turn_completed',
      ...(state.path ? { path: state.path } : {}),
      ...(sinceClickMs !== undefined ? { sinceClickMs } : {}),
      ...(totalMs !== undefined ? { totalMs } : {}),
      ...(input.cancelled !== undefined ? { cancelled: input.cancelled } : {})
    })
    state.clickAt = undefined
  } catch {
    // Ignore diagnostics failures.
  }
}

export function getStructuredAgentTimingSamples(
  agent?: string
): readonly StructuredAgentTimingSample[] {
  if (agent !== undefined) {
    return samples.filter((sample) => sample.agent === agent)
  }
  return [...samples]
}

export function getStructuredAgentTimingSummary(agent?: string): StructuredAgentTimingSummary {
  const filtered =
    agent !== undefined ? samples.filter((sample) => sample.agent === agent) : samples
  return summarizeStructuredAgentTimingSamples(filtered)
}

export function resetStructuredAgentTimingDiagnostics(): void {
  samples.length = 0
  sessionStates.clear()
  pendingClicksByAgent.clear()
}
