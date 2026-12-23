import type * as T from './web-engine-types'
import { isSafetyWallCode, mapGeminiWebError, type GeminiWebMappedError } from './web-errors'
import * as mm from './web-multimodal'
import type { GeminiWebPersistedState, GeminiWebStateStore } from './web-store'
import * as stream from './web-stream'
import * as envHelper from './web-stream-envelope'
import type { GeminiWebEnvelope } from './ws-protocol'

export { startGuardedWebSend } from './web-send-preparation'

export const GEMINI_WEB_ANCHOR_PROCESS_ID = 'gemini-web'

export type GeminiWebExpectedAnchor = {
  processInstanceId?: string
  transcriptFingerprint?: string
  boundAt?: number
}

export type GeminiWebSendParams = {
  sessionId: string
  text: string
  requestId?: string
  attachments?: readonly string[]
  expectedAnchor?: GeminiWebExpectedAnchor | null
  expectedMode?: T.GeminiWebMode
}

export type GeminiWebStartSendResult =
  | {
      ok: true
      requestId: string
      sessionId: string
      anchor: { processInstanceId: 'gemini-web'; transcriptFingerprint: string; boundAt: number }
      completion: Promise<T.GeminiWebSendResult>
    }
  | { ok: false; error: GeminiWebMappedError }

export type EnsureTransportResult =
  | { ok: true; transport: T.GeminiWebEngineTransport }
  | { ok: false; error: GeminiWebMappedError }

const CONVERSATION_ID_RE = /\/(?:app|gem\/[^/]+)\/([A-Za-z0-9_-]+)/

export type ResolvedSessionAnchorPlan =
  | {
      ok: true
      expectedConversationId?: string
      expectedWebUrl?: string
      requireNewConversation: boolean
      forbiddenConversationIds: string[]
      initialAnchorFingerprint: string
    }
  | { ok: false; error: GeminiWebMappedError }

export function extractConversationIdFromWebUrl(url?: string): string | undefined {
  const match = typeof url === 'string' && url.trim() ? CONVERSATION_ID_RE.exec(url.trim()) : null
  return match ? match[1] : undefined
}

export function resolveWebAnchorFingerprint(params: {
  conversationId?: string
  webUrl?: string
  fallbackSessionId: string
}): string {
  return (
    params.conversationId?.trim() ||
    extractConversationIdFromWebUrl(params.webUrl) ||
    params.webUrl?.trim() ||
    params.fallbackSessionId
  )
}

export function resolveWebSessionAnchorPlan(params: {
  sessionId: string
  expectedAnchor?: GeminiWebExpectedAnchor | null
  state: GeminiWebPersistedState
}): ResolvedSessionAnchorPlan {
  const { sessionId, expectedAnchor, state } = params
  const otherConversationIds: string[] = []
  for (const [sid, binding] of Object.entries(state.sessions)) {
    if (sid === sessionId) {
      continue
    }
    const convId = binding.conversationId?.trim() || extractConversationIdFromWebUrl(binding.webUrl)
    if (convId && !otherConversationIds.includes(convId)) {
      otherConversationIds.push(convId)
    }
  }

  const stored = state.sessions[sessionId]
  const storedConvId =
    stored?.conversationId?.trim() || extractConversationIdFromWebUrl(stored?.webUrl)

  let resolvedConvId = storedConvId
  if (expectedAnchor) {
    const pid = expectedAnchor.processInstanceId?.trim()
    if (pid && pid !== GEMINI_WEB_ANCHOR_PROCESS_ID) {
      return envHelper.failWebError('session_anchor_mismatch', `锚点进程不匹配：${pid}`)
    }
    const rawFp = expectedAnchor.transcriptFingerprint?.trim() || ''
    const expectedConvFromAnchor =
      extractConversationIdFromWebUrl(rawFp) ?? (rawFp && rawFp !== sessionId ? rawFp : undefined)
    if (storedConvId && expectedConvFromAnchor && storedConvId !== expectedConvFromAnchor) {
      return envHelper.failWebError('session_anchor_mismatch', '会话锚点与已绑定网页对话不一致')
    }
    if (expectedConvFromAnchor && otherConversationIds.includes(expectedConvFromAnchor)) {
      return envHelper.failWebError('session_anchor_mismatch', '会话锚点指向其他已绑定会话')
    }
    resolvedConvId = storedConvId ?? expectedConvFromAnchor
  }
  if (resolvedConvId) {
    return {
      ok: true,
      expectedConversationId: resolvedConvId,
      ...(stored?.webUrl ? { expectedWebUrl: stored.webUrl } : {}),
      requireNewConversation: false,
      forbiddenConversationIds: otherConversationIds,
      initialAnchorFingerprint: resolvedConvId
    }
  }

  return {
    ok: true,
    requireNewConversation: true,
    forbiddenConversationIds: otherConversationIds,
    initialAnchorFingerprint: resolveWebAnchorFingerprint({
      webUrl: stored?.webUrl,
      fallbackSessionId: sessionId
    })
  }
}

