import { launchGeminiWebBrowserHost } from './browser-host'
import { extractConversationIdFromWebUrl } from './web-engine-session'
import type * as T from './web-engine-types'
import {
  isGeminiWebErrorCode,
  isSafetyWallCode,
  mapGeminiWebError,
  redactErrorDetail,
  type GeminiWebErrorCode
} from './web-errors'
import * as mm from './web-multimodal'
import { parseFinishReason, parseGeneratedImageUrls, parseWebSources } from './web-stream-envelope'
import type { GeminiWebEnvelope } from './ws-protocol'

export {
  applyWebStreamEnvelope,
  isEndedRequestEnvelope,
  matchesActiveStream,
  parseFinishReason,
  parseGeneratedImageUrls,
  parseInteractiveCardsEnvelope,
  parseSafetyWallEnvelope,
  parseWebSources,
  rememberEndedRequestId,
  toPageRecoveryEvent
} from './web-stream-envelope'

const DEFAULT_FIRST_TOKEN_TIMEOUT_MS = 45_000
const DEFAULT_IDLE_TIMEOUT_MS = 35_000
const DEFAULT_TOTAL_TIMEOUT_MS = 180_000

const TIMEOUT_REASON_BY_CODE: Partial<Record<GeminiWebErrorCode, T.GeminiWebStreamFinishReason>> = {
  stream_first_token_timeout: 'first_token_timeout',
  stream_idle_timeout: 'idle_timeout',
  stream_total_timeout: 'total_timeout'
}

function hasPartialStreamOutput(activeStream: T.ActiveWebStreamState | null): boolean {
  return Boolean(
    activeStream &&
    (activeStream.fullText ||
      activeStream.thoughtSummary ||
      activeStream.sources.length > 0 ||
      (activeStream.generatedImageUrls?.length ?? 0) > 0)
  )
}

async function collectTurnOutputs(
  params: T.DispatchWebPromptParams,
  p: Record<string, unknown>
): Promise<{
  text: string
  thought?: string
  sources: T.GeminiWebSourceItem[]
  generatedImages: T.GeminiWebGeneratedImage[]
  generatedImageUrls?: string[]
}> {
  const { activeStream, attachmentStore, transport, timeoutMs } = params
  const generatedImageUrls = parseGeneratedImageUrls([
    ...(Array.isArray(p.generatedImageUrls) ? p.generatedImageUrls : []),
    ...(activeStream?.generatedImageUrls ?? [])
  ])
  const generatedImages =
    generatedImageUrls && attachmentStore
      ? await mm.fetchAndSaveGeneratedImages({
          transport,
          attachmentStore,
          urls: generatedImageUrls,
          timeoutMs: params.imageFetchTimeoutMs ?? timeoutMs
        })
      : []
  const text =
    typeof p.text === 'string' && p.text.length > 0 ? p.text : (activeStream?.fullText ?? '')
  const thought =
    typeof p.thoughtSummary === 'string' ? p.thoughtSummary : activeStream?.thoughtSummary
  const sources = parseWebSources(p.sources) ?? activeStream?.sources ?? []
  return { text, thought, sources, generatedImages, generatedImageUrls }
}

