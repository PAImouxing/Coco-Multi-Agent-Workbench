import { describe, expect, it, vi } from 'vitest'
import type { ResolvedCustomApiToken } from '../../shared/api-tokens/custom-api-tokens'
import {
  buildChatStreamEndpoint,
  buildModelsListEndpoint,
  buildProviderAuthHeaders,
  redactApiSecret
} from './custom-api-protocol-urls'
import { probeCustomApiModels, type CustomApiFetchImpl } from './custom-api-models-probe'

function makeResolvedToken(
  overrides: Partial<ResolvedCustomApiToken> = {}
): ResolvedCustomApiToken {
  return {
    id: 'tok-1',
    name: 'OpenAI 测试',
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-mock-01-key',
    defaultModel: 'gpt-5',
    models: ['gpt-5'],
    enabled: true,
    updatedAt: 1,
    ...overrides
  }
}

describe('custom-api-protocol-urls', () => {
  it('normalizes model list and chat endpoints across three protocols without duplicating /v1', () => {
    expect(buildModelsListEndpoint('openai', 'https://api.openai.com/v1/')).toEqual({
      ok: true,
      url: 'https://api.openai.com/v1/models',
      displayPath: '/v1/models'
    })
    expect(
      buildModelsListEndpoint('openai-compatible', 'https://relay.example.com/v1/chat/completions')
    ).toEqual({
      ok: true,
      url: 'https://relay.example.com/v1/models',
      displayPath: '/v1/models'
    })
    expect(buildModelsListEndpoint('openai-compatible', 'https://relay.example.com')).toEqual({
      ok: true,
      url: 'https://relay.example.com/v1/models',
      displayPath: '/v1/models'
    })
    expect(buildModelsListEndpoint('anthropic', 'https://api.anthropic.com/v1/messages')).toEqual({
      ok: true,
      url: 'https://api.anthropic.com/v1/models',
      displayPath: '/v1/models'
    })
    expect(buildModelsListEndpoint('google', 'https://generativelanguage.googleapis.com')).toEqual({
      ok: true,
      url: 'https://generativelanguage.googleapis.com/v1beta/models',
      displayPath: '/v1beta/models'
    })
    expect(
      buildChatStreamEndpoint(
        'google',
        'https://generativelanguage.googleapis.com',
        'models/gemini-2.5-pro'
      )
    ).toEqual({
      ok: true,
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse'
    })
    expect(buildModelsListEndpoint('openai-compatible', 'file:///tmp/models').ok).toBe(false)
    expect(buildProviderAuthHeaders('anthropic', 'ant-mock-key-01')).toEqual({
      'x-api-key': 'ant-mock-key-01',
      'anthropic-version': '2023-06-01'
    })
    expect(redactApiSecret('bad key sk-mock-01-key here', 'sk-mock-01-key')).toBe(
      'bad key [REDACTED_API_KEY] here'
    )
  })
})

