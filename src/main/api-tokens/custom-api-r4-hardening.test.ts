import { EventEmitter } from 'node:events'
import { IncomingMessage } from 'node:http'
import https from 'node:https'
import { Socket } from 'node:net'
import { Duplex, PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  CustomApiChatStreamEvent,
  ResolvedCustomApiToken
} from '../../shared/api-tokens/custom-api-tokens'
import { CustomApiDirectChatService, type CustomApiChatEventSender } from './custom-api-direct-chat'
import {
  createGuardedCustomApiFetch,
  resolveElectronSessionProxy
} from './custom-api-guarded-fetch'
import type { CustomApiFetchImpl } from './custom-api-models-probe'
import { fetchPinnedDirectTarget } from './custom-api-pinned-http'
import { fetchPinnedHttpProxyTarget } from './custom-api-pinned-proxy'

const SSE_HEADERS = { 'Content-Type': 'text/event-stream; charset=utf-8' }

function makeToken(overrides: Partial<ResolvedCustomApiToken> = {}): ResolvedCustomApiToken {
  return {
    id: 'tok-r4-1',
    name: 'R4 测谎令牌',
    provider: 'openai',
    baseUrl: 'https://example.invalid',
    apiKey: 'k123',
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
} {
  const events: CustomApiChatStreamEvent[] = []
  return {
    events,
    sender: {
      id: 1,
      isDestroyed: () => false,
      send: (_channel, payload) => {
        events.push(payload)
      }
    }
  }
}

function streamFromStrings(parts: readonly string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) {
        controller.enqueue(encoder.encode(part))
      }
      controller.close()
    }
  })
}

