import type {
  ApiDirectChatMessage,
  CustomApiTokenProvider
} from '../../shared/api-tokens/custom-api-tokens'
import { redactAndTruncateApiText } from './custom-api-protocol-urls'

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export function readErrorText(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim()
  }
  if (isRecord(value)) {
    if (typeof value.message === 'string' && value.message.trim()) {
      return value.message.trim()
    }
    if (typeof value.type === 'string' && value.type.trim()) {
      return value.type.trim()
    }
  }
  return ''
}

export function extractJsonStreamError(rawJson: string, apiKey: string): string {
  let parsedJson: unknown = null
  try {
    parsedJson = rawJson ? JSON.parse(rawJson) : null
  } catch {
    parsedJson = null
  }
  if (isRecord(parsedJson) && parsedJson.error !== undefined && parsedJson.error !== null) {
    const errText = readErrorText(parsedJson.error)
    return errText
      ? redactAndTruncateApiText(errText, apiKey, 240)
      : redactAndTruncateApiText(rawJson, apiKey, 240) || '上游返回了错误 JSON 响应。'
  }
  const safePreview = redactAndTruncateApiText(rawJson, apiKey, 180)
  return safePreview
    ? `上游未返回流式 SSE 响应：${safePreview}`
    : '上游返回了空的非流式 JSON 响应。'
}

export function buildChatRequestBody(
  provider: CustomApiTokenProvider,
  model: string,
  messages: readonly ApiDirectChatMessage[],
  systemPrompt?: string
): Record<string, unknown> {
  const sys = systemPrompt?.trim() ?? ''
  if (provider === 'anthropic') {
    return {
      model,
      stream: true,
      max_tokens: 4096,
      ...(sys ? { system: sys } : {}),
      messages: messages.map((m) => ({ role: m.role, content: m.content }))
    }
  }
  if (provider === 'google') {
    return {
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      })),
      ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {})
    }
  }
  const openAiMsgs = [
    ...(sys ? [{ role: 'system', content: sys }] : []),
    ...messages.map((m) => ({ role: m.role, content: m.content }))
  ]
  return { model, stream: true, messages: openAiMsgs }
}