export async function openOrReconnectBrowserWindow(deps: {
  checkConsent: () => Promise<{ ok: false; error: GeminiWebMappedError } | null>
  hasWindowHelper: () => boolean
  hasManagedHost: () => boolean
  isConnected: () => boolean
  disconnect: () => Promise<void>
  ensureTransport: () => Promise<EnsureTransportResult>
  showWindow: () => Promise<T.GeminiWebWindowResult>
}): Promise<T.GeminiWebWindowResult> {
  const pre = await deps.checkConsent()
  if (pre) {
    return pre
  }
  if (!deps.hasWindowHelper() || (deps.hasManagedHost() && !deps.isConnected())) {
    if (deps.hasManagedHost()) {
      await deps.disconnect()
    }
    const ready = await deps.ensureTransport()
    if (!ready.ok) {
      return ready
    }
    const post = await deps.checkConsent()
    if (post) {
      return post
    }
  }
  const shown = await deps.showWindow()
  if (!shown.ok && deps.hasManagedHost()) {
    await deps.disconnect()
    const reconnected = await deps.ensureTransport()
    if (!reconnected.ok) {
      return reconnected
    }
    const postReconnect = await deps.checkConsent()
    return postReconnect ?? deps.showWindow()
  }
  return shown
}

export async function runCheckRecoveryAndAutoHide(deps: {
  optionsOrTimeout?: number | T.CheckWebRecoveryOptions
  desiredControls: Omit<T.CheckWebRecoveryOptions, 'timeoutMs'>
  defaultTimeoutMs: number
  store: GeminiWebStateStore
  windowHelper: () => T.GeminiWebWindowControl | null
  ensureTransport: () => Promise<EnsureTransportResult>
  disconnect: () => Promise<void>
  now: () => number
  emit: (event: T.GeminiWebEngineEvent) => void
  emitStatus: () => Promise<T.GeminiWebEngineStatus>
}): Promise<T.GeminiWebRecoveryResult> {
  const opts =
    typeof deps.optionsOrTimeout === 'number'
      ? { timeoutMs: deps.optionsOrTimeout }
      : deps.optionsOrTimeout
  await deps.store.load()
  if (!deps.store.hasValidConsent()) {
    return {
      ok: false,
      status: 'error',
      disconnected: true,
      error: envHelper.failWebError('consent_required').error
    }
  }
  const ready = await deps.ensureTransport()
  if (!ready.ok) {
    return { ok: false, status: 'error', disconnected: true, error: ready.error }
  }
  await deps.store.load()
  if (!deps.store.hasValidConsent()) {
    return {
      ok: false,
      status: 'error',
      disconnected: true,
      error: envHelper.failWebError('consent_required').error
    }
  }
  const res = await mm.checkWebPageRecovery({
    ...deps.desiredControls,
    ...opts,
    transport: ready.transport,
    store: deps.store,
    windowHelper: deps.windowHelper(),
    disconnect: deps.disconnect,
    now: deps.now,
    timeoutMs: opts?.timeoutMs ?? deps.defaultTimeoutMs
  })
  if (res.ok && res.status === 'blocked' && res.wallCode && isSafetyWallCode(res.wallCode)) {
    deps.emit({ type: 'safety_wall', error: mapGeminiWebError(res.wallCode, res.detail) })
  }
  const recoveryEvent = stream.toPageRecoveryEvent(res)
  if (recoveryEvent) {
    deps.emit(recoveryEvent)
  }
  void deps.emitStatus()
  return res
}

export async function handleIncomingWebEnvelope(deps: {
  env: GeminiWebEnvelope
  activeStream: T.ActiveWebStreamState | null
  activeAccountHint?: string | null
  endedRequestIds: ReadonlySet<string>
  store: GeminiWebStateStore
  now: () => number
  disconnect: () => Promise<void>
  onAuthWall?: () => void
  onBindAccountHint?: (hint: string) => void
  emit: (event: T.GeminiWebEngineEvent) => void
  emitStatus: () => Promise<T.GeminiWebEngineStatus>
}): Promise<void> {
  if (envHelper.consumeSendSubmittedEnvelope(deps.env, deps.activeStream)) {
    return
  }
  const event = envHelper.resolveWebIncomingEvent(
    deps.env,
    deps.activeStream,
    deps.endedRequestIds,
    deps.now()
  )
  if (event) {
    if (event.type === 'rate_limit_banner') {
      if (
        deps.activeAccountHint &&
        event.accountHint &&
        event.accountHint !== deps.activeAccountHint
      ) {
        return
      }
      if (!deps.activeAccountHint && event.accountHint) {
        deps.onBindAccountHint?.(event.accountHint)
      }
    }
    deps.emit(event)
    if (event.type === 'rate_limit_banner') {
      const mapped = mapGeminiWebError('rate_limited', event.text)
      await deps.store.tripCircuit('rate_limited', mapped.message, deps.now())
      deps.emit({ type: 'safety_wall', error: mapped, sessionId: deps.activeStream?.sessionId })
      await deps.emitStatus().catch(() => undefined)
    }
    return
  }
  const wallEvent = stream.parseSafetyWallEnvelope(
    deps.env,
    deps.activeStream,
    deps.endedRequestIds
  )
  if (wallEvent) {
    if (wallEvent.wall === 'auth_wall') {
      deps.onAuthWall?.()
    }
    await deps.store.tripCircuit(wallEvent.wall, wallEvent.error.message, deps.now())
    if (wallEvent.wall === 'browser_rejected') {
      // Disconnect immediately on managed-browser rejection; never attempt bypass.
      await deps.disconnect().catch(() => undefined)
    }
    deps.emit({ type: 'safety_wall', error: wallEvent.error, sessionId: wallEvent.sessionId })
    await deps.emitStatus().catch(() => undefined)
  }
}
