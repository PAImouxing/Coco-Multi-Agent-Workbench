import { describe, expect, it, vi } from 'vitest'
import type {
  CustomApiChatStreamEvent,
  ResolvedCustomApiToken
} from '../../shared/api-tokens/custom-api-tokens'
import type { CustomApiFetchImpl } from './custom-api-models-probe'
import { CustomApiDirectChatService, type CustomApiChatEventSender } from './custom-api-direct-chat'
import { buildChatRequestBody } from './custom-api-direct-chat-request'

const SSE_HEADERS = { 'Content-Type': 'text/event-stream; charset=utf-8' }
const OPENAI_FP = 'v2|openai|https://api.openai.com/v1'
const ANTHROPIC_FP = 'v2|anthropic|https://api.anthropic.com'
const GOOGLE_FP = 'v2|google|https://generativelanguage.googleapis.com'

function makeToken(overrides: Partial<ResolvedCustomApiToken> = {}): ResolvedCustomApiToken {
  return {
    id: 'tok-chat-1',
    name: '测试令牌',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'mock-key-stream-01',
    defaultModel: 'gpt-5',
    models: ['gpt-5'],
    enabled: true,
    updatedAt: 1,
    ...overrides
  }
}

function createMockSender(): {
  sender: CustomApiChatEventSender
  events: CustomApiChatStreamEvent[]
  triggerDestroy: () => void
} {
  const events: CustomApiChatStreamEvent[] = []
  let destroyed = false
  const listeners = new Set<() => void>()
  const sender: CustomApiChatEventSender = {
    id: 1,
    isDestroyed: () => destroyed,
    send: (_channel, payload) => {
      events.push(payload)
    },
    once: (_event, listener) => {
      listeners.add(listener)
    },
    removeListener: (_event, listener) => {
      listeners.delete(listener)
    }
  }
  return {
    sender,
    events,
    triggerDestroy: () => {
      destroyed = true
      const snapshot = Array.from(listeners)
      listeners.clear()
      for (const listener of snapshot) {
        listener()
      }
    }
  }
}

function streamFromChunks(chunks: readonly Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk)
      }
      controller.close()
    }
  })
}

async function waitFor(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition')
    }
    await new Promise((r) => setTimeout(r, 10))
  }
}