export async function dispatchWebPrompt(
  params: T.DispatchWebPromptParams
): Promise<T.GeminiWebSendResult> {
  const { transport, store, attachmentStore, now, activeStream } = params
  const { requestId, sessionId, text, textDigest, attachments, timeoutMs } = params
  const totalTimeoutMs = params.totalTimeoutMs ?? Math.max(timeoutMs, DEFAULT_TOTAL_TIMEOUT_MS)
  const firstTokenTimeoutMs =
    params.firstTokenTimeoutMs ?? Math.min(DEFAULT_FIRST_TOKEN_TIMEOUT_MS, totalTimeoutMs)
  const idleTimeoutMs = params.idleTimeoutMs ?? Math.min(DEFAULT_IDLE_TIMEOUT_MS, totalTimeoutMs)
  const transportTimeoutMs = Math.max(timeoutMs, totalTimeoutMs + 5_000)
  let expectedTabId = params.expectedTabId
  if (!params.skipAttachmentUpload && attachments && attachments.length > 0 && attachmentStore) {
    // Upload and confirm attachment readiness before WAL/cooldown so failed uploads are side-effect free.
    const uploaded = await mm.uploadAndWaitWebAttachments({
      transport,
      attachmentStore,
      sessionId,
      requestId,
      filePaths: attachments,
      timeoutMs: params.uploadTimeoutMs ?? timeoutMs,
      expectedConversationId: params.expectedConversationId,
      requireNewConversation: params.requireNewConversation,
      forbiddenConversationIds: params.forbiddenConversationIds
    })
    if (!uploaded.ok) {
      return uploaded
    }
    expectedTabId = expectedTabId ?? uploaded.tabId
  }
  const sendAt = now()
  await store.beginWal({ requestId, sessionId, textDigest, nowMs: sendAt })
  await store.advanceWal('dispatched', sendAt)
  await store.recordSendTimestamp(sendAt)
  // Final guard re-check after WAL/timestamp writes so revoke/trip/freeze during disk I/O aborts cleanly.
  const latest = await store.load()
  if (!store.hasValidConsent() || latest.circuit.tripped || store.isUnknownSendSession(sessionId)) {
    await store.clearWal()
    const error = !store.hasValidConsent()
      ? mapGeminiWebError('consent_required')
      : latest.circuit.tripped
        ? mapGeminiWebError(latest.circuit.reasonCode ?? 'circuit_tripped', latest.circuit.message)
        : mapGeminiWebError('unknown_send_result')
    return { ok: false, error }
  }
  let res: GeminiWebEnvelope
  try {
    res = await transport.sendRequest(
      'SEND_PROMPT',
      {
        requestId,
        sessionId,
        text,
        firstTokenTimeoutMs,
        idleTimeoutMs,
        totalTimeoutMs,
        ...(typeof params.tabReadyTimeoutMs === 'number'
          ? { tabReadyTimeoutMs: params.tabReadyTimeoutMs }
          : {}),
        ...(typeof expectedTabId === 'number' ? { expectedTabId } : {}),
        ...(params.expectedConversationId
          ? { expectedConversationId: params.expectedConversationId }
          : {}),
        ...(params.requireNewConversation ? { requireNewConversation: true } : {}),
        ...(params.forbiddenConversationIds?.length
          ? { forbiddenConversationIds: [...params.forbiddenConversationIds] }
          : {}),
        ...(params.expectedMode ? { expectedMode: params.expectedMode } : {})
      },
      transportTimeoutMs
    )
  } catch (err) {
    await store.markUnknownSend({
      sessionId,
      requestId,
      textDigest,
      reason: redactErrorDetail(err),
      nowMs: now()
    })
    const hasPartial = hasPartialStreamOutput(activeStream)
    return {
      ok: false,
      error: mapGeminiWebError('unknown_send_result', err),
      ...(hasPartial && activeStream
        ? {
            incomplete: true,
            partialText: activeStream.fullText,
            ...(activeStream.thoughtSummary ? { thoughtSummary: activeStream.thoughtSummary } : {}),
            ...(activeStream.sources.length > 0 ? { sources: activeStream.sources } : {}),
            ...(activeStream.generatedImageUrls
              ? { generatedImageUrls: activeStream.generatedImageUrls }
              : {})
          }
        : {})
    }
  }
  const p = res.payload
  const hasPartial = hasPartialStreamOutput(activeStream)
  const wall = p.safetyWall ?? p.wallCode ?? p.errorCode
  if (isSafetyWallCode(wall) && !(wall === 'dom_mismatch' && hasPartial)) {
    const mapped = mapGeminiWebError(wall, p.detail ?? p.message)
    await store.tripCircuit(wall, mapped.message, now())
    await store.clearWal()
    return { ok: false, error: mapped }
  }
  if (p.ok === false || (wall === 'dom_mismatch' && hasPartial)) {
    const knownCode = isGeminiWebErrorCode(p.errorCode) ? p.errorCode : undefined
    const isTimeoutCode = Boolean(knownCode && knownCode in TIMEOUT_REASON_BY_CODE)
    if (
      p.incomplete === true ||
      knownCode === 'unknown_send_result' ||
      isTimeoutCode ||
      hasPartial
    ) {
      const errCode: GeminiWebErrorCode =
        knownCode && (knownCode === 'unknown_send_result' || isTimeoutCode)
          ? knownCode
          : hasPartial
            ? 'unknown_send_result'
            : (knownCode ?? 'stream_total_timeout')
      const finishReason =
        parseFinishReason(p.finishReason) ??
        (isTimeoutCode ? TIMEOUT_REASON_BY_CODE[errCode] : undefined)
      const out = await collectTurnOutputs(params, p)
      // Freeze session via markUnknownSend so incomplete/interrupted turns are never auto-resent.
      await store.markUnknownSend({
        sessionId,
        requestId,
        textDigest,
        reason: errCode,
        nowMs: now()
      })
      return {
        ok: false,
        error: mapGeminiWebError(errCode, p.detail ?? p.message),
        incomplete: true,
        ...(finishReason ? { finishReason } : {}),
        partialText: out.text,
        ...(out.thought ? { thoughtSummary: out.thought } : {}),
        ...(out.sources.length > 0 ? { sources: out.sources } : {}),
        ...(out.generatedImages.length > 0 ? { generatedImages: out.generatedImages } : {}),
        ...(out.generatedImageUrls ? { generatedImageUrls: out.generatedImageUrls } : {})
      }
    }
    await store.clearWal()
    return {
      ok: false,
      error: mapGeminiWebError(knownCode ?? 'dom_mismatch', p.detail ?? p.message)
    }
  }
  await store.advanceWal('confirmed', now())
  const webUrl =
    typeof p.webUrl === 'string' && p.webUrl.trim() ? p.webUrl.trim() : activeStream?.webUrl
  const conversationId =
    (typeof p.conversationId === 'string' && p.conversationId.trim()
      ? p.conversationId.trim()
      : activeStream?.conversationId) ?? extractConversationIdFromWebUrl(webUrl)
  if (webUrl || conversationId) {
    await store.bindSession(sessionId, {
      ...(webUrl ? { webUrl } : {}),
      ...(conversationId ? { conversationId } : {})
    })
  }
  await store.clearWal()
  const out = await collectTurnOutputs(params, p)
  return {
    ok: true,
    requestId,
    sessionId,
    text: out.text,
    ...(out.thought ? { thoughtSummary: out.thought } : {}),
    sources: out.sources,
    ...(out.generatedImages.length > 0 ? { generatedImages: out.generatedImages } : {}),
    ...(out.generatedImageUrls ? { generatedImageUrls: out.generatedImageUrls } : {}),
    ...(conversationId ? { conversationId } : {}),
    ...(webUrl ? { webUrl } : {})
  }
}

