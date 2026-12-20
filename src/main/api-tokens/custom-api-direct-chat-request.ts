import {
  clampApiReasoningEffort,
  normalizeApiReasoningEffort,
  type ApiDirectChatMessage,
  type ApiReasoningEffort,
  type CustomApiTokenProvider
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

const REASONING_BUDGET_TOKENS: Readonly<Record<ApiReasoningEffort, number>> = {
  low: 1024,
  medium: 4096,
  high: 8192,
  xhigh: 16384
}

const GOOGLE_THINKING_LEVEL: Readonly<Record<ApiReasoningEffort, 'LOW' | 'MEDIUM' | 'HIGH'>> = {
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH',
  xhigh: 'HIGH'
}

export function buildChatRequestBody(
  provider: CustomApiTokenProvider,
  model: string,
  messages: readonly ApiDirectChatMessage[],
  systemPrompt?: string,
  reasoningEffort?: string
): Record<string, unknown> {
  const sys = systemPrompt?.trim() ?? ''
  const effort = clampApiReasoningEffort(
    provider,
    model,
    normalizeApiReasoningEffort(reasoningEffort)
  )
  if (provider === 'anthropic') {
    const budgetTokens = effort ? REASONING_BUDGET_TOKENS[effort] : null
    return {
      model,
      stream: true,
      // Why: Anthropic requires max_tokens > thinking.budget_tokens whenever extended thinking is enabled.
      max_tokens: budgetTokens ? Math.max(4096, budgetTokens + 4096) : 4096,
      ...(budgetTokens ? { thinking: { type: 'enabled', budget_tokens: budgetTokens } } : {}),
      ...(sys ? { system: sys } : {}),
      messages: messages.map((m) => ({ role: m.role, content: m.content }))
    }
  }
  if (provider === 'google') {
    const thinkingConfig = effort
      ? /gemini-3/i.test(model)
        ? { includeThoughts: true, thinkingLevel: GOOGLE_THINKING_LEVEL[effort] }
        : { includeThoughts: true, thinkingBudget: REASONING_BUDGET_TOKENS[effort] }
      : null
    return {
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      })),
      ...(thinkingConfig ? { generationConfig: { thinkingConfig } } : {}),
      ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {})
    }
  }
  const openAiMsgs = [
    ...(sys ? [{ role: 'system', content: sys }] : []),
    ...messages.map((m) => ({ role: m.role, content: m.content }))
  ]
  return {
    model,
    stream: true,
    ...(effort ? { reasoning_effort: effort } : {}),
    messages: openAiMsgs
  }
}
