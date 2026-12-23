import { randomUUID } from 'node:crypto'
import type { GeminiWebAttachmentStore } from './attachment-store'
import { verifyExpectedWebMode } from './web-engine-controls'
import {
  GEMINI_WEB_ANCHOR_PROCESS_ID,
  resolveWebSessionAnchorPlan,
  type EnsureTransportResult,
  type GeminiWebSendParams,
  type GeminiWebStartSendResult
} from './web-engine-session'
import type * as T from './web-engine-types'
import type { GeminiWebMappedError } from './web-errors'
import * as mm from './web-multimodal'
import type { GeminiWebPersistedState, GeminiWebStateStore } from './web-store'
import * as stream from './web-stream'
import * as envHelper from './web-stream-envelope'

const DEFAULT_TAB_READY_TIMEOUT_MS = 12_000

function validateWebSendPreconditions(
  trimmed: string,
  store: GeminiWebStateStore,
  state: GeminiWebPersistedState,
  sessionId: string,
  inFlight: boolean,
  nowMs: number
): { ok: false; error: GeminiWebMappedError } | null {
  if (!trimmed) {
    return envHelper.failWebError('invalid_text')
  }
  if (!store.hasValidConsent()) {
    return envHelper.failWebError('consent_required')
  }
  if (state.circuit.tripped) {
    return envHelper.failWebError(
      state.circuit.reasonCode ?? 'circuit_tripped',
      state.circuit.message
    )
  }
  if (store.isUnknownSendSession(sessionId)) {
    return envHelper.failWebError('unknown_send_result')
  }
  if (inFlight) {
    return envHelper.failWebError('single_flight_busy')
  }
  const cooldownMs = store.getCooldownRemainingMs(nowMs)
  return cooldownMs > 0
    ? envHelper.failWebError('cooldown_active', `剩余冷却 ${cooldownMs}ms`)
    : null
}

type HandshakeOutcome =
  | { submitted: true }
  | { submitted: false; result: { ok: false; error: GeminiWebMappedError } }

export type StartGuardedWebSendDeps = {
  params: GeminiWebSendParams
  opts: T.GeminiWebBridgeEngineOptions
  store: GeminiWebStateStore
  attachmentStore: GeminiWebAttachmentStore
  now: () => number
  isInFlight: () => boolean
  setInFlight: (v: boolean) => void
  setActiveStream: (s: T.ActiveWebStreamState | null) => void
  endedRequestIds: Set<string>
  pendingSendCancelers: Set<() => void>
  ensureTransport: () => Promise<EnsureTransportResult>
  emitStatus: () => Promise<T.GeminiWebEngineStatus>
}

async function recheckSendGuards(
  store: GeminiWebStateStore,
  sessionId: string
): Promise<{ ok: false; error: GeminiWebMappedError } | null> {
  const latest = await store.load()
  if (!store.hasValidConsent()) {
    return envHelper.failWebError('consent_required')
  }
  if (latest.circuit.tripped) {
    return envHelper.failWebError(
      latest.circuit.reasonCode ?? 'circuit_tripped',
      latest.circuit.message
    )
  }
  if (store.isUnknownSendSession(sessionId)) {
    return envHelper.failWebError('unknown_send_result')
  }
  return null
}

