import type {
  AttachmentUploadErrorCode,
  GeminiWebAttachmentStore,
  UploadedAttachmentRecord
} from './attachment-store'
import { GEMINI_IMAGE_PREFIX } from './gemini-image-protocol'
import type * as T from './web-engine-types'
import {
  isGeminiWebErrorCode,
  mapGeminiWebError,
  type GeminiWebErrorCode,
  type GeminiWebMappedError
} from './web-errors'
import { isPlainRecord } from './ws-protocol'

export { checkWebPageRecovery } from './web-recovery'

type CardKind = T.GeminiWebInteractiveCard['kind']
type BridgePayloadResult =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; error: GeminiWebMappedError }

export type UploadAttachmentsResult =
  | { ok: true; uploads: UploadedAttachmentRecord[]; tabId?: number }
  | { ok: false; error: GeminiWebMappedError }

export type ScanInteractiveCardsResult =
  | { ok: true; cards: T.GeminiWebInteractiveCard[] }
  | { ok: false; error: GeminiWebMappedError }

const fail = (code: GeminiWebErrorCode, detail?: unknown) => ({
  ok: false as const,
  error: mapGeminiWebError(code, detail)
})

const readStr = (record: Record<string, unknown>, key: string): string | undefined =>
  typeof record[key] === 'string' && record[key].trim().length > 0 ? record[key].trim() : undefined

const isCardKind = (value: unknown): value is CardKind =>
  value === 'options' || value === 'research_plan' || value === 'single_approval'

function mapUploadFailure(code: AttachmentUploadErrorCode, detail: string): GeminiWebMappedError {
  if (code === 'attachment_too_large') {
    // Distinguish turn-total limit from single-file limit via store validation detail.
    const mappedCode: GeminiWebErrorCode = /turn attachments exceed/i.test(detail)
      ? 'attachment_total_too_large'
      : 'attachment_too_large'
    return mapGeminiWebError(mappedCode, detail)
  }
  return mapGeminiWebError('attachment_upload_failed', detail)
}

async function sendBridgePayload(
  transport: T.GeminiWebEngineTransport,
  type: string,
  payload: Record<string, unknown>,
  timeoutMs?: number,
  timeoutFallbackCode?: GeminiWebErrorCode
): Promise<BridgePayloadResult> {
  if (!transport.isConnected()) {
    return fail('ws_disconnected')
  }
  try {
    return { ok: true, payload: (await transport.sendRequest(type, payload, timeoutMs)).payload }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const code: GeminiWebErrorCode = /timed?\s*out/i.test(message)
      ? (timeoutFallbackCode ?? 'ws_request_timeout')
      : 'ws_disconnected'
    return fail(code, message)
  }
}

export async function uploadAndWaitWebAttachments(params: {
  transport: T.GeminiWebEngineTransport
  attachmentStore: GeminiWebAttachmentStore
  sessionId: string
  requestId: string
  filePaths: readonly string[]
  timeoutMs: number
  expectedConversationId?: string
  requireNewConversation?: boolean
  forbiddenConversationIds?: readonly string[]
}): Promise<UploadAttachmentsResult> {
  const { transport, attachmentStore, sessionId, requestId, filePaths, timeoutMs } = params
  if (filePaths.length === 0) {
    return { ok: true, uploads: [] }
  }
  const anchor = {
    ...(params.expectedConversationId
      ? { expectedConversationId: params.expectedConversationId }
      : {}),
    ...(params.requireNewConversation ? { requireNewConversation: true } : {}),
    ...(params.forbiddenConversationIds?.length
      ? { forbiddenConversationIds: [...params.forbiddenConversationIds] }
      : {})
  }
  const uploaded = await attachmentStore.uploadLocalFiles({
    sessionId,
    requestId,
    filePaths,
    transport,
    timeoutMs,
    ...anchor
  })
  if (!uploaded.ok) {
    return { ok: false, error: mapUploadFailure(uploaded.code, uploaded.detail) }
  }
  const ready = await sendBridgePayload(
    transport,
    'WAIT_ATTACHMENTS_READY',
    {
      sessionId,
      requestId,
      expectedCount: filePaths.length,
      timeoutMs,
      ...anchor,
      ...(uploaded.tabId !== undefined ? { expectedTabId: uploaded.tabId } : {})
    },
    timeoutMs,
    'attachment_not_ready'
  )
  if (!ready.ok) {
    return ready
  }
  if (ready.payload.ok !== true) {
    return fail('attachment_not_ready', ready.payload.detail ?? ready.payload.errorCode)
  }
  const tabId = typeof ready.payload.tabId === 'number' ? ready.payload.tabId : uploaded.tabId
  return { ok: true, uploads: uploaded.uploads, ...(tabId !== undefined ? { tabId } : {}) }
}

