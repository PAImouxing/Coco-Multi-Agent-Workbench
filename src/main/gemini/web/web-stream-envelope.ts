import { createHash } from 'node:crypto'
import type * as T from './web-engine-types'
import {
  isSafetyWallCode,
  mapGeminiWebError,
  type GeminiWebErrorCode,
  type GeminiWebMappedError,
  type GeminiWebSafetyWallCode
} from './web-errors'
import * as mm from './web-multimodal'
import { isPlainRecord, type GeminiWebEnvelope } from './ws-protocol'

export const digestPrompt = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16)

export const failWebError = (
  code: GeminiWebErrorCode,
  detail?: unknown
): { ok: false; error: GeminiWebMappedError } => ({
  ok: false,
  error: mapGeminiWebError(code, detail)
})

const STREAM_EVENT_MAP: Record<string, T.GeminiWebStreamEvent['type']> = {
  STREAM_DELTA: 'stream_delta',
  STREAM_REPLACE: 'stream_replace',
  STREAM_DONE: 'stream_done',
  STREAM_INCOMPLETE: 'stream_incomplete'
}

export function parseFinishReason(raw: unknown): T.GeminiWebStreamFinishReason | undefined {
  switch (raw) {
    case 'completed':
    case 'first_token_timeout':
    case 'idle_timeout':
    case 'total_timeout':
    case 'stopped':
      return raw
    default:
      return undefined
  }
}

// Enforce sessionId, payload.requestId (background uses a fresh outer frame requestId), and tabId isolation.
export function matchesActiveStream(
  env: GeminiWebEnvelope,
  active: T.ActiveWebStreamState
): boolean {
  const p = env.payload
  const envSessionId = typeof p.sessionId === 'string' && p.sessionId ? p.sessionId : env.sessionId
  if (envSessionId && envSessionId !== active.sessionId) {
    return false
  }
  if (typeof p.requestId === 'string' && p.requestId && p.requestId !== active.requestId) {
    return false
  }
  if (typeof p.tabId === 'number') {
    if (active.tabId === undefined) {
      active.tabId = p.tabId
    } else if (p.tabId !== active.tabId) {
      return false
    }
  }
  return true
}

export function parseGeneratedImageUrls(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  const seen = new Set(
    raw.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)
  )
  return seen.size > 0 ? [...seen] : undefined
}

export function parseWebSources(raw: unknown): T.GeminiWebSourceItem[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  return raw
    .filter(
      (i): i is T.GeminiWebSourceItem =>
        isPlainRecord(i) && typeof i.title === 'string' && typeof i.url === 'string'
    )
    .map((i) => ({ title: i.title, url: i.url }))
}

export function applyWebStreamEnvelope(
  env: GeminiWebEnvelope,
  active: T.ActiveWebStreamState | null,
  nowMs?: number
): T.GeminiWebStreamEvent | null {
  const type = STREAM_EVENT_MAP[env.type]
  if (!type || !active || !matchesActiveStream(env, active)) {
    return null
  }
  const p = env.payload
  const thoughtSummary =
    typeof p.thoughtSummary === 'string' ? p.thoughtSummary : active.thoughtSummary
  const parsedSources = parseWebSources(p.sources)
  const generatedImageUrls = parseGeneratedImageUrls(p.generatedImageUrls)
  const delta = type === 'stream_delta' && typeof p.delta === 'string' ? p.delta : undefined
  const fullText =
    type === 'stream_delta'
      ? `${active.fullText}${delta ?? ''}`
      : typeof p.text === 'string' && (type === 'stream_replace' || p.text.length > 0)
        ? p.text
        : active.fullText
  const hadOutput =
    Boolean(delta) ||
    (type === 'stream_replace' && typeof p.text === 'string') ||
    typeof p.thoughtSummary === 'string' ||
    Boolean(parsedSources?.length) ||
    Boolean(generatedImageUrls?.length)
  active.fullText = fullText
  if (thoughtSummary !== undefined) {
    active.thoughtSummary = thoughtSummary
  }
  if (parsedSources !== undefined) {
    active.sources = parsedSources
  }
  if (generatedImageUrls !== undefined) {
    active.generatedImageUrls = generatedImageUrls
  }
  if (typeof p.conversationId === 'string' && p.conversationId.trim()) {
    active.conversationId = p.conversationId.trim()
  }
  if (typeof p.webUrl === 'string' && p.webUrl.trim()) {
    active.webUrl = p.webUrl.trim()
  }
  if (hadOutput) {
    active.lastOutputAt = nowMs ?? Date.now()
  }
  active.onSubmitted?.()
  const isTerminal = type === 'stream_done' || type === 'stream_incomplete'
  const sources =
    parsedSources ?? (isTerminal && active.sources.length > 0 ? active.sources : undefined)
  const finishReason = type === 'stream_incomplete' ? parseFinishReason(p.finishReason) : undefined
  const effectiveImageUrls =
    generatedImageUrls ?? (isTerminal ? active.generatedImageUrls : undefined)
  return {
    type,
    sessionId: active.sessionId,
    requestId: active.requestId,
    ...(delta !== undefined ? { delta } : {}),
    fullText,
    ...(thoughtSummary !== undefined ? { thoughtSummary } : {}),
    ...(sources !== undefined ? { sources } : {}),
    ...(typeof p.conversationId === 'string' ? { conversationId: p.conversationId } : {}),
    ...(typeof p.webUrl === 'string' ? { webUrl: p.webUrl } : {}),
    ...(type === 'stream_incomplete' ? { incomplete: true } : {}),
    ...(finishReason !== undefined ? { finishReason } : {}),
    ...(active.tabId !== undefined ? { tabId: active.tabId } : {}),
    ...(effectiveImageUrls !== undefined ? { generatedImageUrls: effectiveImageUrls } : {})
  }
}

