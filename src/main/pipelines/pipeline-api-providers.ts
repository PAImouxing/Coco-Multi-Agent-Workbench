import {
  resolveEffectiveBaseUrl,
  type ResolvedCustomApiToken
} from '../../shared/api-tokens/custom-api-tokens'
import type { SandboxToolSchema } from './pipeline-sandbox-tools'

export type PipelineFetchImpl = (input: string, init?: RequestInit) => Promise<Response>

export type ToolCallRecord = {
  id: string
  name: string
  args: Record<string, unknown>
}

export type ModelTurnResponse = {
  text: string
  toolCalls: ToolCallRecord[]
}

export type ProviderMessage =
  | { role: 'system' | 'user' | 'assistant'; content: string; toolCalls?: ToolCallRecord[] }
  | { role: 'tool'; toolCallId: string; toolName: string; content: string }

export type ProviderTurnResult =
  | { ok: true; turn: ModelTurnResponse }
  | { ok: false; status: number; body: string }

export type ProviderInvokeParams = {
  fetchImpl: PipelineFetchImpl
  token: ResolvedCustomApiToken
  model: string
  messages: readonly ProviderMessage[]
  tools: readonly SandboxToolSchema[]
  useTools: boolean
  signal: AbortSignal
}

function parseJsonArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      return {}
    }
  }
  return {}
}

async function invokeOpenAiCompatible(params: ProviderInvokeParams): Promise<ProviderTurnResult> {
  const baseUrl = resolveEffectiveBaseUrl(params.token.provider, params.token.baseUrl)
  if (!baseUrl) {
    return { ok: false, status: 400, body: '自定义 OpenAI 兼容端点缺少 Base URL 配置。' }
  }
  const url = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`
  const payloadMessages = params.messages.map((msg) => {
    if (msg.role === 'tool') {
      return { role: 'tool', tool_call_id: msg.toolCallId, content: msg.content }
    }
    if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
      return {
        role: 'assistant',
        content: msg.content || null,
        tool_calls: msg.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.args) }
        }))
      }
    }
    return { role: msg.role, content: msg.content }
  })
  const body: Record<string, unknown> = { model: params.model, messages: payloadMessages }
  if (params.useTools && params.tools.length > 0) {
    body.tools = params.tools.map((tool) => ({
      type: 'function',
      function: { name: tool.name, description: tool.description, parameters: tool.parameters }
    }))
  }
  const res = await params.fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${params.token.apiKey}` },
    body: JSON.stringify(body),
    signal: params.signal
  })
  const rawText = await res.text()
  if (!res.ok) {
    return { ok: false, status: res.status, body: rawText }
  }
  const json = JSON.parse(rawText) as {
    choices?: {
      message?: {
        content?: string | null
        tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[]
      }
    }[]
  }
  const msg = json.choices?.[0]?.message
  const toolCalls: ToolCallRecord[] = (msg?.tool_calls ?? [])
    .filter((tc) => Boolean(tc.function?.name))
    .map((tc, index) => ({
      id: tc.id || `call_${index}`,
      name: tc.function!.name!,
      args: parseJsonArgs(tc.function?.arguments)
    }))
  return {
    ok: true,
    turn: { text: typeof msg?.content === 'string' ? msg.content : '', toolCalls }
  }
}