export async function stopWebGeneration(
  transport: T.GeminiWebEngineTransport | null,
  sessionId: string,
  timeoutMs: number
): Promise<T.GeminiWebStopResult> {
  const unconfirmed = (detail: unknown): T.GeminiWebStopResult => ({
    ok: false,
    confirmedStopped: false,
    error: mapGeminiWebError('stop_unconfirmed', detail)
  })
  if (!transport?.isConnected()) {
    return unconfirmed('扩展未连接')
  }
  try {
    const { payload: p } = await transport.sendRequest('STOP_GENERATION', { sessionId }, timeoutMs)
    return p.confirmedStopped === true
      ? { ok: true, confirmedStopped: true }
      : unconfirmed(p.detail ?? p.message)
  } catch (err) {
    return unconfirmed(err)
  }
}

export async function connectGeminiWebHost(
  opts: T.GeminiWebBridgeEngineOptions,
  onEnvelope: (env: GeminiWebEnvelope) => void
): Promise<T.ConnectGeminiWebHostResult> {
  const factory = opts.hostFactory ?? launchGeminiWebBrowserHost
  const launched = await factory({
    ...opts.hostOptions,
    userDataDir: opts.userDataDir,
    wsServerOptions: { onEvent: onEnvelope }
  })
  if (!launched.ok) {
    return { ok: false, error: mapGeminiWebError(launched.code, launched.message) }
  }
  return {
    ok: true,
    windowHelper: launched.windowHelper,
    shutdown: launched.shutdown,
    transport: {
      sendRequest: (type, payload, timeoutMs) =>
        launched.wsServer.sendRequest(type, payload, timeoutMs),
      isConnected: () => launched.wsServer.getStats().authenticated,
      close: () => launched.wsServer.close()
    }
  }
}