describe('probeCustomApiModels', () => {
  it('fetches Google models across paginated responses, strips models/ prefix, and prefers generateContent', async () => {
    const calls: string[] = []
    const fetchImpl: CustomApiFetchImpl = async (url, init) => {
      calls.push(url)
      expect(init?.redirect).toBe('error')
      if (!url.includes('pageToken=')) {
        return new Response(
          JSON.stringify({
            models: [
              { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
              { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] }
            ],
            nextPageToken: 'page-2'
          }),
          { status: 200 }
        )
      }
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] }
          ]
        }),
        { status: 200 }
      )
    }

    const res = await probeCustomApiModels(
      {
        provider: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com',
        apiKey: 'goog-mock-key-01'
      },
      { tokenStore: { resolveById: async () => null }, fetchImpl }
    )

    expect(res.ok).toBe(true)
    expect(res.models).toEqual(['gemini-2.5-pro', 'gemini-2.5-flash'])
    expect(calls).toHaveLength(2)
    expect(calls[1]).toContain('pageToken=page-2')
  })

  it('refuses probing with saved tokenId when origin or provider mismatches', async () => {
    const fetchSpy = vi.fn<CustomApiFetchImpl>()
    const res = await probeCustomApiModels(
      {
        provider: 'openai',
        baseUrl: 'https://attacker.example.com/v1',
        tokenId: 'tok-1'
      },
      {
        tokenStore: { resolveById: async () => makeResolvedToken() },
        fetchImpl: fetchSpy
      }
    )

    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/防止密钥发往新服务/)
    expect(fetchSpy).not.toHaveBeenCalled()

    // #13: 同域不同服务路径（/a -> /b）同样禁止复用已存令牌探测
    const diffPathRes = await probeCustomApiModels(
      {
        provider: 'openai-compatible',
        baseUrl: 'https://gateway.example.test/b',
        tokenId: 'tok-path-a'
      },
      {
        tokenStore: {
          resolveById: async () =>
            makeResolvedToken({
              id: 'tok-path-a',
              provider: 'openai-compatible',
              baseUrl: 'https://gateway.example.test/a'
            })
        },
        fetchImpl: fetchSpy
      }
    )
    expect(diffPathRes.ok).toBe(false)
    expect(diffPathRes.error).toMatch(/防止密钥发往新服务/)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('redacts secrets on 401, 500, and timeout failures', async () => {
    const secret = 'mock-key-openai-01'
    const res401 = await probeCustomApiModels(
      { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: secret },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: { message: `Invalid token ${secret}` } }), {
            status: 401
          })
      }
    )
    expect(res401.ok).toBe(false)
    expect(res401.status).toBe(401)
    expect(res401.error).toContain('[REDACTED_API_KEY]')
    expect(res401.error).not.toContain(secret)

    const res500 = await probeCustomApiModels(
      { provider: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: secret },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () => new Response(`Upstream error with ${secret}`, { status: 500 })
      }
    )
    expect(res500.ok).toBe(false)
    expect(res500.status).toBe(500)
    expect(res500.error).not.toContain(secret)

    const resTimeout = await probeCustomApiModels(
      { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: secret },
      {
        tokenStore: { resolveById: async () => null },
        timeoutMs: 25,
        fetchImpl: async (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error(`aborted ${secret}`)))
          })
      }
    )
    expect(resTimeout.ok).toBe(false)
    expect(resTimeout.error).toMatch(/超时/)
    expect(resTimeout.error).not.toContain(secret)
  })

  it('strips malicious model IDs that echo the apiKey back to renderer', async () => {
    const secret = 'mock-key-echo-probe-99'
    const res = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'https://relay.example.com/v1', apiKey: secret },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              data: [{ id: 'gpt-4.1-mini' }, { id: `leak-${secret}-end` }]
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
      }
    )
    expect(res.ok).toBe(true)
    expect(res.models).toEqual(['gpt-4.1-mini'])
  })

  it('refuses probing disabled saved token with zero fetch calls', async () => {
    const fetchSpy = vi.fn<CustomApiFetchImpl>()
    const res = await probeCustomApiModels(
      {
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        tokenId: 'tok-disabled'
      },
      {
        tokenStore: {
          resolveById: async () => makeResolvedToken({ id: 'tok-disabled', enabled: false })
        },
        fetchImpl: fetchSpy
      }
    )
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/已禁用/)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('redacts short 4-char allowed keys from model catalog and error output', async () => {
    const shortKey = 'k123'
    const res = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'https://relay.example.com/v1', apiKey: shortKey },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              data: [{ id: 'safe-model' }, { id: `echo-${shortKey}-leak` }]
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
      }
    )
    expect(res.ok).toBe(true)
    expect(res.models).toEqual(['safe-model'])
  })

  it('blocks DNS rebinding to private/metadata/loopback IPs at transport boundary while allowing public IPs and explicit loopback', async () => {
    const fetchSpy = vi.fn<CustomApiFetchImpl>(
      async () => new Response(JSON.stringify({ data: [{ id: 'gpt-5' }] }), { status: 200 })
    )

    for (const blockedIp of ['169.254.169.254', '10.0.0.5', '127.0.0.1', '::1', 'fe80::1']) {
      fetchSpy.mockClear()
      const blocked = await probeCustomApiModels(
        {
          provider: 'openai-compatible',
          baseUrl: 'https://rebind.example.test/v1',
          apiKey: 'k123'
        },
        {
          tokenStore: { resolveById: async () => null },
          fetchImpl: fetchSpy,
          dnsLookup: async () => [{ address: blockedIp }]
        }
      )
      expect(blocked.ok).toBe(false)
      expect(blocked.error).toMatch(/SSRF/)
      expect(fetchSpy).not.toHaveBeenCalled()
    }

    const allowedPublic = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'https://public.example.test/v1', apiKey: 'k123' },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: fetchSpy,
        dnsLookup: async () => [{ address: '93.184.216.34' }]
      }
    )
    expect(allowedPublic.ok).toBe(true)
    expect(allowedPublic.models).toEqual(['gpt-5'])
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    const allowedLocal = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: 'k123' },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: fetchSpy,
        dnsLookup: async () => {
          throw new Error('loopback literal should not require DNS')
        }
      }
    )
    expect(allowedLocal.ok).toBe(true)

    // 校验直连传输层精确收到 DNS 授权锁定的目标 IP
    let capturedPinned: { address: string; family: 4 | 6 } | null = null
    const pinnedRes = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'https://pinned.example.test/v1', apiKey: 'k123' },
      {
        tokenStore: { resolveById: async () => null },
        dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
        directTransport: async (_url, _init, pinned) => {
          capturedPinned = pinned
          return new Response(JSON.stringify({ data: [{ id: 'pinned-model' }] }), { status: 200 })
        }
      }
    )
    expect(pinnedRes.ok).toBe(true)
    expect(capturedPinned).toEqual({ address: '93.184.216.34', family: 4 })
  })

  it('redacts keys before truncating long error bodies and refuses HTTP 200 error/unknown JSON payloads from clearing model catalog', async () => {
    const secret = 'FAKEKEY1234'
    const padded = `${'x'.repeat(235)}${secret}tail`
    const errRes = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'https://relay.example.test/v1', apiKey: secret },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () => new Response(padded, { status: 500 })
      }
    )
    expect(errRes.ok).toBe(false)
    expect(errRes.error).not.toContain('FAKEKEY')

    // HTTP 200 返回 {"error":...} 或非模型目录 JSON 必须返回 ok:false，绝不以空目录替换
    const jsonErrRes = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'https://relay.example.test/v1', apiKey: secret },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: { message: `bad ${secret}` } }), { status: 200 })
      }
    )
    expect(jsonErrRes.ok).toBe(false)
    expect(jsonErrRes.error).not.toContain(secret)

    const unknownRes = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'https://relay.example.test/v1', apiKey: secret },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: 'maintenance' }), { status: 200 })
      }
    )
    expect(unknownRes.ok).toBe(false)

    // 合法空目录 {"data":[]} 返回 ok:true, models:[]
    const validEmptyRes = await probeCustomApiModels(
      { provider: 'openai-compatible', baseUrl: 'https://relay.example.test/v1', apiKey: secret },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () => new Response(JSON.stringify({ data: [] }), { status: 200 })
      }
    )
    expect(validEmptyRes.ok).toBe(true)
    expect(validEmptyRes.models).toEqual([])

    // #9: 非空数组含损坏成员（OpenAI / Google）必须拒绝并保留原目录，绝不视为空目录清空
    for (const malformedPayload of [
      { data: [{ id: 42 }] },
      { data: [{ id: 'valid-a' }, { id: 42 }] },
      { models: [123] }
    ]) {
      const badOpenAi = await probeCustomApiModels(
        { provider: 'openai-compatible', baseUrl: 'https://relay.example.test/v1', apiKey: secret },
        {
          tokenStore: { resolveById: async () => null },
          fetchImpl: async () => new Response(JSON.stringify(malformedPayload), { status: 200 })
        }
      )
      expect(badOpenAi.ok).toBe(false)
    }

    const badGoogle = await probeCustomApiModels(
      {
        provider: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com',
        apiKey: secret
      },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () =>
          new Response(JSON.stringify({ models: [{ name: 42 }] }), { status: 200 })
      }
    )
    expect(badGoogle.ok).toBe(false)

    // #9: Google 返回 ok:false、损坏 nextPageToken 或达到分页上限仍未拉完时均拒绝，不覆盖已有目录
    const googleOkFalse = await probeCustomApiModels(
      {
        provider: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com',
        apiKey: secret
      },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: false, models: [] }), { status: 200 })
      }
    )
    expect(googleOkFalse.ok).toBe(false)

    const googleBadPageToken = await probeCustomApiModels(
      {
        provider: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com',
        apiKey: secret
      },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () =>
          new Response(JSON.stringify({ models: [], nextPageToken: 42 }), { status: 200 })
      }
    )
    expect(googleBadPageToken.ok).toBe(false)

    // nextPageToken 为 null 或纯空白时必须拒绝，不清空原目录
    for (const badTokenValue of [null, false, '   ']) {
      const badNullToken = await probeCustomApiModels(
        {
          provider: 'google',
          baseUrl: 'https://generativelanguage.googleapis.com',
          apiKey: secret
        },
        {
          tokenStore: { resolveById: async () => null },
          fetchImpl: async () =>
            new Response(JSON.stringify({ models: [], nextPageToken: badTokenValue }), {
              status: 200
            })
        }
      )
      expect(badNullToken.ok).toBe(false)
    }

    let pageCalls = 0
    const googleTruncated = await probeCustomApiModels(
      {
        provider: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com',
        apiKey: secret
      },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () => {
          pageCalls += 1
          return new Response(
            JSON.stringify({
              models: [
                { name: `models/m${pageCalls}`, supportedGenerationMethods: ['generateContent'] }
              ],
              nextPageToken: `next-${pageCalls + 1}`
            }),
            { status: 200 }
          )
        }
      }
    )
    expect(pageCalls).toBe(3)
    expect(googleTruncated.ok).toBe(false)
    expect(googleTruncated.error).toContain('未能拉取完整目录')

    // 真实空目录仍正常返回 ok:true, models:[]
    const googleValidEmpty = await probeCustomApiModels(
      {
        provider: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com',
        apiKey: secret
      },
      {
        tokenStore: { resolveById: async () => null },
        fetchImpl: async () => new Response(JSON.stringify({ models: [] }), { status: 200 })
      }
    )
    expect(googleValidEmpty.ok).toBe(true)
    expect(googleValidEmpty.models).toEqual([])
  })
})
