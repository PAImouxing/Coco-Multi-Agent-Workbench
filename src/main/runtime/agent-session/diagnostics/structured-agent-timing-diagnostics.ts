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
  StructuredAgentTimingStage,
  StructuredAgentTimingSummary
} from './structured-agent-timing-diagnostics-types'

export { sanitizeTimingCorrelationId }
export type {
  StructuredAgentConnectionPath,
  StructuredAgentTimingSample,
  StructuredAgentTimingStage,
  StructuredAgentTimingSummary
}

type PrePrepareInput = { agent: string; sessionId?: string; correlationId?: string; now?: number }

function emitStage(
  stage: StructuredAgentTimingStage,
  timestamp: number,
  agent: string,
  sessionId?: string,
  correlationId?: string,
  extra?: Partial<StructuredAgentTimingSample>
): void {
  emitSample({
    timestamp,
    agent,
    ...(sessionId ? { sessionId } : {}),
    ...(correlationId ? { correlationId } : {}),
    stage,
    ...extra
  })
}

function claimSinceClick(
  agent: string,
  sessionId: string,
  now: number
): { state: ReturnType<typeof getOrCreateSessionState>; sinceClickMs?: number } {
  const state = getOrCreateSessionState(agent, sessionId)
  claimPendingClick(agent, state, now)
  return {
    state,
    sinceClickMs: state.clickAt !== undefined ? sanitizeMs(now - state.clickAt) : undefined
  }
}

export function recordStructuredAgentSendClicked(input: PrePrepareInput): string | undefined {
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
    emitStage('send_clicked', now, input.agent, input.sessionId, correlationId)
    return correlationId
  } catch {
    return undefined
  }
}

function recordPrePrepareStage(
  stage: 'tab_opened' | 'create_dispatched',
  input: PrePrepareInput
): void {
  try {
    const now = input.now ?? Date.now()
    let correlationId = sanitizeTimingCorrelationId(input.correlationId)
    let sinceClickMs: number | undefined
    if (input.sessionId) {
      const claimed = claimSinceClick(input.agent, input.sessionId, now)
      correlationId = claimed.state.correlationId ?? correlationId
      sinceClickMs = claimed.sinceClickMs
    } else {
      // Keep pending click intact so the subsequent prepare_done/connect_done with sessionId claims it.
      const pending = pendingClicksByAgent.get(input.agent)
      if (pending && now >= pending.clickAt && now - pending.clickAt <= 60_000) {
        correlationId = correlationId ?? pending.correlationId
        sinceClickMs = sanitizeMs(now - pending.clickAt)
      }
    }
    emitStage(
      stage,
      now,
      input.agent,
      input.sessionId,
      correlationId,
      sinceClickMs !== undefined ? { sinceClickMs } : undefined
    )
  } catch {
    // Ignore diagnostics failures.
  }
}

export const recordStructuredAgentTabOpened = (input: PrePrepareInput): void =>
  recordPrePrepareStage('tab_opened', input)

export const recordStructuredAgentCreateDispatched = (input: PrePrepareInput): void =>
  recordPrePrepareStage('create_dispatched', input)

export function recordStructuredAgentPrepareDone(input: {
  agent: string
  sessionId?: string
  prepareMs: number
  now?: number
}): void {
  try {
    const now = input.now ?? Date.now()
    const prepareMs = sanitizeMs(input.prepareMs)
    const claimed = input.sessionId ? claimSinceClick(input.agent, input.sessionId, now) : undefined
    emitStage('prepare_done', now, input.agent, input.sessionId, claimed?.state.correlationId, {
      prepareMs,
      ...(claimed?.sinceClickMs !== undefined ? { sinceClickMs: claimed.sinceClickMs } : {})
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
      const { state } = claimSinceClick(input.agent, input.sessionId, now)
      state.path = input.path
      state.connectDoneAt = now
      state.connectMs = connectMs
      correlationId = state.correlationId
    }
    emitStage('connect_done', now, input.agent, input.sessionId, correlationId, {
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
    const { state } = claimSinceClick(input.agent, input.sessionId, now)
    const sinceConnectMs =
      state.connectDoneAt !== undefined ? sanitizeMs(now - state.connectDoneAt) : undefined
    emitStage('handshake_done', now, input.agent, input.sessionId, state.correlationId, {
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
    const { state, sinceClickMs } = claimSinceClick(input.agent, input.sessionId, now)
    state.turnDispatchedAt = now
    state.firstDeltaAt = undefined
    state.firstDeltaRecordedForTurn = false
    state.firstPaintRecordedForTurn = false
    emitStage('prompt_dispatched', now, input.agent, input.sessionId, state.correlationId, {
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
    emitStage('first_text_delta', now, input.agent, input.sessionId, state.correlationId, {
      ...(state.path ? { path: state.path } : {}),
      ...(state.clickAt !== undefined ? { sinceClickMs: sanitizeMs(now - state.clickAt) } : {}),
      ...(state.turnDispatchedAt !== undefined
        ? { sinceDispatchMs: sanitizeMs(now - state.turnDispatchedAt) }
        : {}),
      ...(state.connectDoneAt !== undefined
        ? { sinceConnectMs: sanitizeMs(now - state.connectDoneAt) }
        : {})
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
    emitStage('first_paint', now, resolvedAgent, input.sessionId, correlationId, {
      ...(state.path ? { path: state.path } : {}),
      ...(state.clickAt !== undefined ? { sinceClickMs: sanitizeMs(now - state.clickAt) } : {}),
      ...(state.turnDispatchedAt !== undefined
        ? { sinceDispatchMs: sanitizeMs(now - state.turnDispatchedAt) }
        : {}),
      ...(state.firstDeltaAt !== undefined
        ? { paintDelayMs: sanitizeMs(now - state.firstDeltaAt) }
        : {})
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
    emitStage('turn_completed', now, input.agent, input.sessionId, state.correlationId, {
      ...(state.path ? { path: state.path } : {}),
      ...(state.clickAt !== undefined ? { sinceClickMs: sanitizeMs(now - state.clickAt) } : {}),
      ...(state.turnDispatchedAt !== undefined
        ? { totalMs: sanitizeMs(now - state.turnDispatchedAt) }
        : {}),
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
  return agent !== undefined ? samples.filter((s) => s.agent === agent) : [...samples]
}

export function getStructuredAgentTimingSummary(agent?: string): StructuredAgentTimingSummary {
  return summarizeStructuredAgentTimingSamples(
    agent !== undefined ? samples.filter((s) => s.agent === agent) : samples
  )
}

export function resetStructuredAgentTimingDiagnostics(): void {
  samples.length = 0
  sessionStates.clear()
  pendingClicksByAgent.clear()
}
