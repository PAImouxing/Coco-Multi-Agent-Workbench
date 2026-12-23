import { sanitizeGeminiInteractiveCard } from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type * as BT from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type * as WT from '../../gemini/web/web-engine-types'
import {
  GEMINI_WEB_PROCESS_INSTANCE_ID,
  mapWebErrorToSendErrorCode,
  mapWebStatusToDesktopStatus
} from './gemini-web-ipc-mapper'

export function mapWebInteractiveCards(
  cards: readonly WT.GeminiWebInteractiveCard[]
): BT.GeminiDesktopInteractiveCard[] {
  const out: BT.GeminiDesktopInteractiveCard[] = []
  for (const card of cards) {
    const kind =
      card.kind === 'research_plan'
        ? 'research_plan'
        : card.kind === 'options'
          ? 'structured_question'
          : 'sensitive_confirm'
    const sanitized = sanitizeGeminiInteractiveCard({
      fingerprint: card.cardId,
      kind,
      title: card.title,
      body: '',
      allowsCustomInput: card.hasCustomInput,
      actions: card.actions.map((a, index) => ({
        name: a.actionId,
        label: a.label,
        kind: kind === 'structured_question' ? 'option' : index === 0 ? 'primary' : 'secondary',
        index
      }))
    })
    if (sanitized) {
      out.push(sanitized)
    }
  }
  return out
}

export const mapWebGeneratedImages = (
  images?: readonly WT.GeminiWebGeneratedImage[]
): BT.GeminiDesktopGeneratedImage[] | undefined =>
  images?.length
    ? images.map(({ imageId: id, url, mimeType, sizeBytes }) => ({ id, url, mimeType, sizeBytes }))
    : undefined

export function mapWebSendOutcome(
  sessionId: string,
  res: WT.GeminiWebSendResult,
  quota: BT.GeminiDesktopQuotaSnapshot,
  nowMs: number,
  requestIdFallback = ''
): {
  result: BT.GeminiDesktopSendResult
  events: BT.GeminiDesktopBridgeEvent[]
  hasGeneratedImages: boolean
} {
  const generatedImages = mapWebGeneratedImages(res.generatedImages)
  const rich = {
    ...(res.thoughtSummary !== undefined ? { thoughtSummary: res.thoughtSummary } : {}),
    ...(res.sources?.length ? { sources: res.sources } : {}),
    ...(generatedImages ? { generatedImages } : {})
  }
  if (res.ok) {
    const anchor: BT.GeminiDesktopSessionAnchor = {
      processInstanceId: GEMINI_WEB_PROCESS_INSTANCE_ID,
      transcriptFingerprint: res.conversationId?.trim() || res.webUrl?.trim() || res.sessionId,
      boundAt: nowMs
    }
    const { requestId, sessionId: sid } = res
    return {
      result: { ok: true, requestId, sessionId: sid, anchor, clearDraft: true, quota },
      events: [
        { type: 'completed', requestId, sessionId: sid, replyText: res.text, anchor, ...rich }
      ],
      hasGeneratedImages: Boolean(generatedImages?.length)
    }
  }
  const events: BT.GeminiDesktopBridgeEvent[] = []
  const reqId = requestIdFallback
  const isUnknownOrIncomplete =
    res.finishReason !== 'stopped' &&
    (res.error.code === 'unknown_send_result' || res.incomplete === true)
  const partialReply = res.partialText?.trim() ? res.partialText : undefined
  if (res.finishReason === 'stopped') {
    events.push({
      type: 'stopped',
      requestId: reqId,
      sessionId,
      replyText: res.partialText ?? '',
      ...rich
    })
  } else if (isUnknownOrIncomplete) {
    // Emit error before session_frozen when partial output exists so renderer flushes streamed text.
    const { code, message } = res.error
    const lead: BT.GeminiDesktopBridgeEvent = partialReply
      ? { type: 'error', requestId: reqId, sessionId, code, message, replyText: partialReply }
      : {
          type: 'send_unknown',
          requestId: reqId,
          sessionId,
          message,
          ...(res.partialText ? { replyText: res.partialText } : {})
        }
    events.push(lead, { type: 'session_frozen', sessionId, reason: message })
  } else if (reqId) {
    events.push({
      type: 'error',
      requestId: reqId,
      sessionId,
      code: mapWebErrorToSendErrorCode(res.error.code),
      message: res.error.message
    })
  }
  return {
    result: {
      ok: false,
      code: mapWebErrorToSendErrorCode(res.error.code),
      message: res.error.message,
      preserveDraft: true,
      ...(isUnknownOrIncomplete ? { sessionFrozen: true, unknownSendResult: true } : {}),
      quota
    },
    events,
    hasGeneratedImages: false
  }
}