export async function startGuardedWebSend(
  deps: StartGuardedWebSendDeps
): Promise<GeminiWebStartSendResult> {
  const { params, opts, store, attachmentStore, now } = deps
  const trimmed = params.text.trim()
  const state = await store.load()
  const blocked = validateWebSendPreconditions(
    trimmed,
    store,
    state,
    params.sessionId,
    deps.isInFlight(),
    now()
  )
  if (blocked) {
    return blocked
  }
  const anchorPlan = resolveWebSessionAnchorPlan({
    sessionId: params.sessionId,
    expectedAnchor: params.expectedAnchor,
    state
  })
  if (!anchorPlan.ok) {
    return anchorPlan
  }
  const requestId = params.requestId ?? randomUUID()
  if (!(await store.acquireSingleFlightLock(requestId, now()))) {
    return envHelper.failWebError('single_flight_busy')
  }
  deps.setInFlight(true)
  deps.endedRequestIds.delete(requestId)
  const activeStream: T.ActiveWebStreamState = {
    requestId,
    sessionId: params.sessionId,
    fullText: '',
    sources: []
  }
  deps.setActiveStream(activeStream)

  let released = false
  const releaseLock = async (): Promise<void> => {
    if (released) {
      return
    }
    released = true
    deps.setInFlight(false)
    deps.setActiveStream(null)
    stream.rememberEndedRequestId(deps.endedRequestIds, requestId)
    await store.releaseSingleFlightLock(requestId).catch(() => undefined)
    void deps.emitStatus()
  }

  try {
    const ready = await deps.ensureTransport()
    if (!ready.ok) {
      await releaseLock()
      return ready
    }
    // Re-check consent/circuit/freeze after async cold-start wait.
    const afterConnectBlocked = await recheckSendGuards(store, params.sessionId)
    if (afterConnectBlocked) {
      await releaseLock()
      return afterConnectBlocked
    }

    const timeoutMs = opts.sendTimeoutMs ?? 30_000
    const anchorFields = {
      expectedConversationId: anchorPlan.expectedConversationId,
      requireNewConversation: anchorPlan.requireNewConversation,
      forbiddenConversationIds: anchorPlan.forbiddenConversationIds
    }
    if (params.expectedMode) {
      const modeCheck = await verifyExpectedWebMode({
        transport: ready.transport,
        store,
        expectedMode: params.expectedMode,
        sessionId: params.sessionId,
        ...anchorFields,
        timeoutMs,
        now
      })
      if (!modeCheck.ok) {
        await releaseLock()
        return modeCheck
      }
    }
    let attachmentTabId: number | undefined
    if (params.attachments && params.attachments.length > 0) {
      const uploaded = await mm.uploadAndWaitWebAttachments({
        transport: ready.transport,
        attachmentStore,
        sessionId: params.sessionId,
        requestId,
        filePaths: params.attachments,
        ...anchorFields,
        timeoutMs: opts.uploadTimeoutMs ?? timeoutMs
      })
      if (!uploaded.ok) {
        await releaseLock()
        return uploaded
      }
      attachmentTabId = uploaded.tabId
    }
    const tabReadyCapMs =
      typeof opts.submitAckTimeoutMs === 'number' && opts.submitAckTimeoutMs > 0
        ? Math.max(100, opts.submitAckTimeoutMs - 1_000)
        : DEFAULT_TAB_READY_TIMEOUT_MS
    const tabReadyTimeoutMs = Math.max(
      100,
      Math.min(DEFAULT_TAB_READY_TIMEOUT_MS, tabReadyCapMs, timeoutMs)
    )
    // Re-check guards immediately before dispatching SEND_PROMPT.
    const beforeDispatchBlocked = await recheckSendGuards(store, params.sessionId)
    if (beforeDispatchBlocked) {
      await releaseLock()
      return beforeDispatchBlocked
    }

    let submitted = false
    let resolveHandshake!: (outcome: HandshakeOutcome) => void
    const handshake = new Promise<HandshakeOutcome>((resolve) => {
      resolveHandshake = resolve
    })
    let cancelPending: (() => void) | null = null

    const settleHandshake = (outcome: HandshakeOutcome): void => {
      if (cancelPending) {
        deps.pendingSendCancelers.delete(cancelPending)
        cancelPending = null
      }
      resolveHandshake(outcome)
    }

    activeStream.onSubmitted = () => {
      if (!submitted) {
        submitted = true
        settleHandshake({ submitted: true })
      }
    }

    const completion = (async (): Promise<T.GeminiWebSendResult> => {
      let result: T.GeminiWebSendResult
      try {
        result = await stream.dispatchWebPrompt({
          transport: ready.transport,
          store,
          attachmentStore,
          now,
          activeStream,
          requestId,
          sessionId: params.sessionId,
          text: trimmed,
          textDigest: envHelper.digestPrompt(trimmed),
          attachments: params.attachments,
          skipAttachmentUpload: true,
          ...anchorFields,
          expectedMode: params.expectedMode,
          expectedTabId: attachmentTabId,
          tabReadyTimeoutMs,
          timeoutMs,
          firstTokenTimeoutMs: opts.firstTokenTimeoutMs,
          idleTimeoutMs: opts.idleTimeoutMs,
          totalTimeoutMs: opts.totalTimeoutMs,
          uploadTimeoutMs: opts.uploadTimeoutMs,
          imageFetchTimeoutMs: opts.imageFetchTimeoutMs
        })
      } catch (err) {
        result = envHelper.failWebError('unknown_send_result', err)
      }
      await releaseLock()
      if (!submitted) {
        if (result.ok) {
          submitted = true
          settleHandshake({ submitted: true })
        } else {
          settleHandshake({ submitted: false, result })
        }
      }
      return result
    })()

    cancelPending = () => {
      if (!submitted) {
        void releaseLock()
        settleHandshake({
          submitted: false,
          result: envHelper.failWebError('ws_disconnected', '桥接已释放')
        })
      }
    }
    deps.pendingSendCancelers.add(cancelPending)

    const outcome = await handshake
    if (!outcome.submitted) {
      return outcome.result
    }
    return {
      ok: true,
      requestId,
      sessionId: params.sessionId,
      anchor: {
        processInstanceId: GEMINI_WEB_ANCHOR_PROCESS_ID,
        transcriptFingerprint: anchorPlan.initialAnchorFingerprint,
        boundAt: now()
      },
      completion
    }
  } catch (err) {
    await releaseLock()
    return envHelper.failWebError('unknown_send_result', err)
  }
}
