// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type {
  CustomApiTokenSummary,
  SaveCustomApiTokenInput
} from '../../../../../shared/api-tokens/custom-api-tokens'
import { useCocoApiTokensStore } from '@/components/coco-codex-shell/coco-api-tokens-client'
import { normalizeMigrationResponse } from '@/components/coco-codex-shell/coco-api-legacy-migration'
import { resolveApiSessionReadonlyReason } from '@/components/coco-codex-shell/CocoEmptyAgentStage'
import { CustomApiTokensSection } from './CustomApiTokensSection'

const mockList = vi.fn<() => Promise<CustomApiTokenSummary[]>>()
const mockSave = vi.fn<(input: SaveCustomApiTokenInput) => Promise<CustomApiTokenSummary>>()
const mockToggle = vi.fn<(id: string, enabled: boolean) => Promise<CustomApiTokenSummary[]>>()
const mockDelete = vi.fn<(id: string) => Promise<CustomApiTokenSummary[]>>()

function installApiBridge(): void {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      customApiTokens: {
        list: mockList,
        save: mockSave,
        toggle: mockToggle,
        delete: mockDelete,
        migrateLegacy: vi.fn().mockResolvedValue({
          summaries: [],
          migratedIds: [],
          migratedIndexes: [],
          skipped: []
        }),
        probeModels: vi.fn(),
        startChatStream: vi.fn(),
        cancelChatStream: vi.fn(),
        onChatStreamEvent: vi.fn(() => () => {}),
        onTokensChanged: vi.fn(() => () => {})
      }
    }
  })
}

const readInputValue = (el: HTMLElement): string => (el instanceof HTMLInputElement ? el.value : '')

beforeEach(() => {
  window.localStorage.clear()
  mockList.mockReset().mockResolvedValue([])
  mockSave.mockReset()
  mockToggle.mockReset().mockResolvedValue([])
  mockDelete.mockReset().mockResolvedValue([])
  installApiBridge()
  useCocoApiTokensStore.getState().resetForTests()
})

afterEach(() => {
  cleanup()
})