describe('CustomApiDirectChatService', () => {
  it('streams OpenAI SSE with UTF-8 multi-byte chunk splits, CRLF, and multiline data', async () => {
    const encoder = new TextEncoder()
    const frame1 = encoder.encode(
      'data: {"choices":[{"delta":{"reasoning_content":"思考"}}]}\r\n\r\n'
    )
    const chinesePayload = encoder.encode(
      'data: {"choices":[{"delta":\r\ndata: {"content":"你好世界"}}]}\r\n\r\n'
    )
    // 故意在 UTF-8 中文多字节中间切开
    const splitAt = chinesePayload.length - 12
    const chunkA = chinesePayload.slice(0, splitAt)
    const chunkB = chinesePayload.slice(splitAt)
    const doneFrame = encoder.encode('data: [DONE]\r\n\r\n')

    const fetchImpl: CustomApiFetchImpl = async () =>
      new Response(streamFromChunks([frame1, chunkA, chunkB, doneFrame]), {
        status: 200,
        headers: SSE_HEADERS
      })

    const service = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken() },
      fetchImpl
    })
    const { sender, events } = createMockSender()

    const started = await service.startStream(
      {
        requestId: 'req-openai-1',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sender
    )
    expect(started).toEqual({ accepted: true, requestId: 'req-openai-1' })

    await waitFor(() => events.some((e) => e.type === 'done'))
    expect(events).toEqual([
      { type: 'reasoning', requestId: 'req-openai-1', text: '思考' },
      { type: 'delta', requestId: 'req-openai-1', text: '你好世界' },
      { type: 'done', requestId: 'req-openai-1' }
    ])
  })

  it('streams Anthropic and Google SSE including thinking/thought deltas', async () => {
    const encoder = new TextEncoder()
    const anthropicBody = streamFromChunks([
      encoder.encode(
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"先想一下"}}\n\n'
      ),
      encoder.encode(
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"结论"}}\n\n'
      ),
      encoder.encode('event: message_stop\ndata: {"type":"message_stop"}\n\n')
    ])

    const anthropicService = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: async () =>
          makeToken({ provider: 'anthropic', baseUrl: 'https://api.anthropic.com' })
      },
      fetchImpl: async () => new Response(anthropicBody, { status: 200, headers: SSE_HEADERS })
    })
    const ant = createMockSender()
    await anthropicService.startStream(
      {
        requestId: 'req-ant-1',
        tokenId: 'tok-chat-1',
        model: 'claude-sonnet-4-5',
        expectedEndpointFingerprint: ANTHROPIC_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      ant.sender
    )
    await waitFor(() => ant.events.some((e) => e.type === 'done'))
    expect(ant.events).toEqual([
      { type: 'reasoning', requestId: 'req-ant-1', text: '先想一下' },
      { type: 'delta', requestId: 'req-ant-1', text: '结论' },
      { type: 'done', requestId: 'req-ant-1' }
    ])

    const googleBody = streamFromChunks([
      encoder.encode(
        'data: {"candidates":[{"content":{"parts":[{"text":"推理中","thought":true},{"text":"答案"}]},"finishReason":"STOP"}]}\n\n'
      )
    ])
    const googleService = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: async () =>
          makeToken({
            provider: 'google',
            baseUrl: 'https://generativelanguage.googleapis.com'
          })
      },
      fetchImpl: async () => new Response(googleBody, { status: 200, headers: SSE_HEADERS })
    })
    const goog = createMockSender()
    await googleService.startStream(
      {
        requestId: 'req-goog-1',
        tokenId: 'tok-chat-1',
        model: 'gemini-2.5-pro',
        expectedEndpointFingerprint: GOOGLE_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      goog.sender
    )
    await waitFor(() => goog.events.some((e) => e.type === 'done'))
    expect(goog.events).toEqual([
      { type: 'reasoning', requestId: 'req-goog-1', text: '推理中' },
      { type: 'delta', requestId: 'req-goog-1', text: '答案' },
      { type: 'done', requestId: 'req-goog-1' }
    ])
  })

  it('emits error (never done) and redacts apiKey when HTTP 200 stream contains error object', async () => {
    const secret = 'mock-key-stream-01'
    const encoder = new TextEncoder()
    const stream = streamFromChunks([
      encoder.encode(`data: {"error":{"message":"quota exceeded for ${secret}"}}\n\n`),
      encoder.encode('data: [DONE]\n\n')
    ])

    const service = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken({ apiKey: secret }) },
      fetchImpl: async () => new Response(stream, { status: 200, headers: SSE_HEADERS })
    })
    const { sender, events } = createMockSender()

    await service.startStream(
      {
        requestId: 'req-err-1',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sender
    )
    await waitFor(() => events.some((e) => e.type === 'error'))
    expect(events.some((e) => e.type === 'done')).toBe(false)
    expect(events[0]).toEqual({
      type: 'error',
      requestId: 'req-err-1',
      error: 'quota exceeded for [REDACTED_API_KEY]'
    })
  })

  it('stops emitting deltas after cancelStream and emits aborted exactly once', async () => {
    const encoder = new TextEncoder()
    const ctrlRef: { current: ReadableStreamDefaultController<Uint8Array> | null } = {
      current: null
    }
    const controlledStream = new ReadableStream<Uint8Array>({
      start(controller) {
        ctrlRef.current = controller
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"第一段"}}]}\n\n'))
      }
    })

    const service = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken() },
      fetchImpl: async () => new Response(controlledStream, { status: 200, headers: SSE_HEADERS })
    })
    const { sender, events } = createMockSender()

    await service.startStream(
      {
        requestId: 'req-cancel-1',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sender
    )
    await waitFor(() => events.some((e) => e.type === 'delta'))

    expect(service.cancelStream('req-cancel-1')).toBe(true)
    // 模拟取消后迟到 chunk
    try {
      ctrlRef.current?.enqueue(
        encoder.encode('data: {"choices":[{"delta":{"content":"迟到"}}]}\n\n')
      )
      ctrlRef.current?.close()
    } catch {
      // stream 可能已被 cancel
    }
    await new Promise((r) => setTimeout(r, 30))

    expect(events).toEqual([
      { type: 'delta', requestId: 'req-cancel-1', text: '第一段' },
      { type: 'aborted', requestId: 'req-cancel-1' }
    ])
  })

  it('aborts upstream fetch when sender window is destroyed and rejects disabled tokens', async () => {
    let aborted = false
    const service = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: async (id) =>
          id === 'disabled-tok' ? makeToken({ id, enabled: false }) : makeToken({ id })
      },
      fetchImpl: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true
            reject(new Error('aborted'))
          })
        })
    })

    const { sender, triggerDestroy } = createMockSender()
    const rejected = await service.startStream(
      {
        requestId: 'req-disabled',
        tokenId: 'disabled-tok',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sender
    )
    expect(rejected.accepted).toBe(false)
    expect(rejected.error).toMatch(/已禁用/)

    const accepted = await service.startStream(
      {
        requestId: 'req-destroy',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sender
    )
    expect(accepted.accepted).toBe(true)
    triggerDestroy()
    await waitFor(() => aborted)
    expect(aborted).toBe(true)
  })

  it('rejects concurrent startStream with the same requestId while resolveById is pending', async () => {
    const resolveBox: { resolve: ((val: ResolvedCustomApiToken | null) => void) | null } = {
      resolve: null
    }
    const service = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: () =>
          new Promise<ResolvedCustomApiToken | null>((resolve) => {
            resolveBox.resolve = resolve
          })
      },
      fetchImpl: async () =>
        new Response(streamFromChunks([]), { status: 200, headers: SSE_HEADERS })
    })
    const { sender } = createMockSender()
    const payload = {
      requestId: 'req-race-1',
      tokenId: 'tok-chat-1',
      model: 'gpt-5',
      expectedEndpointFingerprint: OPENAI_FP,
      messages: [{ role: 'user' as const, content: 'hi' }]
    }
    const p1 = service.startStream(payload, sender)
    const p2 = service.startStream(payload, sender)
    expect(await p2).toEqual({
      accepted: false,
      requestId: 'req-race-1',
      error: '相同请求 ID 正在流式生成中。'
    })
    resolveBox.resolve?.(makeToken())
    expect(await p1).toEqual({ accepted: true, requestId: 'req-race-1' })
  })

  it('emits redacted error (never done) when relay returns HTTP 200 application/json error body', async () => {
    const secret = 'mock-key-json-200'
    const service = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken({ apiKey: secret }) },
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: `insufficient balance for ${secret}` } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        })
    })
    const { sender, events } = createMockSender()
    await service.startStream(
      {
        requestId: 'req-json-err-200',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sender
    )
    await waitFor(() => events.some((e) => e.type === 'error'))
    expect(events.some((e) => e.type === 'done')).toBe(false)
    expect(events[0]).toEqual({
      type: 'error',
      requestId: 'req-json-err-200',
      status: 200,
      error: 'insufficient balance for [REDACTED_API_KEY]'
    })
  })

  it('redacts apiKey split across SSE delta chunks before emitting to renderer', async () => {
    const secret = 'mock-split-secret-token-77'
    const partA = secret.slice(0, 10)
    const partB = secret.slice(10)
    const encoder = new TextEncoder()
    const stream = streamFromChunks([
      encoder.encode(
        `data: {"choices":[{"delta":{"content":"前缀 ${partA}"}}]}\n\ndata: {"choices":[{"delta":{"content":"${partB} 后缀"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`
      )
    ])
    const service = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken({ apiKey: secret }) },
      fetchImpl: async () =>
        new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
    })
    const { sender, events } = createMockSender()
    await service.startStream(
      {
        requestId: 'req-split-secret',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'echo' }]
      },
      sender
    )
    await waitFor(() => events.some((e) => e.type === 'done'))
    const joined = events
      .filter((e): e is Extract<CustomApiChatStreamEvent, { type: 'delta' }> => e.type === 'delta')
      .map((e) => e.text)
      .join('')
    expect(joined).toBe('前缀 [REDACTED_API_KEY] 后缀')
    expect(joined).not.toContain(secret)
  })

  it('aborts cleanly during pending resolveById on cancelStream or window destroy without calling fetch', async () => {
    const fetchSpy = vi.fn<CustomApiFetchImpl>()
    const cancelBox: { resolve: ((v: ResolvedCustomApiToken | null) => void) | null } = {
      resolve: null
    }
    const service = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: () =>
          new Promise<ResolvedCustomApiToken | null>((resolve) => {
            cancelBox.resolve = resolve
          })
      },
      fetchImpl: fetchSpy
    })
    const c1 = createMockSender()
    const p1 = service.startStream(
      {
        requestId: 'req-pending-cancel',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      c1.sender
    )
    expect(service.cancelStream('req-pending-cancel')).toBe(true)
    cancelBox.resolve?.(makeToken())
    expect((await p1).accepted).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()

    const c2 = createMockSender()
    const p2 = service.startStream(
      {
        requestId: 'req-pending-destroy',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      c2.sender
    )
    c2.triggerDestroy()
    cancelBox.resolve?.(makeToken())
    expect((await p2).accepted).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('emits error (never done) on HTTP 200 text/html page or truncated SSE stream without terminal marker', async () => {
    const encoder = new TextEncoder()
    const htmlService = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken() },
      fetchImpl: async () =>
        new Response('<html><body>Please sign in</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        })
    })
    const h = createMockSender()
    await htmlService.startStream(
      {
        requestId: 'req-html-200',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      h.sender
    )
    await waitFor(() => h.events.some((e) => e.type === 'error'))
    expect(h.events.some((e) => e.type === 'done')).toBe(false)

    const partialStream = streamFromChunks([
      encoder.encode('data: {"choices":[{"delta":{"content":"半截内容"}}]}\n\n')
    ])
    const partialService = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken() },
      fetchImpl: async () =>
        new Response(partialStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' }
        })
    })
    const p = createMockSender()
    await partialService.startStream(
      {
        requestId: 'req-truncated-eof',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      p.sender
    )
    await waitFor(() => p.events.some((e) => e.type === 'error'))
    expect(p.events.some((e) => e.type === 'done')).toBe(false)
    expect(p.events[0]).toEqual({ type: 'delta', requestId: 'req-truncated-eof', text: '半截内容' })
  })

  it('rejects startStream in main process when token endpoint changed after renderer check (zero fetch)', async () => {
    const fetchSpy = vi.fn<CustomApiFetchImpl>()
    const service = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: async () => makeToken({ baseUrl: 'https://changed-service.example.test/v1' })
      },
      fetchImpl: fetchSpy
    })
    const { sender } = createMockSender()

    const mismatched = await service.startStream(
      {
        requestId: 'req-fp-mismatch',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: '秘密历史' }]
      },
      sender
    )
    expect(mismatched.accepted).toBe(false)
    expect(mismatched.error).toMatch(/接口协议或服务地址已变更/)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('redacts 4-char short keys across delta and reasoning chunks, rejects missing Content-Type and terminal-only SSE streams', async () => {
    const encoder = new TextEncoder()
    const shortSecret = 'k123'
    const splitStream = streamFromChunks([
      encoder.encode('data: {"choices":[{"delta":{"reasoning_content":"思k1"}}]}\n\n'),
      encoder.encode('data: {"choices":[{"delta":{"reasoning_content":"23考"}}]}\n\n'),
      encoder.encode('data: {"choices":[{"delta":{"content":"答k1"}}]}\n\n'),
      encoder.encode('data: {"choices":[{"delta":{"content":"23复"},"finish_reason":"stop"}]}\n\n'),
      encoder.encode('data: [DONE]\n\n')
    ])
    const shortSvc = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken({ apiKey: shortSecret }) },
      fetchImpl: async () => new Response(splitStream, { status: 200, headers: SSE_HEADERS })
    })
    const s1 = createMockSender()
    await shortSvc.startStream(
      {
        requestId: 'req-short-key',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      s1.sender
    )
    await waitFor(() => s1.events.some((e) => e.type === 'done'))
    const reasoningText = s1.events
      .filter(
        (e): e is Extract<CustomApiChatStreamEvent, { type: 'reasoning' }> => e.type === 'reasoning'
      )
      .map((e) => e.text)
      .join('')
    const deltaText = s1.events
      .filter((e): e is Extract<CustomApiChatStreamEvent, { type: 'delta' }> => e.type === 'delta')
      .map((e) => e.text)
      .join('')
    expect(reasoningText).toBe('思[REDACTED_API_KEY]考')
    expect(deltaText).toBe('答[REDACTED_API_KEY]复')

    // 仅有完成标记 [DONE] 绝不能判成功
    const doneOnlySvc = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken() },
      fetchImpl: async () =>
        new Response(streamFromChunks([encoder.encode('data: [DONE]\n\n')]), {
          status: 200,
          headers: SSE_HEADERS
        })
    })
    const s2 = createMockSender()
    await doneOnlySvc.startStream(
      {
        requestId: 'req-done-only',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      s2.sender
    )
    await waitFor(() => s2.events.some((e) => e.type === 'error'))
    expect(s2.events.some((e) => e.type === 'done')).toBe(false)

    // 缺失 Content-Type 头必须拒绝
    const noCtSvc = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken() },
      fetchImpl: async () =>
        new Response(
          streamFromChunks([
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"hi"},"finish_reason":"stop"}]}\n\n'
            )
          ]),
          { status: 200 }
        )
    })
    const s3 = createMockSender()
    await noCtSvc.startStream(
      {
        requestId: 'req-no-ct',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      s3.sender
    )
    await waitFor(() => s3.events.some((e) => e.type === 'error'))
    expect(s3.events.some((e) => e.type === 'done')).toBe(false)
  })

  it('rejects same-origin different service path fingerprint, redacts key across truncation boundary, and rejects spoofing MIME or malformed SSE frames', async () => {
    const encoder = new TextEncoder()
    const fetchSpy = vi.fn<CustomApiFetchImpl>()

    // 同域不同服务路径（/tenant-a/v1 vs /tenant-b/v1）必须拦截
    const pathSvc = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: async () =>
          makeToken({
            provider: 'openai-compatible',
            baseUrl: 'https://gateway.example.test/tenant-b/v1'
          })
      },
      fetchImpl: fetchSpy
    })
    const pathRes = await pathSvc.startStream(
      {
        requestId: 'req-same-origin-diff-path',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint:
          'v2|openai-compatible|https://gateway.example.test/tenant-a/v1',
        messages: [{ role: 'user', content: 'hi' }]
      },
      createMockSender().sender
    )
    expect(pathRes.accepted).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()

    // 截断边界落在密钥内部：必须先完整脱敏再截断，绝不泄露密钥前缀
    const boundarySecret = 'FAKEKEY1234'
    const boundaryBody = `${'x'.repeat(235)}${boundarySecret}tail`
    const errSvc = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken({ apiKey: boundarySecret }) },
      fetchImpl: async () => new Response(boundaryBody, { status: 500 })
    })
    const sErr = createMockSender()
    await errSvc.startStream(
      {
        requestId: 'req-boundary-err',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sErr.sender
    )
    await waitFor(() => sErr.events.some((e) => e.type === 'error'))
    const errEv = sErr.events[0]
    expect(errEv?.type).toBe('error')
    if (errEv?.type === 'error') {
      expect(errEv.error).not.toContain('FAKEKEY')
    }

    // MIME 伪装：text/plain 带 text/event-stream 参数必须拒绝
    const spoofSvc = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken() },
      fetchImpl: async () =>
        new Response(
          streamFromChunks([
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"hi"},"finish_reason":"stop"}]}\n\n'
            ),
            encoder.encode('data: [DONE]\n\n')
          ]),
          { status: 200, headers: { 'Content-Type': 'text/plain; note=text/event-stream' } }
        )
    })
    const sSpoof = createMockSender()
    await spoofSvc.startStream(
      {
        requestId: 'req-mime-spoof',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sSpoof.sender
    )
    await waitFor(() => sSpoof.events.some((e) => e.type === 'error'))
    expect(sSpoof.events.some((e) => e.type === 'done')).toBe(false)

    // 中间出现损坏业务数据帧：保留已收正文，终态必须发 error 绝不发 done
    const brokenFrameSvc = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken() },
      fetchImpl: async () =>
        new Response(
          streamFromChunks([
            encoder.encode(': keep-alive\n\n'),
            encoder.encode('data: {"choices":[{"delta":{"content":"正常前段"}}]}\n\n'),
            encoder.encode('data: {"choices":[{"delta":{"content":"损坏截断\n\n'),
            encoder.encode('data: [DONE]\n\n')
          ]),
          { status: 200, headers: SSE_HEADERS }
        )
    })
    const sBroken = createMockSender()
    await brokenFrameSvc.startStream(
      {
        requestId: 'req-broken-frame',
        tokenId: 'tok-chat-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: OPENAI_FP,
        messages: [{ role: 'user', content: 'hi' }]
      },
      sBroken.sender
    )
    await waitFor(() => sBroken.events.some((e) => e.type === 'error'))
    expect(sBroken.events.some((e) => e.type === 'done')).toBe(false)
    expect(sBroken.events[0]).toEqual({
      type: 'delta',
      requestId: 'req-broken-frame',
      text: '正常前段'
    })
  })

  it('forwards reasoningEffort for Google 2.5/3, Anthropic max_tokens, OpenAI/compatible, and parses delta.reasoning', async () => {
    const msgs = [{ role: 'user' as const, content: '推导一下' }]

    const gemini3Body = buildChatRequestBody('google', 'gemini-3-pro', msgs, undefined, 'high')
    expect(gemini3Body.generationConfig).toEqual({
      thinkingConfig: { includeThoughts: true, thinkingLevel: 'HIGH' }
    })

    const gemini25Body = buildChatRequestBody('google', 'gemini-2.5-pro', msgs, undefined, 'medium')
    expect(gemini25Body.generationConfig).toEqual({
      thinkingConfig: { includeThoughts: true, thinkingBudget: 4096 }
    })

    const anthropicBody = buildChatRequestBody(
      'anthropic',
      'claude-sonnet-4-5',
      msgs,
      undefined,
      'xhigh'
    )
    expect(anthropicBody.thinking).toEqual({ type: 'enabled', budget_tokens: 16384 })
    expect(anthropicBody.max_tokens).toBe(20480)

    const gpt5Body = buildChatRequestBody('openai', 'gpt-5', msgs, undefined, 'xhigh')
    expect(gpt5Body.reasoning_effort).toBe('high')

    const gpt5MiniBody = buildChatRequestBody('openai', 'gpt-5-mini', msgs, undefined, 'xhigh')
    expect(gpt5MiniBody.reasoning_effort).toBe('high')

    const gpt5NanoBody = buildChatRequestBody('openai', 'gpt-5-nano', msgs, undefined, 'xhigh')
    expect(gpt5NanoBody.reasoning_effort).toBe('high')

    const gpt51Body = buildChatRequestBody('openai', 'gpt-5.1', msgs, undefined, 'xhigh')
    expect(gpt51Body.reasoning_effort).toBe('high')

    const gpt52Body = buildChatRequestBody('openai', 'gpt-5.2', msgs, undefined, 'xhigh')
    expect(gpt52Body.reasoning_effort).toBe('xhigh')

    const gpt54Body = buildChatRequestBody('openai', 'gpt-5.4', msgs, undefined, 'xhigh')
    expect(gpt54Body.reasoning_effort).toBe('xhigh')

    const gpt51CodexMaxBody = buildChatRequestBody(
      'openai',
      'gpt-5.1-codex-max',
      msgs,
      undefined,
      'xhigh'
    )
    expect(gpt51CodexMaxBody.reasoning_effort).toBe('xhigh')

    const o3Body = buildChatRequestBody('openai', 'o3-mini', msgs, undefined, 'xhigh')
    expect(o3Body.reasoning_effort).toBe('high')

    const invalidBody = buildChatRequestBody('openai', 'gpt-5', msgs, undefined, 'ultra-unknown')
    expect(invalidBody.reasoning_effort).toBeUndefined()

    // 验证 startStream 实际把 reasoningEffort 写入上游请求体，且 OpenAI 兼容流同时支持 delta.reasoning
    const encoder = new TextEncoder()
    let capturedBody: unknown = null
    const stream = streamFromChunks([
      encoder.encode('data: {"choices":[{"delta":{"reasoning":"兼容字段思考"}}]}\n\n'),
      encoder.encode(
        'data: {"choices":[{"delta":{"content":"最终回答"},"finish_reason":"stop"}]}\n\n'
      ),
      encoder.encode('data: [DONE]\n\n')
    ])
    const service = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: async () =>
          makeToken({
            provider: 'openai-compatible',
            baseUrl: 'https://relay.example.test/v1',
            models: ['deepseek-r1'],
            defaultModel: 'deepseek-r1'
          })
      },
      fetchImpl: async (_url, init) => {
        capturedBody = JSON.parse(String(init?.body ?? '{}'))
        return new Response(stream, { status: 200, headers: SSE_HEADERS })
      }
    })
    const { sender, events } = createMockSender()
    await service.startStream(
      {
        requestId: 'req-compat-reasoning',
        tokenId: 'tok-chat-1',
        model: 'deepseek-r1',
        expectedEndpointFingerprint: 'v2|openai-compatible|https://relay.example.test/v1',
        messages: msgs,
        reasoningEffort: 'high'
      },
      sender
    )
    await waitFor(() => events.some((e) => e.type === 'done'))
    expect(capturedBody).toMatchObject({
      model: 'deepseek-r1',
      stream: true,
      reasoning_effort: 'high'
    })
    expect(events).toEqual([
      { type: 'reasoning', requestId: 'req-compat-reasoning', text: '兼容字段思考' },
      { type: 'delta', requestId: 'req-compat-reasoning', text: '最终回答' },
      { type: 'done', requestId: 'req-compat-reasoning' }
    ])
  })
})