async function invokeAnthropic(params: ProviderInvokeParams): Promise<ProviderTurnResult> {
  const baseUrl = resolveEffectiveBaseUrl('anthropic', params.token.baseUrl)
  const url = baseUrl.endsWith('/v1/messages') ? baseUrl : `${baseUrl}/v1/messages`
  const systemParts: string[] = []
  const anthropicMsgs: Record<string, unknown>[] = []
  for (const msg of params.messages) {
    if (msg.role === 'system') {
      systemParts.push(msg.content)
      continue
    }
    if (msg.role === 'tool') {
      anthropicMsgs.push({
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: msg.toolCallId, content: msg.content }]
      })
      continue
    }
    if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
      const blocks: Record<string, unknown>[] = []
      if (msg.content) {
        blocks.push({ type: 'text', text: msg.content })
      }
      for (const tc of msg.toolCalls) {
        blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args })
      }
      anthropicMsgs.push({ role: 'assistant', content: blocks })
      continue
    }
    anthropicMsgs.push({ role: msg.role, content: msg.content })
  }
  const body: Record<string, unknown> = {
    model: params.model,
    max_tokens: 4096,
    system: systemParts.join('\n\n'),
    messages: anthropicMsgs
  }
  if (params.useTools && params.tools.length > 0) {
    body.tools = params.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters
    }))
  }
  const res = await params.fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': params.token.apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify(body),
    signal: params.signal
  })
  const rawText = await res.text()
  if (!res.ok) {
    return { ok: false, status: res.status, body: rawText }
  }
  const json = JSON.parse(rawText) as {
    content?: {
      type?: string
      text?: string
      id?: string
      name?: string
      input?: Record<string, unknown>
    }[]
  }
  const textParts: string[] = []
  const toolCalls: ToolCallRecord[] = []
  for (const block of json.content ?? []) {
    if (block.type === 'text' && typeof block.text === 'string') {
      textParts.push(block.text)
    } else if (block.type === 'tool_use' && block.name) {
      toolCalls.push({
        id: block.id || `tool_${toolCalls.length}`,
        name: block.name,
        args: parseJsonArgs(block.input)
      })
    }
  }
  return { ok: true, turn: { text: textParts.join('\n'), toolCalls } }
}

async function invokeGoogleGemini(params: ProviderInvokeParams): Promise<ProviderTurnResult> {
  const baseUrl = resolveEffectiveBaseUrl('google', params.token.baseUrl)
  const modelPath = params.model.startsWith('models/') ? params.model : `models/${params.model}`
  const url = `${baseUrl}/v1beta/${modelPath}:generateContent`
  const systemParts: string[] = []
  const contents: Record<string, unknown>[] = []
  for (const msg of params.messages) {
    if (msg.role === 'system') {
      systemParts.push(msg.content)
      continue
    }
    if (msg.role === 'tool') {
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name: msg.toolName, response: { output: msg.content } } }]
      })
      continue
    }
    if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
      const parts: Record<string, unknown>[] = []
      if (msg.content) {
        parts.push({ text: msg.content })
      }
      for (const tc of msg.toolCalls) {
        parts.push({ functionCall: { name: tc.name, args: tc.args } })
      }
      contents.push({ role: 'model', parts })
      continue
    }
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }]
    })
  }
  const body: Record<string, unknown> = {
    contents,
    ...(systemParts.length > 0
      ? { systemInstruction: { parts: [{ text: systemParts.join('\n\n') }] } }
      : {})
  }
  if (params.useTools && params.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: params.tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters
        }))
      }
    ]
  }
  const res = await params.fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': params.token.apiKey },
    body: JSON.stringify(body),
    signal: params.signal
  })
  const rawText = await res.text()
  if (!res.ok) {
    return { ok: false, status: res.status, body: rawText }
  }
  const json = JSON.parse(rawText) as {
    candidates?: {
      content?: {
        parts?: {
          text?: string
          functionCall?: { name?: string; args?: Record<string, unknown> }
        }[]
      }
    }[]
  }
  const textParts: string[] = []
  const toolCalls: ToolCallRecord[] = []
  for (const part of json.candidates?.[0]?.content?.parts ?? []) {
    if (typeof part.text === 'string') {
      textParts.push(part.text)
    } else if (part.functionCall?.name) {
      toolCalls.push({
        id: `gem_${toolCalls.length}`,
        name: part.functionCall.name,
        args: parseJsonArgs(part.functionCall.args)
      })
    }
  }
  return { ok: true, turn: { text: textParts.join('\n'), toolCalls } }
}

export function invokeCustomApiProvider(params: ProviderInvokeParams): Promise<ProviderTurnResult> {
  if (params.token.provider === 'anthropic') {
    return invokeAnthropic(params)
  }
  if (params.token.provider === 'google') {
    return invokeGoogleGemini(params)
  }
  return invokeOpenAiCompatible(params)
}
