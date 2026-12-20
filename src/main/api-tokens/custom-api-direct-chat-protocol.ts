import type { CustomApiTokenProvider } from '../../shared/api-tokens/custom-api-tokens'
import { redactAndTruncateApiText, redactApiSecret } from './custom-api-protocol-urls'
import { isRecord, readErrorText } from './custom-api-direct-chat-request'

export type FrameOutcome = 'continue' | 'done' | 'error'

export type FrameParseResult = {
  outcome: FrameOutcome
  validFrame: boolean
  completed: boolean
  hasContent: boolean
  malformed?: boolean
}

export type StreamCallbacks = {
  onDelta: (text: string) => void
  onReasoning: (text: string) => void
  onError: (error: string) => void
}

const isNullableString = (v: unknown): boolean =>
  v === undefined || v === null || typeof v === 'string'

const isNullableRecord = (v: unknown): boolean => v === undefined || v === null || isRecord(v)

const emitProtocolError = (
  cb: StreamCallbacks,
  apiKey: string,
  text: string,
  fallback: string
): FrameParseResult => {
  cb.onError(redactApiSecret(text || fallback, apiKey))
  return ERROR_FRAME
}

const EMPTY_FRAME: FrameParseResult = {
  outcome: 'continue',
  validFrame: false,
  completed: false,
  hasContent: false
}
const DONE_MARKER_FRAME: FrameParseResult = {
  outcome: 'done',
  validFrame: false,
  completed: true,
  hasContent: false
}
const ERROR_FRAME: FrameParseResult = {
  outcome: 'error',
  validFrame: true,
  completed: false,
  hasContent: false
}

const MALFORMED_FRAME: FrameParseResult = {
  outcome: 'continue',
  validFrame: false,
  completed: false,
  hasContent: false,
  malformed: true
}

