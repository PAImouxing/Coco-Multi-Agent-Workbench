import type { CustomApiTokenProvider } from '../../shared/api-tokens/custom-api-tokens'
import { StreamingSecretRedactor } from './custom-api-protocol-urls'
import {
  parseChatSseFrame,
  type FrameOutcome,
  type StreamCallbacks
} from './custom-api-direct-chat-protocol'

/** 消费上游 SSE 字节流：跨 chunk 密钥脱敏，并按协议严格校验是否收到有效业务内容与正常结束标记。 */
export async function consumeChatSseStream(params: {
  reader: ReadableStreamDefaultReader<Uint8Array>
  provider: CustomApiTokenProvider
  apiKey: string
  isSettled: () => boolean
  emitDelta: (text: string) => void
  emitReasoning: (text: string) => void
  emitError: (error: string) => void
}): Promise<{
  hasValidFrame: boolean
  hasContent: boolean
  protocolCompleted: boolean
  hasMalformedFrame: boolean
}> {
  const { reader, provider, apiKey, isSettled, emitDelta, emitReasoning, emitError } = params
  const decoder = new TextDecoder('utf-8')
  const deltaRedactor = new StreamingSecretRedactor(apiKey)
  const reasoningRedactor = new StreamingSecretRedactor(apiKey)
  let hasContent = false
  const emitSafe = (fn: (text: string) => void, text: string): void => {
    if (!text || isSettled()) {
      return
    }
    hasContent = hasContent || text.trim().length > 0
    fn(text)
  }
  const flushRedactors = (): void => {
    emitSafe(emitReasoning, reasoningRedactor.flush())
    emitSafe(emitDelta, deltaRedactor.flush())
  }
  let pendingLine = ''
  let eventName = ''
  let dataLines: string[] = []
  let hasValidFrame = false
  let protocolCompleted = false
  let hasMalformedFrame = false

  const cb: StreamCallbacks = {
    onDelta: (text) => emitSafe(emitDelta, deltaRedactor.push(text)),
    onReasoning: (text) => emitSafe(emitReasoning, reasoningRedactor.push(text)),
    onError: (error) => {
      flushRedactors()
      emitError(error)
    }
  }

  const flushFrame = (): FrameOutcome => {
    if (dataLines.length === 0) {
      const currentEvent = eventName
      eventName = ''
      if (currentEvent.trim().toLowerCase() === 'error' && !isSettled()) {
        cb.onError('上游 SSE 流返回错误事件。')
        return 'error'
      }
      return 'continue'
    }
    const [payload, currentEvent] = [dataLines.join('\n'), eventName]
    eventName = ''
    dataLines = []
    if (isSettled()) {
      return 'done'
    }
    const res = parseChatSseFrame(provider, currentEvent, payload, apiKey, cb)
    hasValidFrame = hasValidFrame || res.validFrame
    hasContent = hasContent || res.hasContent
    protocolCompleted = protocolCompleted || res.completed
    hasMalformedFrame = hasMalformedFrame || Boolean(res.malformed)
    return res.outcome
  }

  const consumeLine = (rawLine: string): FrameOutcome => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (!line) {
      return flushFrame()
    }
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.startsWith('data: ') ? line.slice(6) : line.slice(5))
    }
    return 'continue'
  }

  while (!isSettled()) {
    const { done, value } = await reader.read()
    if (isSettled()) {
      break
    }
    if (done) {
      for (const part of (pendingLine + decoder.decode()).split('\n')) {
        if (part && consumeLine(part) !== 'continue') {
          break
        }
      }
      flushFrame()
      break
    }
    const lines = (pendingLine + decoder.decode(value, { stream: true })).split('\n')
    pendingLine = lines.pop() ?? ''
    if (lines.some((line) => consumeLine(line) !== 'continue')) {
      break
    }
  }
  flushRedactors()
  return { hasValidFrame, hasContent, protocolCompleted, hasMalformedFrame }
}
