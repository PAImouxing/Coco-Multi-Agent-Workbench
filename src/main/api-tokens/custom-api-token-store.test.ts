import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CustomApiTokenStore, type CustomApiTokenCrypto } from './custom-api-token-store'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'coco-api-tokens-'))
  tempDirs.push(dir)
  return dir
}

const mockCrypto: CustomApiTokenCrypto = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`sealed:${plain}`, 'utf8'),
  decryptString: (buf) => {
    const raw = buf.toString('utf8')
    if (!raw.startsWith('sealed:')) {
      throw new Error('bad ciphertext')
    }
    return raw.slice('sealed:'.length)
  }
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('CustomApiTokenStore', () => {
  it('encrypts apiKey at rest, hides plaintext from summaries, and supports multiple models', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    const saved = await store.save({
      name: 'DeepSeek 个人令牌',
      provider: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1/',
      apiKey: 'sk-live-secret-998877',
      models: ['deepseek-chat', 'deepseek-reasoner', 'deepseek-chat']
    })

    expect(saved.maskedApiKey).toBe('sk-l••••8877')
    expect(saved.baseUrl).toBe('https://api.deepseek.com/v1')
    expect(saved.models).toEqual(['deepseek-chat', 'deepseek-reasoner'])
    expect(saved.defaultModel).toBe('deepseek-chat')

    const onDisk = readFileSync(join(dir, 'coco-api-tokens', 'custom-api-tokens.json.enc'), 'utf8')
    expect(onDisk).not.toContain('sk-live-secret-998877')

    const resolved = await store.resolveById(saved.id)
    expect(resolved?.apiKey).toBe('sk-live-secret-998877')
  })

  it('preserves sealed key when editing metadata without re-entering apiKey', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    const created = await store.save({
      name: 'OpenAI 官方',
      provider: 'openai',
      baseUrl: '',
      apiKey: 'sk-openai-1234567890',
      defaultModel: 'gpt-5'
    })

    const updated = await store.save({
      id: created.id,
      name: 'OpenAI 官方（已更新）',
      provider: 'openai',
      baseUrl: '',
      models: ['gpt-5', 'gpt-5-mini']
    })

    expect(updated.maskedApiKey).toBe('sk-o••••7890')
    expect(updated.models).toEqual(['gpt-5', 'gpt-5-mini'])
    expect((await store.resolveById(created.id))?.apiKey).toBe('sk-openai-1234567890')
  })

  it('refuses plaintext fallback when OS encryption is unavailable', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, {
      ...mockCrypto,
      isEncryptionAvailable: () => false
    })

    await expect(
      store.save({
        name: 'Anthropic',
        provider: 'anthropic',
        baseUrl: '',
        apiKey: 'sk-ant-12345678'
      })
    ).rejects.toThrow(/加密服务不可用/)
  })

  it('migrates legacy localStorage entries idempotently', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    const first = await store.migrateLegacy([
      {
        id: 'legacy-1',
        name: '旧版 OpenAI',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'sk-legacy-11223344',
        defaultModel: 'gpt-5'
      }
    ])
    const second = await store.migrateLegacy([
      {
        id: 'legacy-1',
        name: '旧版 OpenAI',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'sk-legacy-11223344',
        defaultModel: 'gpt-5'
      }
    ])

    expect(first).toHaveLength(1)
    expect(second).toHaveLength(1)
    expect(await store.hasEnabledOfficialProvider('openai')).toBe(true)
    expect(await store.hasEnabledOfficialProvider('anthropic')).toBe(false)
  })
})
