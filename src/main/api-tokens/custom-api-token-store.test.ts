import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomApiTokenStore, type CustomApiTokenCrypto } from './custom-api-token-store'
import { nextTokenUpdatedAt } from './custom-api-token-record'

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

    expect(first.summaries).toHaveLength(1)
    expect(first.migratedIds).toEqual(['legacy-1'])
    expect(first.skipped).toEqual([])
    expect(second.summaries).toHaveLength(1)
    expect(second.migratedIds).toEqual(['legacy-1'])
    expect(second.skipped).toEqual([])
    expect(await store.hasEnabledOfficialProvider('openai')).toBe(true)
    expect(await store.hasEnabledOfficialProvider('anthropic')).toBe(false)
  })

  it('rejects editing origin or provider when apiKey is omitted to prevent secret exfiltration', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    const created = await store.save({
      name: 'DeepSeek',
      provider: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'mock-key-deepseek-01',
      defaultModel: 'deepseek-chat'
    })

    await expect(
      store.save({
        id: created.id,
        name: 'DeepSeek 换域名',
        provider: 'openai-compatible',
        baseUrl: 'https://evil.example.com/v1'
      })
    ).rejects.toThrow(/防止密钥发往新服务/)

    await expect(
      store.save({
        id: created.id,
        name: 'DeepSeek 换协议',
        provider: 'anthropic',
        baseUrl: 'https://api.deepseek.com/v1'
      })
    ).rejects.toThrow(/防止密钥发往新服务/)

    // 同域换独立服务路径同样禁止自动复用旧密钥
    await expect(
      store.save({
        id: created.id,
        name: 'DeepSeek 换路径',
        provider: 'openai-compatible',
        baseUrl: 'https://api.deepseek.com/v2/chat/completions',
        models: ['deepseek-reasoner']
      })
    ).rejects.toThrow(/防止密钥发往新服务/)

    // 仅规范化等价地址（如末尾斜杠）允许保留原加密密钥
    const updated = await store.save({
      id: created.id,
      name: 'DeepSeek 等价地址更新',
      provider: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1/',
      models: ['deepseek-reasoner']
    })
    expect(updated.baseUrl).toBe('https://api.deepseek.com/v1')
    expect((await store.resolveById(created.id))?.apiKey).toBe('mock-key-deepseek-01')
  })

  it('rejects non-http(s), remote http, private/metadata SSRF, and credential/query URLs while allowing loopback http', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    for (const badUrl of [
      'file:///etc/passwd',
      'http://relay.example.com/v1',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.8/v1',
      'https://user:pass@api.openai.com/v1',
      'https://api.openai.com/v1?key=leak'
    ]) {
      await expect(
        store.save({
          name: '违规地址',
          provider: 'openai-compatible',
          baseUrl: badUrl,
          apiKey: 'mock-key-local-01'
        })
      ).rejects.toThrow()
    }

    const localSaved = await store.save({
      name: '本地 Ollama',
      provider: 'openai-compatible',
      baseUrl: 'http://127.0.0.1:11434/v1/',
      apiKey: 'mock-key-ollama-01',
      models: ['qwen2.5-coder']
    })
    expect(localSaved.baseUrl).toBe('http://127.0.0.1:11434/v1')
  })

  it('refuses to overwrite corrupted store file and whitelists summary fields', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)
    const created = await store.save({
      name: '原始密钥',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'mock-key-origin-01',
      models: ['gpt-5']
    })
    const filePath = join(dir, 'coco-api-tokens', 'custom-api-tokens.json.enc')
    // 注入额外未知磁盘字段，验证白名单绝不透出
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
    parsed.entries[0].leakedExtraField = 'should-not-leak'
    writeFileSync(filePath, JSON.stringify(parsed, null, 2), 'utf8')
    const summaries = await store.listSummaries()
    expect(summaries[0]?.id).toBe(created.id)
    expect('leakedExtraField' in summaries[0]).toBe(false)

    // 破坏 JSON 后，绝不允许 save 覆盖原文件
    const broken = '{not-valid-json'
    writeFileSync(filePath, broken, 'utf8')
    await expect(
      store.save({
        name: '新密钥',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'mock-key-new-02'
      })
    ).rejects.toThrow(/拒绝覆盖/)
    expect(readFileSync(filePath, 'utf8')).toBe(broken)
  })

  it('syncDiscoveredModels replaces discovered set while preserving manualModels and rejects stale/disabled snapshots', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)
    const created = await store.save({
      name: '中转站',
      provider: 'openai-compatible',
      baseUrl: 'https://relay.example.com/v1',
      apiKey: 'mock-key-sync-01',
      models: ['old-removed-model', 'manual-custom-1'],
      manualModels: ['manual-custom-1']
    })

    const okSync = await store.syncDiscoveredModels({
      id: created.id,
      expectedProvider: created.provider,
      expectedBaseUrl: created.baseUrl,
      expectedUpdatedAt: created.updatedAt,
      discoveredModels: ['fresh-model-2']
    })
    expect(okSync.updated).toBe(true)
    expect(okSync.summary?.models).toEqual(['fresh-model-2', 'manual-custom-1'])

    const staleSync = await store.syncDiscoveredModels({
      id: created.id,
      expectedProvider: created.provider,
      expectedBaseUrl: created.baseUrl,
      expectedUpdatedAt: created.updatedAt,
      discoveredModels: ['stale-model']
    })
    expect(staleSync.updated).toBe(false)
    expect(staleSync.reason).toBe('stale')

    const toggled = await store.toggle(created.id, false)
    const disabledSnapshot = toggled.find((item) => item.id === created.id)!
    const disabledSync = await store.syncDiscoveredModels({
      id: created.id,
      expectedProvider: disabledSnapshot.provider,
      expectedBaseUrl: disabledSnapshot.baseUrl,
      expectedUpdatedAt: disabledSnapshot.updatedAt,
      discoveredModels: ['should-not-apply']
    })
    expect(disabledSync.updated).toBe(false)
    expect(disabledSync.reason).toBe('disabled')
    expect((await store.listSummaries())[0]?.enabled).toBe(false)
  })

  it('rejects corrupted authorization/entry fields (enabled type, duplicate id, dirty baseUrl) without overwriting store', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)
    const created = await store.save({
      name: '正常令牌',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'mock-key-valid-01',
      models: ['gpt-5']
    })
    const filePath = join(dir, 'coco-api-tokens', 'custom-api-tokens.json.enc')
    const baseData = JSON.parse(readFileSync(filePath, 'utf8'))

    // enabled 类型损坏绝不可静默恢复为 true，且拒绝覆盖
    const corruptedEnabled = JSON.stringify(
      { ...baseData, entries: [{ ...baseData.entries[0], enabled: 'false' }] },
      null,
      2
    )
    writeFileSync(filePath, corruptedEnabled, 'utf8')
    await expect(store.listSummaries()).rejects.toThrow(/授权启用状态损坏/)
    await expect(
      store.save({
        name: '覆盖尝试',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'mock-key-new-02'
      })
    ).rejects.toThrow(/拒绝/)
    expect(readFileSync(filePath, 'utf8')).toBe(corruptedEnabled)

    // 重复 ID 拒绝加载
    const dupId = JSON.stringify(
      { ...baseData, entries: [baseData.entries[0], { ...baseData.entries[0] }] },
      null,
      2
    )
    writeFileSync(filePath, dupId, 'utf8')
    await expect(store.listSummaries()).rejects.toThrow(/重复条目 ID/)

    // 含敏感查询参数的损坏 baseUrl 拒绝加载
    const dirtyUrl = JSON.stringify(
      {
        ...baseData,
        entries: [{ ...baseData.entries[0], baseUrl: 'https://api.openai.com/v1?api_key=leak' }]
      },
      null,
      2
    )
    writeFileSync(filePath, dirtyUrl, 'utf8')
    await expect(store.listSummaries()).rejects.toThrow(/不合规或损坏地址/)
    expect(created.id).toBeTruthy()
  })

  it('returns detailed migrated/skipped lists for mixed legacy entries and rejects too-short keys', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    await expect(
      store.save({
        name: '过短密钥',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'abc'
      })
    ).rejects.toThrow(/长度过短/)

    const res = await store.migrateLegacy([
      {
        id: 'ok-1',
        name: '合规 OpenAI',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'k123',
        models: ['gpt-5']
      },
      {
        id: 'bad-http',
        name: '不合规明文中转',
        provider: 'openai-compatible',
        baseUrl: 'http://relay.example.com/v1',
        apiKey: 'mock-key-legacy-99',
        models: ['deepseek-chat']
      }
    ])

    expect(res.migratedIds).toEqual(['ok-1'])
    expect(res.migratedIndexes).toEqual([0])
    expect(res.skipped).toHaveLength(1)
    expect(res.skipped[0]).toMatchObject({
      index: 1,
      id: 'bad-http',
      name: '不合规明文中转'
    })
    expect(res.summaries.map((item) => item.id)).toEqual(['ok-1'])
  })

  it('strictly increments updatedAt on consecutive saves under fixed clock and supports explicit empty manualModels', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-12-15T00:00:00.000Z'))
      const dir = makeTempDir()
      const store = new CustomApiTokenStore(dir, mockCrypto)

      const v1 = await store.save({
        name: '同毫秒测试',
        provider: 'openai-compatible',
        baseUrl: 'https://relay.example.com/v1',
        apiKey: 'k123',
        models: ['probed-a', 'manual-a'],
        manualModels: ['manual-a']
      })
      const v2 = await store.save({
        id: v1.id,
        name: '同毫秒清空手工模型',
        provider: 'openai-compatible',
        baseUrl: 'https://relay.example.com/v1',
        models: ['probed-a'],
        manualModels: []
      })

      expect(v2.updatedAt).toBeGreaterThan(v1.updatedAt)
      expect(v2.manualModels).toEqual([])

      // 拿旧快照刷新必须判 stale
      const stale = await store.syncDiscoveredModels({
        id: v1.id,
        expectedProvider: v1.provider,
        expectedBaseUrl: v1.baseUrl,
        expectedUpdatedAt: v1.updatedAt,
        discoveredModels: ['fresh-b']
      })
      expect(stale.updated).toBe(false)
      expect(stale.reason).toBe('stale')

      // 拿最新快照刷新，已删除的手工模型 manual-a 绝不复活
      const fresh = await store.syncDiscoveredModels({
        id: v2.id,
        expectedProvider: v2.provider,
        expectedBaseUrl: v2.baseUrl,
        expectedUpdatedAt: v2.updatedAt,
        discoveredModels: ['fresh-b']
      })
      expect(fresh.updated).toBe(true)
      expect(fresh.summary?.models).toEqual(['fresh-b'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('prevents duplicate-id loss on conflicting legacy entries, rejects corrupted legacy field types, and sanitizes skipped display URLs', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    const dirtyEntries: unknown[] = [
      {
        id: 'dup-1',
        name: '配置 A',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'mock-key-aaaa',
        enabled: true
      },
      {
        id: 'dup-1',
        name: '配置 B（冲突同 ID 不同密钥）',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'mock-key-bbbb',
        enabled: true
      },
      {
        id: 'corrupt-types',
        name: '损坏字段',
        provider: 'openai',
        baseUrl: 12345,
        apiKey: 'mock-key-cccc',
        enabled: 'false'
      },
      {
        id: 'sensitive-url',
        name: '含敏感凭据旧地址',
        provider: 'openai-compatible',
        baseUrl: 'https://user:secretpass@relay.example.test/v1?api_key=leak999',
        apiKey: 'mock-key-dddd',
        enabled: true
      }
    ]

    // 经 JSON 往返模拟不可信外部输入（零类型断言）
    const parsedInput: Parameters<CustomApiTokenStore['migrateLegacy']>[0] = JSON.parse(
      JSON.stringify(dirtyEntries)
    )
    const res = await store.migrateLegacy(parsedInput)

    // 守恒：4 条输入 = 1 条成功入库 + 3 条保留在 skipped 待恢复
    expect(res.summaries).toHaveLength(1)
    expect(res.migratedIndexes).toEqual([0])
    expect(res.skipped).toHaveLength(3)
    expect(res.migratedIndexes.length + res.skipped.length).toBe(4)

    const conflict = res.skipped.find((item) => item.index === 1)
    expect(conflict?.reason).toContain('重复 ID')
    const corrupt = res.skipped.find((item) => item.index === 2)
    expect(corrupt?.reason).toContain('地址字段类型损坏')
    const sensitive = res.skipped.find((item) => item.index === 3)
    expect(sensitive?.baseUrl).toBe('https://relay.example.test')
    expect(sensitive?.baseUrl).not.toContain('secretpass')
    expect(sensitive?.baseUrl).not.toContain('leak999')
  })

  it('normalizes whitespace IDs on save to prevent duplicate-id write corruption and rejects non-safe updatedAt overflow', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    const first = await store.save({
      id: 'tok-trim',
      name: '初始',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'mock-key-trim-01'
    })
    const second = await store.save({
      id: '  tok-trim  ',
      name: '带空白 ID 更新',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1'
    })
    expect(second.id).toBe(first.id)
    expect(await store.listSummaries()).toHaveLength(1)

    // 非安全整数 / 溢出版本号拒绝加载与递增
    const filePath = join(dir, 'coco-api-tokens', 'custom-api-tokens.json.enc')
    const raw = JSON.parse(readFileSync(filePath, 'utf8'))
    raw.entries[0].updatedAt = 9007199254740992
    writeFileSync(filePath, JSON.stringify(raw, null, 2), 'utf8')
    await expect(store.listSummaries()).rejects.toThrow(/版本时间戳损坏或超出安全范围/)
    expect(() => nextTokenUpdatedAt(Number.MAX_SAFE_INTEGER)).toThrow(/超出安全递增范围/)
  })

  it('keeps duplicate-id records with differing models, rejects slash-only malformed baseUrl from falling back to official default, and writes explicit manualModels on legacy sync', async () => {
    const dir = makeTempDir()
    const store = new CustomApiTokenStore(dir, mockCrypto)

    // #3: 非空纯斜杠损坏地址绝不能被剥空后回退到官方默认地址
    await expect(
      store.save({
        name: '损坏纯斜杠',
        provider: 'openai',
        baseUrl: '///',
        apiKey: 'mock-key-slash-01'
      })
    ).rejects.toThrow(/格式无效/)

    const migRes = await store.migrateLegacy([
      {
        id: 'dup-model',
        name: '同名配置',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'mock-key-same-01',
        defaultModel: 'model-A',
        models: ['model-A'],
        enabled: true
      },
      {
        id: 'dup-model',
        name: '同名配置',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'mock-key-same-01',
        defaultModel: 'model-B',
        models: ['model-B'],
        enabled: true
      },
      {
        id: 'bad-slash',
        name: '旧库纯斜杠',
        provider: 'openai',
        baseUrl: '///',
        apiKey: 'mock-key-slash-02',
        enabled: true
      }
    ])

    // 守恒：3 条输入 = 1 条入库 + 2 条保留在 skipped（同 ID 不同模型冲突 + 纯斜杠损坏地址）
    expect(migRes.migratedIndexes).toEqual([0])
    expect(migRes.skipped).toHaveLength(2)
    expect(migRes.skipped.find((s) => s.index === 1)?.reason).toContain('重复 ID')
    expect(migRes.skipped.find((s) => s.index === 2)?.reason).toContain('格式无效')
    expect(migRes.summaries).toHaveLength(1)
    expect(migRes.summaries[0]?.models).toEqual(['model-A'])

    // #10: 模拟无 manualModels 字段的旧版磁盘记录（原手工模型 model-A），首次刷新必须保留原手工模型并显式落盘来源
    const filePath = join(dir, 'coco-api-tokens', 'custom-api-tokens.json.enc')
    const disk = JSON.parse(readFileSync(filePath, 'utf8'))
    delete disk.entries[0].manualModels
    writeFileSync(filePath, JSON.stringify(disk, null, 2), 'utf8')

    const beforeSync = (await store.listSummaries())[0]!
    expect(beforeSync.manualModels).toBeUndefined()
    expect(beforeSync.models).toEqual(['model-A'])
    const synced = await store.syncDiscoveredModels({
      id: beforeSync.id,
      expectedProvider: beforeSync.provider,
      expectedBaseUrl: beforeSync.baseUrl,
      expectedUpdatedAt: beforeSync.updatedAt,
      discoveredModels: ['from-old-account']
    })
    expect(synced.updated).toBe(true)
    expect(synced.summary?.models).toEqual(['model-A', 'from-old-account'])
    expect(synced.summary?.manualModels).toEqual(['model-A'])

    // 再次刷新探测到新列表时，旧探测模型 from-old-account 被替换，而原手工模型 model-A 继续保留
    const synced2 = await store.syncDiscoveredModels({
      id: beforeSync.id,
      expectedProvider: beforeSync.provider,
      expectedBaseUrl: beforeSync.baseUrl,
      expectedUpdatedAt: synced.summary!.updatedAt,
      discoveredModels: ['fresh-probe']
    })
    expect(synced2.updated).toBe(true)
    expect(synced2.summary?.models).toEqual(['model-A', 'fresh-probe'])
    expect(synced2.summary?.manualModels).toEqual(['model-A'])
  })
})