export function parseChatSseFrame(
  provider: CustomApiTokenProvider,
  eventName: string,
  data: string,
  apiKey: string,
  cb: StreamCallbacks
): FrameParseResult {
  const trimmed = data.trim()
  const normalizedEvent = eventName.trim().toLowerCase()
  if (
    normalizedEvent === 'ping' ||
    normalizedEvent === 'keepalive' ||
    normalizedEvent === 'heartbeat'
  ) {
    return EMPTY_FRAME
  }
  // 显式 SSE event: error 在按厂商分流前统一拦截，先完整脱敏再截断
  if (normalizedEvent === 'error') {
    let errText = ''
    if (trimmed) {
      try {
        const errPayload: unknown = JSON.parse(trimmed)
        errText = isRecord(errPayload)
          ? readErrorText(errPayload.error) || readErrorText(errPayload)
          : readErrorText(errPayload)
      } catch {
        errText = trimmed
      }
    }
    const safeErr = redactAndTruncateApiText(errText, apiKey, 240)
    cb.onError(safeErr || '上游 SSE 流返回错误事件。')
    return ERROR_FRAME
  }
  if (!trimmed) {
    return EMPTY_FRAME
  }
  if (provider !== 'anthropic' && provider !== 'google' && trimmed === '[DONE]') {
    return DONE_MARKER_FRAME
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return MALFORMED_FRAME
  }
  if (!isRecord(parsed)) {
    return MALFORMED_FRAME
  }

  if (provider === 'anthropic') {
    if (parsed.type === 'ping') {
      return EMPTY_FRAME
    }
    if (
      eventName === 'error' ||
      parsed.type === 'error' ||
      (parsed.error !== undefined && parsed.error !== null)
    ) {
      return emitProtocolError(
        cb,
        apiKey,
        readErrorText(parsed.error) || readErrorText(parsed),
        'Anthropic 流式响应错误。'
      )
    }
    if (typeof parsed.type !== 'string' || !parsed.type.trim()) {
      return MALFORMED_FRAME
    }
    if (parsed.type === 'message_stop') {
      return DONE_MARKER_FRAME
    }
    if (parsed.type === 'message_delta') {
      if (!isNullableRecord(parsed.delta)) {
        return MALFORMED_FRAME
      }
      if (isRecord(parsed.delta) && !isNullableString(parsed.delta.stop_reason)) {
        return MALFORMED_FRAME
      }
      const completed =
        isRecord(parsed.delta) &&
        typeof parsed.delta.stop_reason === 'string' &&
        parsed.delta.stop_reason.trim().length > 0
      return { outcome: 'continue', validFrame: true, completed, hasContent: false }
    }
    let hasContent = false
    if (parsed.type === 'content_block_delta') {
      const delta = parsed.delta
      if (!isRecord(delta) || typeof delta.type !== 'string' || !delta.type.trim()) {
        return MALFORMED_FRAME
      }
      if (delta.type === 'text_delta') {
        if (typeof delta.text !== 'string') {
          return MALFORMED_FRAME
        }
        if (delta.text) {
          cb.onDelta(delta.text)
          hasContent = delta.text.trim().length > 0
        }
      } else if (delta.type === 'thinking_delta') {
        if (typeof delta.thinking !== 'string') {
          return MALFORMED_FRAME
        }
        if (delta.thinking) {
          cb.onReasoning(delta.thinking)
          hasContent = delta.thinking.trim().length > 0
        }
      }
    }
    return { outcome: 'continue', validFrame: true, completed: false, hasContent }
  }

  if (provider === 'google') {
    if (parsed.error !== undefined && parsed.error !== null) {
      return emitProtocolError(
        cb,
        apiKey,
        readErrorText(parsed.error),
        'Google Gemini 流式响应错误。'
      )
    }
    if (parsed.candidates !== undefined && !Array.isArray(parsed.candidates)) {
      return MALFORMED_FRAME
    }
    const candidates = Array.isArray(parsed.candidates) ? parsed.candidates : []
    if (candidates.length === 0) {
      return EMPTY_FRAME
    }
    const first = candidates[0]
    if (
      !isRecord(first) ||
      !isNullableString(first.finishReason) ||
      !isNullableRecord(first.content)
    ) {
      return MALFORMED_FRAME
    }
    if (
      isRecord(first.content) &&
      first.content.parts !== undefined &&
      !Array.isArray(first.content.parts)
    ) {
      return MALFORMED_FRAME
    }
    const completed = typeof first.finishReason === 'string' && first.finishReason.trim().length > 0
    const parts =
      isRecord(first.content) && Array.isArray(first.content.parts) ? first.content.parts : []
    let hasContent = false
    let malformed = false
    for (const part of parts) {
      if (
        !isRecord(part) ||
        (part.text !== undefined && typeof part.text !== 'string') ||
        (part.thought !== undefined && typeof part.thought !== 'boolean')
      ) {
        malformed = true
        continue
      }
      if (!part.text) {
        continue
      }
      ;(part.thought === true ? cb.onReasoning : cb.onDelta)(part.text)
      hasContent = hasContent || part.text.trim().length > 0
    }
    return {
      outcome: 'continue',
      validFrame: !malformed,
      completed,
      hasContent,
      ...(malformed ? { malformed: true } : {})
    }
  }

  if (parsed.error !== undefined && parsed.error !== null) {
    return emitProtocolError(
      cb,
      apiKey,
      readErrorText(parsed.error),
      'OpenAI 兼容接口流式响应错误。'
    )
  }
  if (parsed.choices !== undefined && !Array.isArray(parsed.choices)) {
    return MALFORMED_FRAME
  }
  const choices = Array.isArray(parsed.choices) ? parsed.choices : []
  if (choices.length === 0) {
    return EMPTY_FRAME
  }
  const first = choices[0]
  if (
    !isRecord(first) ||
    !isNullableString(first.finish_reason) ||
    !isNullableRecord(first.delta)
  ) {
    return MALFORMED_FRAME
  }
  const completed = typeof first.finish_reason === 'string' && first.finish_reason.trim().length > 0
  const delta = isRecord(first.delta) ? first.delta : null
  let hasContent = false
  if (delta) {
    if (
      !isNullableString(delta.content) ||
      !isNullableString(delta.reasoning_content) ||
      !isNullableString(delta.reasoning) ||
      !isNullableString(delta.role)
    ) {
      return MALFORMED_FRAME
    }
    const reasoningChunk =
      typeof delta.reasoning_content === 'string' && delta.reasoning_content
        ? delta.reasoning_content
        : typeof delta.reasoning === 'string' && delta.reasoning
          ? delta.reasoning
          : ''
    if (reasoningChunk) {
      cb.onReasoning(reasoningChunk)
      hasContent = hasContent || reasoningChunk.trim().length > 0
    }
    if (typeof delta.content === 'string' && delta.content) {
      cb.onDelta(delta.content)
      hasContent = hasContent || delta.content.trim().length > 0
    }
  }
  return { outcome: 'continue', validFrame: true, completed, hasContent }
}
