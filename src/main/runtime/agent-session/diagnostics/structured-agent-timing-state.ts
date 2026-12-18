import { createHash } from 'node:crypto'
import { startSpan } from '../../../observability/tracer'
import type {
  StructuredAgentConnectionPath,
  StructuredAgentTimingSample
} from './structured-agent-timing-diagnostics-types'

export type SessionTimingState = {
  agent: string
  path?: StructuredAgentConnectionPath
  correlationId?: string
  clickAt?: number
  connectDoneAt?: number
  connectMs?: number
  turnDispatchedAt?: number
  firstDeltaAt?: number
  firstDeltaRecordedForTurn: boolean
  firstPaintRecordedForTurn: boolean
}

export type PendingClick = {
  clickAt: number
  correlationId: string
}

const MAX_SAMPLES = 200
const MAX_TRACKED_SESSIONS = 200
const PENDING_CLICK_TTL_MS = 60_000
const SANITIZED_CORRELATION_RE = /^t-[a-f0-9]{12}$/

export const timingSamples: StructuredAgentTimingSample[] = []
export const sessionTimingStates = new Map<string, SessionTimingState>()
export const pendingClicksByAgent = new Map<string, PendingClick>()

export function sanitizeTimingCorrelationId(raw?: string): string | undefined {
  if (typeof raw !== 'string') {
    return undefined
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return undefined
  }
  if (SANITIZED_CORRELATION_RE.test(trimmed)) {
    return trimmed
  }
  // Why: hash arbitrary caller IDs into opaque 12-hex tokens so paths, prompts, or tokens never leak into diagnostics.
  return `t-${createHash('sha256').update(trimmed).digest('hex').slice(0, 12)}`
}

export function sanitizeTimingMs(value: number): number {
  return !Number.isFinite(value) || value <= 0 ? 0 : value
}

export function claimPendingClick(agent: string, state: SessionTimingState, now: number): void {
  if (state.clickAt !== undefined) {
    return
  }
  const pending = pendingClicksByAgent.get(agent)
  if (!pending) {
    return
  }
  pendingClicksByAgent.delete(agent)
  if (now - pending.clickAt <= PENDING_CLICK_TTL_MS && now >= pending.clickAt) {
    state.clickAt = pending.clickAt
    state.correlationId = pending.correlationId
  }
}

export function getOrCreateSessionTimingState(
  agent: string,
  sessionId: string
): SessionTimingState {
  const key = `${agent}\0${sessionId}`
  let state = sessionTimingStates.get(key)
  if (!state) {
    if (sessionTimingStates.size >= MAX_TRACKED_SESSIONS) {
      const oldestKey = sessionTimingStates.keys().next().value
      if (oldestKey !== undefined) {
        sessionTimingStates.delete(oldestKey)
      }
    }
    state = { agent, firstDeltaRecordedForTurn: false, firstPaintRecordedForTurn: false }
    sessionTimingStates.set(key, state)
  }
  return state
}

export function findSessionTimingStateBySessionId(
  sessionId: string
): SessionTimingState | undefined {
  const suffix = `\0${sessionId}`
  let matched: SessionTimingState | undefined
  for (const [key, state] of sessionTimingStates) {
    if (key.endsWith(suffix)) {
      matched = state
    }
  }
  return matched
}

export function emitStructuredAgentTimingSample(sample: StructuredAgentTimingSample): void {
  try {
    if (timingSamples.length >= MAX_SAMPLES) {
      timingSamples.shift()
    }
    timingSamples.push(sample)
    const attributes: Record<string, string | number | boolean> = {}
    for (const [key, value] of Object.entries(sample)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        attributes[key] = value
      }
    }
    const span = startSpan(`structured-agent.timing.${sample.stage}`, { attributes })
    span.end()
    if (process.env.COCO_AGENT_TIMING_DEBUG === '1') {
      console.info('[structured-agent-timing]', JSON.stringify(sample))
    }
  } catch {
    // Diagnostics must never interfere with session startup or streaming.
  }
}