export async function fetchAndSaveGeneratedImages(params: {
  transport: T.GeminiWebEngineTransport
  attachmentStore: GeminiWebAttachmentStore
  urls: readonly string[]
  timeoutMs: number
}): Promise<T.GeminiWebGeneratedImage[]> {
  const { transport, attachmentStore, urls, timeoutMs } = params
  if (urls.length === 0 || !transport.isConnected()) {
    return []
  }
  const savedImages: T.GeminiWebGeneratedImage[] = []
  const seenUrls = new Set<string>()
  const seenImageIds = new Set<string>()
  for (const rawUrl of urls) {
    const url = rawUrl.trim()
    if (!url || seenUrls.has(url)) {
      continue
    }
    seenUrls.add(url)
    try {
      const { payload } = await transport.sendRequest('FETCH_GENERATED_IMAGE', { url }, timeoutMs)
      if (payload.ok !== true || typeof payload.dataBase64 !== 'string' || !payload.dataBase64) {
        continue
      }
      const saved = await attachmentStore.saveGeneratedImage(
        Buffer.from(payload.dataBase64, 'base64')
      )
      if (!seenImageIds.has(saved.imageId)) {
        seenImageIds.add(saved.imageId)
        // Expose only local custom-protocol URL so remote links and cookies never reach renderer.
        savedImages.push({
          imageId: saved.imageId,
          url: `${GEMINI_IMAGE_PREFIX}${saved.imageId}`,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes
        })
      }
    } catch {
      // Skip single image failure so text reply is never blocked.
    }
  }
  return savedImages
}

export function parseInteractiveCards(
  raw: unknown,
  fallbackSessionId: string
): T.GeminiWebInteractiveCard[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const cards: T.GeminiWebInteractiveCard[] = []
  for (const item of raw) {
    if (!isPlainRecord(item) || !isCardKind(item.kind) || !Array.isArray(item.actions)) {
      continue
    }
    const cardId = readStr(item, 'cardId')
    const sessionId = readStr(item, 'sessionId') ?? fallbackSessionId.trim()
    if (!cardId || !sessionId) {
      continue
    }
    const actions: T.GeminiWebInteractiveCardAction[] = item.actions.flatMap((rawAction) => {
      const actionId = isPlainRecord(rawAction) ? readStr(rawAction, 'actionId') : undefined
      return actionId && isPlainRecord(rawAction)
        ? [{ actionId, label: readStr(rawAction, 'label') ?? actionId }]
        : []
    })
    if (actions.length > 0) {
      cards.push({
        cardId,
        sessionId,
        kind: item.kind,
        title: typeof item.title === 'string' ? item.title.trim() : '',
        actions,
        hasCustomInput: item.hasCustomInput === true
      })
    }
  }
  return cards
}

export async function scanWebInteractiveCards(
  transport: T.GeminiWebEngineTransport,
  sessionId: string,
  timeoutMs?: number
): Promise<ScanInteractiveCardsResult> {
  const req = await sendBridgePayload(transport, 'SCAN_CARDS', { sessionId }, timeoutMs)
  if (!req.ok) {
    return req
  }
  const { payload } = req
  if (payload.ok === false) {
    const rawCode = payload.safetyWall ?? payload.wallCode ?? payload.errorCode ?? payload.error
    const code = isGeminiWebErrorCode(rawCode) ? rawCode : 'dom_mismatch'
    return fail(code, payload.detail ?? payload.message)
  }
  return { ok: true, cards: parseInteractiveCards(payload.cards, sessionId) }
}

export async function clickWebInteractiveCard(
  transport: T.GeminiWebEngineTransport,
  params: T.GeminiWebCardClickParams,
  timeoutMs?: number
): Promise<T.GeminiWebCardClickResult> {
  const body: Record<string, unknown> = {
    cardId: params.cardId,
    sessionId: params.sessionId,
    actionId: params.actionId,
    ...(params.customInputText !== undefined ? { customInputText: params.customInputText } : {})
  }
  const req = await sendBridgePayload(transport, 'CLICK_CARD', body, timeoutMs)
  if (!req.ok) {
    return req
  }
  const { payload } = req
  if (payload.ok !== true) {
    const rawCode = payload.safetyWall ?? payload.wallCode ?? payload.errorCode ?? payload.error
    const code = isGeminiWebErrorCode(rawCode) ? rawCode : 'card_action_not_found'
    return fail(code, payload.detail ?? payload.message)
  }
  return {
    ok: true,
    cardId: readStr(payload, 'cardId') ?? params.cardId,
    actionId: readStr(payload, 'actionId') ?? params.actionId,
    kind: isCardKind(payload.kind) ? payload.kind : 'options'
  }
}