describe('CustomApiTokensSection 设置页密钥归属与手工模型语义', () => {
  it('自定义地址清空回退默认地址或经过无效中间态改域名时，立即清空旧明文密钥并禁止沿用保存', async () => {
    render(<CustomApiTokensSection />)
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: /添加自定义 API 令牌/ }))

    const nameInput = screen.getByLabelText('配置名称')
    const urlInput = screen.getByLabelText('Base URL（可选）')
    const keyInput = screen.getByLabelText('API 令牌')

    fireEvent.change(nameInput, { target: { value: '自定义中转' } })
    fireEvent.change(urlInput, { target: { value: 'https://proxy.example.test/v1' } })
    fireEvent.change(keyInput, { target: { value: 'sk-proxy-secret-999' } })
    expect(readInputValue(keyInput)).toBe('sk-proxy-secret-999')

    // 清空 Base URL 会回退到 OpenAI 官方默认地址，必须立即清空已填密钥
    fireEvent.change(urlInput, { target: { value: '' } })
    expect(readInputValue(keyInput)).toBe('')

    // 尝试保存必须因缺少密钥被拒绝，绝不沿用旧密钥发往默认官方地址
    fireEvent.click(screen.getByRole('button', { name: '加密保存令牌' }))
    expect(mockSave).not.toHaveBeenCalled()

    // 切到 OpenAI 兼容（无默认地址），输入域名 A + 密钥，再经过无效中间态改到域名 B
    fireEvent.change(screen.getByLabelText('提供方协议'), {
      target: { value: 'openai-compatible' }
    })
    fireEvent.change(urlInput, { target: { value: 'https://a.example.test/v1' } })
    fireEvent.change(keyInput, { target: { value: 'sk-tenant-a-888' } })
    fireEvent.change(urlInput, { target: { value: 'https://broken' } })
    expect(readInputValue(keyInput)).toBe('')
    fireEvent.change(urlInput, { target: { value: 'https://b.example.test/v1' } })
    fireEvent.click(screen.getByRole('button', { name: '加密保存令牌' }))
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('编辑已有令牌增删手工模型时，显式提交 manualModels 并保留已探测模型标签语义', async () => {
    const existing: CustomApiTokenSummary = {
      id: 'tok-edit-1',
      name: '中转站 X',
      provider: 'openai-compatible',
      baseUrl: 'https://relay.example.test/v1',
      maskedApiKey: 'sk-1••••9999',
      defaultModel: 'probed-1',
      models: ['probed-1', 'manual-old'],
      manualModels: ['manual-old'],
      enabled: true,
      updatedAt: 10
    }
    mockList.mockResolvedValue([existing])
    mockSave.mockResolvedValue({
      ...existing,
      models: ['probed-1', 'manual-new'],
      manualModels: ['manual-new'],
      updatedAt: 11
    })

    render(<CustomApiTokensSection />)
    await waitFor(() => expect(screen.getByText('中转站 X')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: '编辑 中转站 X' }))
    expect(screen.getByText('probed-1')).toBeTruthy()
    const manualInput = screen.getByLabelText('手工模型 ID（逗号分隔，刷新模型时保留）')
    expect(readInputValue(manualInput)).toBe('manual-old')

    // 将手工模型从 manual-old 替换为 manual-new
    fireEvent.change(manualInput, { target: { value: 'manual-new' } })
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }))

    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1))
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'tok-edit-1',
        models: ['probed-1', 'manual-new'],
        manualModels: ['manual-new']
      })
    )

    // 再次编辑并清空手工模型，必须显式提交 manualModels: []
    mockSave.mockResolvedValueOnce({
      ...existing,
      models: ['probed-1'],
      manualModels: [],
      updatedAt: 12
    })
    fireEvent.click(screen.getByRole('button', { name: '编辑 中转站 X' }))
    const manualInput2 = screen.getByLabelText('手工模型 ID（逗号分隔，刷新模型时保留）')
    fireEvent.change(manualInput2, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }))

    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(2))
    expect(mockSave.mock.calls[1][0]).toMatchObject({
      id: 'tok-edit-1',
      models: ['probed-1'],
      manualModels: []
    })
  })

  it('编辑已有令牌并更换新密钥时，立即清空旧账号探测模型并独立保留手工模型', async () => {
    const existing: CustomApiTokenSummary = {
      id: 'tok-edit-2',
      name: '中转站 Y',
      provider: 'openai-compatible',
      baseUrl: 'https://relay.example.test/v1',
      maskedApiKey: 'sk-1••••9999',
      defaultModel: 'probed-1',
      models: ['probed-1', 'manual-old'],
      manualModels: ['manual-old'],
      enabled: true,
      updatedAt: 20
    }
    mockList.mockResolvedValue([existing])
    mockSave.mockResolvedValue({
      ...existing,
      models: ['manual-old'],
      manualModels: ['manual-old'],
      updatedAt: 21
    })

    render(<CustomApiTokensSection />)
    await waitFor(() => expect(screen.getByText('中转站 Y')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: '编辑 中转站 Y' }))
    expect(screen.getByText('probed-1')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('API 令牌（留空则保留当前已加密密钥）'), {
      target: { value: 'sk-new-account-key-999' }
    })
    expect(screen.queryByText('probed-1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }))
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1))
    expect(mockSave.mock.calls[0][0]).toMatchObject({
      id: 'tok-edit-2',
      apiKey: 'sk-new-account-key-999',
      models: ['manual-old'],
      manualModels: ['manual-old']
    })
  })

  it('同域改路径清空明文密钥、旧手工模型刷新后换密钥保留手工A删除探测B，且旧版响应与旧格式指纹均保持保守保护', async () => {
    // #10: 旧记录原手工模型 manual-A，首次刷新后落盘 models:['from-old-account','manual-A'], manualModels:['manual-A']
    // 换密钥后必须删除探测模型 from-old-account 且完整保留原手工模型 manual-A
    const syncedLegacy: CustomApiTokenSummary = {
      id: 'tok-legacy-synced',
      name: '旧记录刷新后',
      provider: 'openai-compatible',
      baseUrl: 'https://gateway.example.test/tenant-a',
      maskedApiKey: 'sk-1••••0000',
      defaultModel: 'from-old-account',
      models: ['from-old-account', 'manual-A'],
      manualModels: ['manual-A'],
      enabled: true,
      updatedAt: 30
    }
    mockList.mockResolvedValue([syncedLegacy])
    mockSave.mockResolvedValue({
      ...syncedLegacy,
      defaultModel: 'manual-A',
      models: ['manual-A'],
      manualModels: ['manual-A'],
      updatedAt: 31
    })

    render(<CustomApiTokensSection />)
    await waitFor(() => expect(screen.getByText('旧记录刷新后')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: '编辑 旧记录刷新后' }))
    expect(screen.getByText('from-old-account')).toBeTruthy()
    const keyInput = screen.getByLabelText('API 令牌（留空则保留当前已加密密钥）')
    fireEvent.change(keyInput, { target: { value: 'sk-new-tenant-a-key' } })
    expect(screen.queryByText('from-old-account')).toBeNull()

    // #13: 同域修改路径（/tenant-a -> /tenant-b）必须立即清空刚刚输入的明文密钥
    fireEvent.change(screen.getByLabelText('Base URL（可选）'), {
      target: { value: 'https://gateway.example.test/tenant-b' }
    })
    expect(readInputValue(keyInput)).toBe('')

    // 重新切回原路径并填新密钥后保存，确认旧探测模型清空且原手工模型 manual-A 完整保留
    fireEvent.change(screen.getByLabelText('Base URL（可选）'), {
      target: { value: 'https://gateway.example.test/tenant-a' }
    })
    fireEvent.change(keyInput, { target: { value: 'sk-new-tenant-a-key' } })
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }))
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1))
    expect(mockSave.mock.calls[0][0]).toMatchObject({
      id: 'tok-legacy-synced',
      models: ['manual-A'],
      manualModels: ['manual-A']
    })

    // #2: 收到旧数组格式迁移响应时绝不假定成功或清理旧记录
    const normalized = normalizeMigrationResponse([syncedLegacy], 2)
    expect(normalized.migratedIndexes).toEqual([])
    expect(normalized.skipped).toHaveLength(2)

    // #6: 旧格式无 v2| 前缀指纹面对同域根地址时必须保持只读恢复条
    const rootToken: CustomApiTokenSummary = {
      ...syncedLegacy,
      provider: 'openai',
      baseUrl: 'https://example.invalid'
    }
    const readonly = resolveApiSessionReadonlyReason({
      currentAgent: {
        id: `api:${rootToken.id}`,
        name: rootToken.name,
        kind: 'api',
        iconKind: 'custom',
        badgeText: 'API',
        commandOrUrl: rootToken.baseUrl,
        description: 'OpenAI 兼容 · API 直连',
        builtIn: false,
        defaultModel: 'gpt-5',
        apiTokenId: rootToken.id
      },
      activeSession: {
        id: 'sess-legacy-root',
        title: '旧会话',
        agentId: `api:${rootToken.id}`,
        modelId: 'gpt-5',
        apiEndpointFingerprint: 'openai|https://example.invalid',
        updatedAt: 1
      },
      messageCount: 1,
      apiTokens: [rootToken]
    })
    expect(readonly?.reason).toBe('missing-fingerprint')
    expect(readonly?.currentFingerprint).toBe('v2|openai|https://example.invalid')
  })
})