export function rememberEndedRequestId(
  endedRequestIds: Set<string>,
  requestId: string,
  max = 64
): void {
  if (!requestId) {
    return
  }
  endedRequestIds.delete(requestId)
  endedRequestIds.add(requestId)
  while (endedRequestIds.size > max) {
    const oldest = endedRequestIds.values().next().value
    if (oldest === undefined) {
      break
    }
    endedRequestIds.delete(oldest)
  }
}

export function isEndedRequestEnvelope(
  env: GeminiWebEnvelope,
  endedRequestIds?: ReadonlySet<string>
): boolean {
  if (!endedRequestIds || endedRequestIds.size === 0) {
    return false
  }
  const payloadReqId = typeof env.payload.requestId === 'string' ? env.payload.requestId : ''
  if (payloadReqId && endedRequestIds.has(payloadReqId)) {
    return true
  }
  return Boolean(env.requestId && endedRequestIds.has(env.requestId))
}

export function parseInteractiveCardsEnvelope(
  env: GeminiWebEnvelope,
  active: T.ActiveWebStreamState | null,
  endedRequestIds?: ReadonlySet<string>
): T.GeminiWebEngineEvent | null {
  if (
    env.type !== 'INTERACTIVE_CARDS' ||
    (active ? !matchesActiveStream(env, active) : isEndedRequestEnvelope(env, endedRequestIds))
  ) {
    return null
  }
  const p = env.payload
  const sessionId =
    typeof p.sessionId === 'string' ? p.sessionId : (active?.sessionId ?? env.sessionId)
  const requestId =
    typeof p.requestId === 'string' ? p.requestId : (active?.requestId ?? env.requestId)
  const cards = mm.parseInteractiveCards(p.cards, sessionId)
  if (cards.length > 0) {
    active?.onSubmitted?.()
    return { type: 'interactive_cards', sessionId, requestId, cards }
  }
  return null
}

export function parseSafetyWallEnvelope(
  env: GeminiWebEnvelope,
  active: T.ActiveWebStreamState | null,
  endedRequestIds?: ReadonlySet<string>
): { wall: GeminiWebSafetyWallCode; error: GeminiWebMappedError; sessionId: string } | null {
  if (
    env.type !== 'SAFETY_WALL' ||
    (active ? !matchesActiveStream(env, active) : isEndedRequestEnvelope(env, endedRequestIds))
  ) {
    return null
  }
  const p = env.payload
  const candidate = p.code ?? p.wallCode
  const wall: GeminiWebSafetyWallCode = isSafetyWallCode(candidate) ? candidate : 'captcha'
  const sessionId =
    typeof p.sessionId === 'string' ? p.sessionId : (active?.sessionId ?? env.sessionId)
  active?.onSubmitted?.()
  return { wall, error: mapGeminiWebError(wall, p.detail ?? p.message), sessionId }
}

const SUBMITTED_SIGNAL_TYPES = new Set(['SEND_SUBMITTED', 'STREAM_CHUNK', 'STREAM_THOUGHT'])

export function consumeSendSubmittedEnvelope(
  env: GeminiWebEnvelope,
  active: T.ActiveWebStreamState | null
): boolean {
  if (!SUBMITTED_SIGNAL_TYPES.has(env.type) || !active || !matchesActiveStream(env, active)) {
    return false
  }
  const p = env.payload
  if (typeof p.conversationId === 'string' && p.conversationId.trim()) {
    active.conversationId = p.conversationId.trim()
  }
  if (typeof p.webUrl === 'string' && p.webUrl.trim()) {
    active.webUrl = p.webUrl.trim()
  }
  active.onSubmitted?.()
  return true
}

export function parseRateLimitBannerEnvelope(
  env: GeminiWebEnvelope,
  endedRequestIds?: ReadonlySet<string>
): Extract<T.GeminiWebEngineEvent, { type: 'rate_limit_banner' }> | null {
  if (env.type !== 'RATE_LIMIT_BANNER' || isEndedRequestEnvelope(env, endedRequestIds)) {
    return null
  }
  const p = env.payload
  const rawText =
    typeof p.bannerText === 'string' ? p.bannerText : typeof p.text === 'string' ? p.text : ''
  const text = rawText.trim()
  if (!text) {
    return null
  }
  const resetsAt = typeof p.resetsAt === 'number' && Number.isFinite(p.resetsAt) ? p.resetsAt : null
  const resetText =
    typeof p.resetText === 'string' && p.resetText.trim() ? p.resetText.trim() : null
  const accountHint =
    typeof p.accountHint === 'string' && p.accountHint.trim() ? p.accountHint.trim() : undefined
  return {
    type: 'rate_limit_banner',
    text,
    resetsAt,
    resetText,
    ...(accountHint ? { accountHint } : {})
  }
}

export function toPageRecoveryEvent(res: T.GeminiWebRecoveryResult): T.GeminiWebEngineEvent | null {
  if (res.status === 'error') {
    return null
  }
  const detail = res.ok ? res.detail : res.error.detail
  return {
    type: 'page_recovery',
    status: res.ok ? res.status : 'browser_rejected',
    autoHidden: res.ok ? res.autoHidden : false,
    ...(detail ? { detail } : {})
  }
}

export function resolveWebIncomingEvent(
  env: GeminiWebEnvelope,
  active: T.ActiveWebStreamState | null,
  endedRequestIds: ReadonlySet<string>,
  nowMs: number
): T.GeminiWebEngineEvent | null {
  return (
    applyWebStreamEnvelope(env, active, nowMs) ??
    parseInteractiveCardsEnvelope(env, active, endedRequestIds) ??
    parseRateLimitBannerEnvelope(env, endedRequestIds)
  )
}
