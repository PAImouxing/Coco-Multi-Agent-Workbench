import type {
  CustomApiChatStreamEvent,
  CustomApiTokenProvider
} from '../../shared/api-tokens/custom-api-tokens'
import type { CustomApiFetchImpl } from './custom-api-models-probe'
import {
  buildProviderAuthHeaders,
  redactAndTruncateApiText,
  redactApiSecret
} from './custom-api-protocol-urls'
import { extractJsonStreamError } from './custom-api-direct-chat-request'
import { consumeChatSseStream } from './custom-api-direct-chat-sse-stream'

export type DirectChatActiveStreamState = {
  controller: AbortController
  settled: boolean
  cancel: () => void
  dispose: () => void
}

export async function runDirectChatStream(ctx: {
  requestId: string
  url: string
  provider: CustomApiTokenProvider
  apiKey: string
  body: Record<string, unknown>
  timeoutMs: number
  fetchImpl: CustomApiFetchImpl
  state: DirectChatActiveStreamState
  emit: (payload: CustomApiChatStreamEvent) => void
  cleanup: () => void
}): Promise<void> {
  const { requestId, url, provider, apiKey, body, timeoutMs, fetchImpl, state, emit, cleanup } = ctx
  let timedOut = false
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  const timer = setTimeout(() => {
    timedOut = true
    state.controller.abort()
  }, timeoutMs)
  const emitTerminal = (payload: CustomApiChatStreamEvent): void => {
    if (state.settled) {
      return
    }
    state.settled = true
    emit(
      payload.type === 'error'
        ? { ...payload, error: redactApiSecret(payload.error, apiKey) }
        : payload
    )
  }

  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...buildProviderAuthHeaders(provider, apiKey)
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: state.controller.signal
    })
    if (!res.ok) {
      const safeDetail = redactAndTruncateApiText(await res.text().catch(() => ''), apiKey, 240)
      emitTerminal({
        type: 'error',
        requestId,
        status: res.status,
        error: safeDetail ? `HTTP ${res.status}: ${safeDetail}` : `HTTP ${res.status}`
      })
      return
    }
    const rawContentType = res.headers.get('content-type') ?? ''
    const mediaType = rawContentType.split(';')[0].trim().toLowerCase()
    if (mediaType === 'application/json') {
      const rawJson = (await res.text().catch(() => '')).trim()
      emitTerminal({
        type: 'error',
        requestId,
        status: res.status,
        error: extractJsonStreamError(rawJson, apiKey)
      })
      return
    }
    if (mediaType !== 'text/event-stream') {
      const safePreview = redactAndTruncateApiText(await res.text().catch(() => ''), apiKey, 180)
      const reason = mediaType
        ? '上游未返回 SSE 事件流（响应类型非 text/event-stream）'
        : '上游未返回 SSE 事件流（缺少 Content-Type 响应头）'
      emitTerminal({
        type: 'error',
        requestId,
        status: res.status,
        error: safePreview ? `${reason}：${safePreview}` : `${reason}。`
      })
      return
    }
    if (!res.body) {
      emitTerminal({ type: 'error', requestId, error: '上游响应缺少流式响应体。' })
      return
    }
    reader = res.body.getReader()
    const { hasValidFrame, hasContent, protocolCompleted, hasMalformedFrame } =
      await consumeChatSseStream({
        reader,
        provider,
        apiKey,
        isSettled: () => state.settled,
        emitDelta: (text) => emit({ type: 'delta', requestId, text }),
        emitReasoning: (text) => emit({ type: 'reasoning', requestId, text }),
        emitError: (error) => emitTerminal({ type: 'error', requestId, error })
      })
    if (!state.settled) {
      if (!hasContent) {
        emitTerminal({
          type: 'error',
          requestId,
          error: hasValidFrame
            ? '上游已完成响应但未返回任何有效回复内容，请检查模型配置或稍后重试。'
            : '上游返回空响应或非有效 SSE 事件流，请检查接口地址与模型配置。'
        })
      } else if (hasMalformedFrame) {
        emitTerminal({
          type: 'error',
          requestId,
          error: '上游流式响应包含损坏的数据帧，部分内容可能缺失，以上已保留已接收内容。'
        })
      } else if (!protocolCompleted) {
        emitTerminal({
          type: 'error',
          requestId,
          error: '上游流式连接提前中断，以上已保留部分生成内容。'
        })
      } else {
        emitTerminal({ type: 'done', requestId })
      }
    }
  } catch (error) {
    if (!state.settled) {
      const msg = timedOut
        ? `流式对话超时（>${timeoutMs}ms）。`
        : error instanceof Error
          ? error.message
          : String(error)
      emitTerminal({ type: 'error', requestId, error: redactApiSecret(msg, apiKey) })
    }
  } finally {
    clearTimeout(timer)
    cleanup()
    if (reader) {
      void reader.cancel().catch(() => undefined)
    }
  }
}