async function waitFor(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for stream event')
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Custom API R4 纵深安全回归测试', () => {
  it('#4: 含大写字母的密钥出现在响应头 MIME 与正文时，错误事件不回显外部 MIME 且不泄露任何大小写变体', async () => {
    const secret = 'K1234567890'
    const service = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken({ apiKey: secret }) },
      fetchImpl: async () =>
        new Response(`upstream body leaked ${secret}`, {
          status: 200,
          headers: { 'Content-Type': `application/${secret}` }
        })
    })
    const { sender, events } = createMockSender()
    await service.startStream(
      {
        requestId: 'req-r4-hdr-leak',
        tokenId: 'tok-r4-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: 'v2|openai|https://example.invalid',
        messages: [{ role: 'user', content: 'hi' }]
      },
      sender
    )
    await waitFor(() => events.some((e) => e.type === 'error'))
    const err = events[0]
    expect(err?.type).toBe('error')
    if (err?.type === 'error') {
      expect(err.error).not.toContain(secret)
      expect(err.error.toLowerCase()).not.toContain(secret.toLowerCase())
      expect(err.error).toContain('[REDACTED_API_KEY]')
    }
  })

  it('#5: 代理通道必须锁定目标 IP（CONNECT <ip>:<port> + TLS SNI），无法锁定目标或解析失败一律零底层调用', async () => {
    const baseFetch = vi.fn<CustomApiFetchImpl>(async () => new Response('ok', { status: 200 }))
    const directTransport = vi.fn(async () => new Response('ok', { status: 200 }))
    const proxyTransport = vi.fn(async () => new Response('ok', { status: 200 }))
    const validDns = async () => [{ address: '93.184.216.34', family: 4 }]

    // 代理解析抛异常 / 空串 / session 未就绪 / 不可锁定 IP 的 SOCKS5 与 HTTPS 代理 / 未提供锁定代理传输器均拒绝
    const failingRoutes: {
      label: string
      resolveProxy: () => Promise<string>
      dns?: typeof validDns
      pattern: RegExp
    }[] = [
      {
        label: 'throw',
        resolveProxy: async () => {
          throw new Error('pac failed')
        },
        pattern: /代理路由解析失败/
      },
      { label: 'empty', resolveProxy: async () => '   ', pattern: /代理路由返回空结果/ },
      {
        label: 'socks5',
        resolveProxy: async () => 'SOCKS5 127.0.0.1:1080',
        pattern: /无法锁定远端目标 IP/
      },
      {
        label: 'https-proxy',
        resolveProxy: async () => 'HTTPS proxy.example.invalid:443',
        pattern: /无法锁定远端目标 IP/
      },
      {
        label: 'proxy-empty-dns',
        resolveProxy: async () => 'PROXY 127.0.0.1:7890',
        dns: async () => [],
        pattern: /未解析到有效网络地址/
      },
      {
        label: 'proxy-dns-err',
        resolveProxy: async () => 'PROXY 127.0.0.1:7890',
        dns: async () => {
          throw new Error('ENOTFOUND')
        },
        pattern: /域名解析失败/
      }
    ]
    for (const item of failingRoutes) {
      const guarded = createGuardedCustomApiFetch({
        baseFetch,
        directTransport,
        proxyTransport,
        dnsLookup: item.dns ?? validDns,
        enforceDnsCheck: true,
        resolveProxy: item.resolveProxy
      })
      await expect(guarded('https://api.example.invalid/v1/models')).rejects.toThrow(item.pattern)
    }

    const missingSessProxy = createGuardedCustomApiFetch({
      baseFetch,
      directTransport,
      proxyTransport,
      dnsLookup: validDns,
      enforceDnsCheck: true,
      resolveProxy: resolveElectronSessionProxy(() => null)
    })
    await expect(missingSessProxy('https://api.example.invalid/v1/models')).rejects.toThrow(
      /代理路由解析失败/
    )

    // 明确 PROXY 但未提供支持目标 IP 锁定的代理传输器时，绝不回落至普通 baseFetch
    const noPinnedProxy = createGuardedCustomApiFetch({
      baseFetch,
      directTransport,
      dnsLookup: validDns,
      enforceDnsCheck: true,
      resolveProxy: async () => 'PROXY 127.0.0.1:7890'
    })
    await expect(noPinnedProxy('https://api.example.invalid/v1/models')).rejects.toThrow(
      /不支持代理目标 IP 锁定/
    )

    // 校验非法代理尾部与 PAC 路由优先级：#bad 必须拒绝，DIRECT; PROXY 保留首条直连优先级
    const badFragmentProxy = createGuardedCustomApiFetch({
      baseFetch,
      directTransport,
      proxyTransport,
      dnsLookup: validDns,
      enforceDnsCheck: true,
      resolveProxy: async () => 'PROXY proxy.invalid:8080#bad'
    })
    await expect(badFragmentProxy('https://api.example.invalid/v1/models')).rejects.toThrow(
      /代理端点格式无效/
    )

    expect(baseFetch).not.toHaveBeenCalled()
    expect(directTransport).not.toHaveBeenCalled()
    expect(proxyTransport).not.toHaveBeenCalled()

    // DIRECT; PROXY 保留原始优先级走直连，绝不越过 DIRECT 选代理
    const directFirst = createGuardedCustomApiFetch({
      baseFetch,
      directTransport,
      proxyTransport,
      dnsLookup: validDns,
      enforceDnsCheck: true,
      resolveProxy: async () => 'DIRECT; PROXY 127.0.0.1:7890'
    })
    await directFirst('https://api.example.invalid/v1/models')
    expect(directTransport).toHaveBeenCalledTimes(1)
    expect(proxyTransport).toHaveBeenCalledTimes(0)

    // 明确 DIRECT + 合法 DNS -> 走锁定 IP 直连；明确 PROXY + 合法 DNS -> 精确传递 proxy 与 pinned IP
    const okDirect = createGuardedCustomApiFetch({
      baseFetch,
      directTransport,
      proxyTransport,
      dnsLookup: validDns,
      enforceDnsCheck: true,
      resolveProxy: async () => 'DIRECT'
    })
    await okDirect('https://api.example.invalid/v1/models')
    expect(directTransport).toHaveBeenCalledTimes(2)
    expect(proxyTransport).toHaveBeenCalledTimes(0)
    expect(baseFetch).toHaveBeenCalledTimes(0)

    const okProxy = createGuardedCustomApiFetch({
      baseFetch,
      directTransport,
      proxyTransport,
      dnsLookup: validDns,
      enforceDnsCheck: true,
      resolveProxy: async () => 'PROXY 127.0.0.1:7890'
    })
    await okProxy('https://api.example.invalid/v1/models')
    expect(proxyTransport).toHaveBeenCalledWith(
      'https://api.example.invalid/v1/models',
      expect.objectContaining({ redirect: 'error' }),
      { scheme: 'PROXY', host: '127.0.0.1', port: 7890 },
      { address: '93.184.216.34', family: 4 }
    )
    expect(baseFetch).toHaveBeenCalledTimes(0)

    // 保留 Node 原生 https.request 实证：CONNECT 目标为锁定 IP、TLS SNI 保留原始域名、
    // 内层 HTTPS 原样复用该 TLS socket（0 次新建 Agent 连接），响应头后 abort 立即销毁隧道
    class InMemoryHttpServerSocket extends Duplex {
      readonly writtenChunks: string[] = []
      private responded = false
      private readonly responseBytes: string
      private readonly finishAfterWrite: boolean

      constructor(responseBytes: string, finishAfterWrite = true) {
        super()
        this.responseBytes = responseBytes
        this.finishAfterWrite = finishAfterWrite
      }

      _read(): void {
        // 响应由 _write 收到完整请求头后主动 push
      }

      _write(chunk: Buffer | string, _enc: BufferEncoding, cb: (err?: Error | null) => void): void {
        this.writtenChunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'))
        if (!this.responded && this.writtenChunks.join('').includes('\r\n\r\n')) {
          this.responded = true
          queueMicrotask(() => {
            this.push(this.responseBytes)
            if (this.finishAfterWrite) {
              this.push(null)
            }
          })
        }
        cb()
      }
    }

    const agentCreateSpy = vi.spyOn(https.Agent.prototype, 'createConnection')
    let capturedConnectOpts: { method?: string; path?: string; host?: string; port?: unknown } = {}
    let capturedServername: string | undefined
    const makeConnectMock =
      (statusCode: number) =>
      (opts: { method?: string; path?: string | null; host?: string | null; port?: unknown }) => {
        capturedConnectOpts = {
          method: opts.method,
          path: opts.path ?? undefined,
          host: String(opts.host ?? ''),
          port: opts.port
        }
        const emitter = new EventEmitter()
        const handle = Object.assign(emitter, {
          end: () => {
            queueMicrotask(() => {
              const connectRes = new IncomingMessage(new Socket())
              connectRes.statusCode = statusCode
              emitter.emit('connect', connectRes, new PassThrough(), Buffer.alloc(0))
            })
            return handle
          },
          destroy: () => handle
        })
        return handle
      }

    const okSocket = new InMemoryHttpServerSocket(
      'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 11\r\n\r\n{"data":[]}'
    )
    const res = await fetchPinnedHttpProxyTarget(
      'https://api.example.invalid/v1/models',
      { method: 'GET' },
      { scheme: 'PROXY', host: '127.0.0.1', port: 7890 },
      { address: '93.184.216.34', family: 4 },
      {
        connectRequest: makeConnectMock(200),
        upgradeTls: (opts) => {
          capturedServername = opts.servername
          return okSocket
        }
      }
    )
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('{"data":[]}')
    expect(capturedConnectOpts).toEqual({
      method: 'CONNECT',
      path: '93.184.216.34:443',
      host: '127.0.0.1',
      port: 7890
    })
    expect(capturedServername).toBe('api.example.invalid')
    expect(okSocket.writtenChunks.join('')).toContain('GET /v1/models HTTP/1.1')
    expect(okSocket.writtenChunks.join('')).toContain('Host: api.example.invalid')
    expect(agentCreateSpy).not.toHaveBeenCalled()

    // 隧道 CONNECT 返回 502 失败：立即 reject，不另建 Agent 连接
    await expect(
      fetchPinnedHttpProxyTarget(
        'https://api.example.invalid/v1/models',
        { method: 'GET' },
        { scheme: 'PROXY', host: '127.0.0.1', port: 7890 },
        { address: '93.184.216.34', family: 4 },
        { connectRequest: makeConnectMock(502) }
      )
    ).rejects.toThrow(/CONNECT 隧道建立失败/)
    expect(agentCreateSpy).not.toHaveBeenCalled()

    // 响应头已返回但正文未结束时触发 AbortSignal，立即销毁 TLS socket 并中止读体
    const streamController = new AbortController()
    const streamingSocket = new InMemoryHttpServerSocket(
      'HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\n\r\n',
      false
    )
    const streamingRes = await fetchPinnedHttpProxyTarget(
      'https://api.example.invalid/v1/chat/completions',
      { method: 'POST', signal: streamController.signal },
      { scheme: 'PROXY', host: '127.0.0.1', port: 7890 },
      { address: '93.184.216.34', family: 4 },
      {
        connectRequest: makeConnectMock(200),
        upgradeTls: () => streamingSocket
      }
    )
    expect(streamingRes.status).toBe(200)
    const pendingBody = streamingRes.text()
    streamController.abort(new Error('user-aborted-after-headers'))
    await expect(pendingBody).rejects.toThrow()
    expect(streamingSocket.destroyed).toBe(true)
    expect(agentCreateSpy).not.toHaveBeenCalled()
  })

  it('#6: 旧格式指纹面对同域根地址时拒绝发送且 fetch 次数为 0', async () => {
    const fetchSpy = vi.fn<CustomApiFetchImpl>()
    const service = new CustomApiDirectChatService({
      tokenStore: { resolveById: async () => makeToken({ baseUrl: 'https://example.invalid' }) },
      fetchImpl: fetchSpy
    })
    const { sender } = createMockSender()

    const legacyBlocked = await service.startStream(
      {
        requestId: 'req-r4-legacy-fp',
        tokenId: 'tok-r4-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: 'openai|https://example.invalid',
        messages: [{ role: 'user', content: '敏感历史' }]
      },
      sender
    )
    expect(legacyBlocked.accepted).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('#11: SSE 合法 JSON 包含损坏业务字段类型时保留已收正文且终态必为 error', async () => {
    const cases: {
      name: string
      provider: ResolvedCustomApiToken['provider']
      baseUrl: string
      fp: string
      chunks: string[]
      expectedPrefix: string
    }[] = [
      {
        name: 'openai',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        fp: 'v2|openai|https://api.openai.com/v1',
        chunks: [
          'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"有效前段"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":42}}]}\n\n',
          'data: [DONE]\n\n'
        ],
        expectedPrefix: '有效前段'
      },
      {
        name: 'anthropic',
        provider: 'anthropic',
        baseUrl: 'https://api.anthropic.com',
        fp: 'v2|anthropic|https://api.anthropic.com',
        chunks: [
          'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"安前段"}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":99}}\n\n',
          'event: message_stop\ndata: {"type":"message_stop"}\n\n'
        ],
        expectedPrefix: '安前段'
      },
      {
        name: 'google',
        provider: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com',
        fp: 'v2|google|https://generativelanguage.googleapis.com',
        chunks: [
          'data: {"candidates":[{"content":{"parts":[{"text":"谷前段"}]}}]}\n\n',
          'data: {"candidates":[{"content":{"parts":[{"text":123}]},"finishReason":"STOP"}]}\n\n'
        ],
        expectedPrefix: '谷前段'
      }
    ]

    for (const item of cases) {
      const svc = new CustomApiDirectChatService({
        tokenStore: {
          resolveById: async () => makeToken({ provider: item.provider, baseUrl: item.baseUrl })
        },
        fetchImpl: async () =>
          new Response(streamFromStrings(item.chunks), { status: 200, headers: SSE_HEADERS })
      })
      const { sender, events } = createMockSender()
      await svc.startStream(
        {
          requestId: `req-r4-malformed-${item.name}`,
          tokenId: 'tok-r4-1',
          model: 'test-model',
          expectedEndpointFingerprint: item.fp,
          messages: [{ role: 'user', content: 'hi' }]
        },
        sender
      )
      await waitFor(() => events.some((e) => e.type === 'error'))
      expect(events.some((e) => e.type === 'done')).toBe(false)
      expect(events.some((e) => e.type === 'delta' && e.text === item.expectedPrefix)).toBe(true)
    }

    // 显式 event: error（OpenAI 兼容协议）必须保留已收正文、脱敏错误并拒绝后续 [DONE]
    const secret = 'K1234567890'
    const explicitErrSvc = new CustomApiDirectChatService({
      tokenStore: {
        resolveById: async () =>
          makeToken({ provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: secret })
      },
      fetchImpl: async () =>
        new Response(
          streamFromStrings([
            'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n',
            `event: error\ndata: {"message":"failed ${secret}"}\n\n`,
            'data: [DONE]\n\n'
          ]),
          { status: 200, headers: SSE_HEADERS }
        )
    })
    const explicitSender = createMockSender()
    await explicitErrSvc.startStream(
      {
        requestId: 'req-r5-explicit-sse-error',
        tokenId: 'tok-r4-1',
        model: 'gpt-5',
        expectedEndpointFingerprint: 'v2|openai|https://api.openai.com/v1',
        messages: [{ role: 'user', content: 'hi' }]
      },
      explicitSender.sender
    )
    await waitFor(() => explicitSender.events.some((e) => e.type === 'error'))
    expect(explicitSender.events.some((e) => e.type === 'done')).toBe(false)
    expect(explicitSender.events[0]).toEqual({
      type: 'delta',
      requestId: 'req-r5-explicit-sse-error',
      text: 'hi'
    })
    const errEv = explicitSender.events.find((e) => e.type === 'error')
    expect(errEv?.type).toBe('error')
    if (errEv?.type === 'error') {
      expect(errEv.error).not.toContain(secret)
      expect(errEv.error).toContain('[REDACTED_API_KEY]')
    }
  })

  it('#14: fetchPinnedDirectTarget 异步响应遇到非法状态码 600 时拒绝 Promise 绝不外逸回调异常', async () => {
    let destroyed = false
    const fakeRequest: Parameters<typeof fetchPinnedDirectTarget>[3] = (_opts, onRes) => {
      const req = {
        on: () => req,
        write: () => true,
        end: () => {
          queueMicrotask(() => {
            const fakeRes = new IncomingMessage(new Socket())
            fakeRes.statusCode = 600
            fakeRes.statusMessage = 'Invalid'
            const origDestroy = fakeRes.destroy.bind(fakeRes)
            fakeRes.destroy = (...args) => {
              destroyed = true
              return origDestroy(...args)
            }
            onRes(fakeRes)
          })
          return req
        },
        destroy: () => req
      }
      return req
    }

    await expect(
      fetchPinnedDirectTarget(
        'https://example.invalid/v1/models',
        { method: 'GET' },
        { address: '93.184.216.34', family: 4 },
        fakeRequest
      )
    ).rejects.toThrow(/无效 HTTP 状态码/)
    expect(destroyed).toBe(true)
  })
})
