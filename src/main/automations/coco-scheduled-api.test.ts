import { expect, it, vi } from 'vitest'
import {
  resolveScheduledKey,
  inspectScheduledApiKeyStatus,
  scheduledGuard,
  admitScheduledRun,
  checkScheduleWrite,
  checkScheduleUpdate,
  checkScheduleBatch
} from './coco-scheduled-api'
import type { ResolvedCustomApiToken } from '../../shared/api-tokens/custom-api-tokens'
it('无密钥、未知代理、自定义端点、禁用或无法解密的凭证均不能调度', async () => {
  const token: ResolvedCustomApiToken = {
    provider: 'openai',
    id: 'mock',
    name: 'mock',
    enabled: true,
    apiKey: 'unit-test',
    models: [],
    defaultModel: '',
    baseUrl: 'https://api.openai.com/v1',
    updatedAt: 0
  }
  const store = {
    listSummaries: async () => [{ ...token, maskedApiKey: '***' }],
    resolveById: vi.fn<() => Promise<ResolvedCustomApiToken | null>>()
  }
  for (const value of [
    null,
    { ...token, enabled: false },
    { ...token, baseUrl: 'https://example.invalid/v1' },
    { ...token, apiKey: ' ' }
  ]) {
    store.resolveById.mockResolvedValue(value)
    await expect(resolveScheduledKey('codex', {}, store)).rejects.toThrow()
  }
  store.resolveById.mockResolvedValue(token)
  await expect(resolveScheduledKey('codex', {}, store)).resolves.toEqual(token)
  await expect(resolveScheduledKey('unknown', {}, store)).rejects.toThrow()
  await expect(resolveScheduledKey('claude', {}, store)).rejects.toThrow()
  expect((await resolveScheduledKey('claude', { ANTHROPIC_API_KEY: 'mock' }, null)).provider).toBe(
    'anthropic'
  )
  expect(
    scheduledGuard({ requireApiKey: false, maxTurns: 999, maxConsecutiveFailures: 999 })
  ).toMatchObject({ requireApiKey: true, maxTurns: 30, maxConsecutiveFailures: 10 })
})

it('创建、恢复、批量启用以及执行分别检查官方密钥，暂停无需凭证', async () => {
  vi.stubEnv('OPENAI_API_KEY', '')
  try {
    const task = { agentId: 'codex', enabled: false, dtstart: 1 } as const
    await expect(checkScheduleWrite('codex', false, false, 1)).resolves.toBeUndefined()
    await expect(checkScheduleWrite('codex', false, true, 1)).rejects.toThrow(/API Key/)
    await expect(checkScheduleUpdate(task, { enabled: true })).rejects.toThrow(/API Key/)
    await expect(
      checkScheduleBatch([{ id: 'a', updates: { enabled: true } }], () => task)
    ).rejects.toThrow(/API Key/)
    vi.stubEnv('OPENAI_API_KEY', 'mock')
    await checkScheduleUpdate(task, { enabled: true })
    const failed = [1, 2].map((createdAt) => ({
      id: String(createdAt),
      createdAt,
      status: 'dispatch_failed' as const
    }))
    const guard = { maxConsecutiveFailures: 2, requireApiKey: true, maxTurns: 1 }
    await expect(admitScheduledRun({ ...task, cocoGuard: guard }, failed)).rejects.toThrow(/熔断/)
    await expect(
      admitScheduledRun({ ...task, cocoGuard: { ...guard, resetAt: 2 } }, failed)
    ).resolves.toMatchObject({ provider: 'openai' })
    vi.stubEnv('OPENAI_API_KEY', '')
    await expect(admitScheduledRun(task, [])).rejects.toThrow(/API Key/)
  } finally {
    vi.unstubAllEnvs()
  }
})

it('无法使用官方 API 的 Bot 定时入口拒绝降级，纯事件保持可用', async () => {
  await expect(checkScheduleWrite('codex', true, true, 1)).rejects.toThrow(/Bot/)
  await expect(
    checkScheduleWrite('codex', true, true, Number.MAX_SAFE_INTEGER)
  ).resolves.toBeUndefined()
})

it('只读 API Key 探针准确区分令牌库/环境变量/未配置，且绝不泄露明文密钥', async () => {
  const secretToken: ResolvedCustomApiToken = {
    provider: 'openai',
    id: 'tok-1',
    name: 'OpenAI Official',
    enabled: true,
    apiKey: 'sk-super-secret-do-not-leak',
    models: [],
    defaultModel: '',
    baseUrl: 'https://api.openai.com/v1',
    updatedAt: 1
  }
  const store = {
    listSummaries: async () => [{ ...secretToken, maskedApiKey: 'sk-***' }],
    resolveById: async () => secretToken
  }
  const fromStore = await inspectScheduledApiKeyStatus('codex', {}, store)
  expect(fromStore).toEqual({ configured: true, source: 'token_store', provider: 'openai' })
  expect(JSON.stringify(fromStore)).not.toContain('sk-super-secret')

  const fromEnv = await inspectScheduledApiKeyStatus(
    'claude',
    { ANTHROPIC_API_KEY: 'sk-ant-env' },
    null
  )
  expect(fromEnv).toEqual({ configured: true, source: 'env', provider: 'anthropic' })
  expect(JSON.stringify(fromEnv)).not.toContain('sk-ant-env')

  const missing = await inspectScheduledApiKeyStatus('codex', {}, null)
  expect(missing).toEqual({ configured: false, source: 'none', provider: 'openai' })

  for (const unsafeKey of ['toString', 'constructor', '__proto__', null, 123]) {
    const res = await inspectScheduledApiKeyStatus(unsafeKey, {}, store)
    expect(res).toEqual({ configured: false, source: 'none', provider: null })
  }
})