export async function trackWebSendCompletion(deps: {
  completion: Promise<WT.GeminiWebSendResult>
  sessionId: string
  requestId: string
  attachments?: readonly string[]
  expectedUiMode?: BT.GeminiDesktopUiMode
  isDisposed: () => boolean
  getStatus: () => Promise<WT.GeminiWebEngineStatus>
  buildQuota: (status: WT.GeminiWebEngineStatus, nowMs: number) => BT.GeminiDesktopQuotaSnapshot
  now: () => number
  getTurnFlags: () => { deepResearchEnabled: boolean; currentMode: BT.GeminiDesktopUiMode }
  onEvent?: (event: BT.GeminiDesktopBridgeEvent) => void
  onSendEnded: () => void
  onTurnCompleted: (highCost: boolean) => void
}): Promise<void> {
  let highCost: boolean | null = null
  try {
    const res = await deps.completion
    if (deps.isDisposed()) {
      return
    }
    const nowMs = deps.now()
    const outcome = mapWebSendOutcome(
      deps.sessionId,
      res,
      deps.buildQuota(await deps.getStatus(), nowMs),
      nowMs,
      deps.requestId
    )
    for (const ev of outcome.events) {
      deps.onEvent?.(ev)
    }
    if (outcome.result.ok) {
      const flags = deps.getTurnFlags()
      highCost = Boolean(
        deps.attachments?.length ||
        flags.deepResearchEnabled ||
        flags.currentMode === 'task' ||
        deps.expectedUiMode === 'task' ||
        outcome.hasGeneratedImages
      )
    }
  } finally {
    deps.onSendEnded()
  }
  if (highCost !== null && !deps.isDisposed()) {
    deps.onTurnCompleted(highCost)
  }
}

export function mapWebEngineEventToDesktopEvent(
  event: WT.GeminiWebEngineEvent,
  ctx: { lastHealth: BT.GeminiDesktopHealthReport | null; platform: string; nowMs: number }
): BT.GeminiDesktopBridgeEvent | null {
  if (event.type === 'status') {
    return {
      type: 'status_changed',
      snapshot: mapWebStatusToDesktopStatus(event.status, ctx.lastHealth, ctx.platform, ctx.nowMs)
    }
  }
  if (
    event.type === 'stream_delta' ||
    event.type === 'stream_replace' ||
    (event.type === 'stream_incomplete' && event.fullText.trim().length > 0)
  ) {
    return {
      type: 'reply_chunk',
      requestId: event.requestId,
      sessionId: event.sessionId,
      replyText: event.fullText,
      busy: event.type !== 'stream_incomplete',
      ...(event.thoughtSummary !== undefined ? { thoughtSummary: event.thoughtSummary } : {}),
      ...(event.sources?.length ? { sources: event.sources } : {})
    }
  }
  if (event.type === 'interactive_cards') {
    const cards = mapWebInteractiveCards(event.cards)
    return cards.length > 0
      ? {
          type: 'interactive_cards',
          sessionId: event.sessionId,
          processInstanceId: GEMINI_WEB_PROCESS_INSTANCE_ID,
          cards
        }
      : null
  }
  if (event.type === 'safety_wall') {
    return {
      type: 'error',
      requestId: '',
      sessionId: event.sessionId ?? '',
      code: event.error.code,
      message: event.error.message,
      trippedCircuit: true
    }
  }
  return null
}

export function createRequestEventBuffer(
  isDisposed: () => boolean,
  emit: (event: BT.GeminiDesktopBridgeEvent) => void
) {
  const buffers = new Map<string, { sessionId?: string; events: BT.GeminiDesktopBridgeEvent[] }>()
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const discard = (requestId: string): void => {
    buffers.delete(requestId)
    const timer = timers.get(requestId)
    if (timer !== undefined) {
      clearTimeout(timer)
      timers.delete(requestId)
    }
  }
  const findQueue = (event: BT.GeminiDesktopBridgeEvent, explicitRequestId?: string) => {
    const reqId =
      explicitRequestId ||
      ('requestId' in event && typeof event.requestId === 'string' ? event.requestId : '')
    if (reqId) {
      return buffers.get(reqId)?.events
    }
    if ((event.type === 'error' || event.type === 'interactive_cards') && event.sessionId) {
      return [...buffers.values()].find((entry) => entry.sessionId === event.sessionId)?.events
    }
    return undefined
  }
  return {
    begin: (requestId: string, sessionId?: string) => {
      discard(requestId)
      buffers.set(requestId, { sessionId, events: [] })
    },
    emit: (event: BT.GeminiDesktopBridgeEvent, explicitRequestId?: string) => {
      const queue = findQueue(event, explicitRequestId)
      if (queue) {
        queue.push(event)
      } else {
        emit(event)
      }
    },
    discard,
    flushNextTick: (requestId: string) => {
      timers.set(
        requestId,
        setTimeout(() => {
          timers.delete(requestId)
          const queued = buffers.get(requestId)?.events
          buffers.delete(requestId)
          if (queued && !isDisposed()) {
            for (const ev of queued) {
              emit(ev)
            }
          }
        }, 0)
      )
    },
    clearAll: () => {
      for (const timer of timers.values()) {
        clearTimeout(timer)
      }
      timers.clear()
      buffers.clear()
    }
  }
}
