// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type {
  CustomApiTokenSummary,
  ProbeCustomApiModelsInput,
  ProbeCustomApiModelsResult,
  SaveCustomApiTokenInput
} from '../../../../shared/api-tokens/custom-api-tokens'
import { createGlobalSettingsFixture } from '../../../../shared/settings/global-settings-test-fixture'
import { useAppStore } from '@/store/index'
import { GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'
import { buildApiAgentId, useCocoApiTokensStore } from './coco-api-tokens-client'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { CocoCustomAgentDialog } from './CocoCustomAgentDialog'
import { CocoRemovedAgentNoticeBar } from './CocoEmptyAgentStage'
import { resolveCocoAgentQuota } from './coco-codex-quota-helper'
import { resolveSupportedNativeBotAgent } from './coco-team-agent-policy'
import { toPipelineCustomAgentHints } from './coco-bot-team-helper'

const mockRefresh = vi.fn<() => Promise<TuiAgent[]>>()
const mockDetectedState: {
  detectedIds: TuiAgent[] | null
  isLoading: boolean
  isRefreshing: boolean
  detectionFailed: boolean
  needsServerUpdate: boolean
} = {
  detectedIds: ['codex', 'claude', 'opencode'],
  isLoading: false,
  isRefreshing: false,
  detectionFailed: false,
  needsServerUpdate: false
}

vi.mock('@/lib/agent-session/launch/inventory/useDetectedAgents', () => ({
  useDetectedAgents: () => ({
    ...mockDetectedState,
    refresh: mockRefresh
  })
}))

vi.mock('./CocoAgentIcons', () => ({
  CocoAgentIcon: ({ agent }: { agent: { id: string; name: string } }) => (
    <span data-testid={`icon-${agent.id}`}>{agent.name[0]}</span>
  )
}))

const mockOpenSettingsTarget = vi.fn()
const mockOpenSettingsPage = vi.fn()
const mockUpdateSettings = vi.fn()
const mockReadLocalInventory = vi.fn()
const mockList = vi.fn<() => Promise<CustomApiTokenSummary[]>>()
const mockSave = vi.fn<(input: SaveCustomApiTokenInput) => Promise<CustomApiTokenSummary>>()
const mockProbeModels =
  vi.fn<(input: ProbeCustomApiModelsInput) => Promise<ProbeCustomApiModelsResult>>()

function setCustomApiTokensBridge(): void {
  const api = {
    list: mockList,
    save: mockSave,
    toggle: vi.fn().mockResolvedValue([]),
    delete: vi.fn().mockResolvedValue([]),
    migrateLegacy: vi.fn().mockResolvedValue({
      summaries: [],
      migratedIds: [],
      migratedIndexes: [],
      skipped: []
    }),
    probeModels: mockProbeModels,
    startChatStream: vi.fn().mockResolvedValue({ accepted: true, requestId: 'req-1' }),
    cancelChatStream: vi.fn().mockResolvedValue(true),
    onChatStreamEvent: vi.fn(() => () => {}),
    onTokensChanged: vi.fn(() => () => {})
  }
  const existingApi = 'api' in window && typeof window.api === 'object' ? window.api : null
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: Object.assign({}, existingApi, { customApiTokens: api })
  })
}

beforeEach(() => {
  mockRefresh.mockReset().mockResolvedValue(['codex', 'claude', 'opencode'])
  mockOpenSettingsTarget.mockReset()
  mockOpenSettingsPage.mockReset()
  mockReadLocalInventory.mockReset().mockReturnValue({
    ids: ['codex', 'claude', 'opencode'],
    state: 'successful'
  })
  mockUpdateSettings
    .mockReset()
    .mockImplementation(async (patch: { disabledTuiAgents?: TuiAgent[] }) => {
      const cur = useAppStore.getState().settings
      if (cur && patch.disabledTuiAgents) {
        useAppStore.setState({ settings: { ...cur, disabledTuiAgents: patch.disabledTuiAgents } })
      }
    })
  mockList.mockReset().mockResolvedValue([])
  mockSave.mockReset()
  mockProbeModels.mockReset()
  setCustomApiTokensBridge()

  mockDetectedState.detectedIds = ['codex', 'claude', 'opencode']
  mockDetectedState.isLoading = false
  mockDetectedState.isRefreshing = false
  mockDetectedState.detectionFailed = false

  useAppStore.setState({
    activeView: 'terminal',
    settings: createGlobalSettingsFixture({ disabledTuiAgents: ['claude'] }),
    openSettingsTarget: mockOpenSettingsTarget,
    openSettingsPage: mockOpenSettingsPage,
    updateSettings: mockUpdateSettings,
    readLocalAgentInventory: mockReadLocalInventory
  })

  useCocoApiTokensStore.getState().resetForTests()
  useCocoCodexShellStore.setState({
    activeAgentId: 'codex',
    addedBuiltinAgentIds: ['codex', 'claude'],
    addedApiTokenIds: [],
    customAgents: [],
    customAgentModalOpen: true,
    customAgentModalInitialTab: 'builtin',
    selectedModelByAgent: {}
  })
})

afterEach(() => {
  cleanup()
})

describe('CocoCustomAgentDialog 2 Tab 添加代理弹窗离线测谎测试', () => {
  it('Tab 1 本机代理库：自动隐藏侧栏已有可见项、保留已禁用可恢复项、支持搜索重检并一键添加', async () => {
    render(<CocoCustomAgentDialog />)

    // codex 已在侧栏且未禁用，应被隐藏；claude 已添加但被禁用，应保留且显示「恢复」
    expect(screen.queryByTestId('icon-codex')).toBeNull()
    expect(screen.getByTestId('icon-claude')).toBeTruthy()
    expect(screen.getByTestId('icon-opencode')).toBeTruthy()
    expect(screen.getByText(/已隐藏侧栏已有 1 个/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '恢复' })).toBeTruthy()

    // 搜索过滤只剩 OpenCode
    fireEvent.change(screen.getByLabelText('搜索内置代理'), { target: { value: 'opencode' } })
    expect(screen.queryByTestId('icon-claude')).toBeNull()
    expect(screen.getByTestId('icon-opencode')).toBeTruthy()

    // 点击重新检测本机触发 refresh
    fireEvent.click(screen.getByRole('button', { name: '重新检测本机' }))
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1))

    // 点击添加将 opencode 加入侧栏并设为激活代理
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    await waitFor(() => {
      const st = useCocoCodexShellStore.getState()
      expect(st.addedBuiltinAgentIds).toContain('opencode')
      expect(st.activeAgentId).toBe('opencode')
    })
  })

  it('Tab 1 搜索 gemini 时不展示已下线旧 gemini CLI，Windows 检测到 Gemini 桌面端后可一键添加', async () => {
    const prevApi = 'api' in window ? window.api : undefined
    const prevUa = navigator.userAgent
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: Object.assign({}, prevApi && typeof prevApi === 'object' ? prevApi : {}, {
        geminiDesktop: {
          detectInstalled: vi.fn().mockResolvedValue({ installed: true })
        }
      })
    })

    try {
      render(<CocoCustomAgentDialog />)

      fireEvent.change(screen.getByLabelText('搜索内置代理'), { target: { value: 'gemini' } })
      expect(screen.queryByTestId('icon-gemini')).toBeNull()
      await waitFor(() => {
        expect(screen.getByTestId(`icon-${GEMINI_DESKTOP_AGENT_ID}`)).toBeTruthy()
        expect(screen.getByRole('button', { name: '添加' })).toBeTruthy()
      })

      fireEvent.click(screen.getByRole('button', { name: '添加' }))
      await waitFor(() => {
        const st = useCocoCodexShellStore.getState()
        expect(st.addedBuiltinAgentIds).toContain(GEMINI_DESKTOP_AGENT_ID)
        expect(st.activeAgentId).toBe(GEMINI_DESKTOP_AGENT_ID)
      })
    } finally {
      Object.defineProperty(window, 'api', { configurable: true, value: prevApi })
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: prevUa })
    }
  })

  it('Tab 2 API 令牌：切换协议自动更新默认地址且丢弃旧协议在途探测结果；支持手填模型、保存写 DPAPI 真源上侧栏', async () => {
    const staleProbeBox: { resolve: ((v: ProbeCustomApiModelsResult) => void) | null } = {
      resolve: null
    }
    mockProbeModels.mockImplementationOnce(
      () =>
        new Promise<ProbeCustomApiModelsResult>((resolve) => {
          staleProbeBox.resolve = resolve
        })
    )
    mockSave.mockResolvedValue({
      id: 'tok-relay-1',
      name: '中转 Claude',
      provider: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      maskedApiKey: 'mock...0001',
      defaultModel: 'claude-sonnet-4-5',
      models: ['claude-sonnet-4-5', 'claude-haiku-4-5'],
      enabled: true,
      updatedAt: 100
    })

    useCocoCodexShellStore.setState({ customAgentModalInitialTab: 'api' })
    render(<CocoCustomAgentDialog />)

    const urlInput = screen.getByLabelText('Base URL')
    expect(urlInput instanceof HTMLInputElement ? urlInput.value : '').toBe(
      'https://api.openai.com/v1'
    )

    // 发起 OpenAI 协议探测，在返回前立刻切到 Anthropic
    fireEvent.change(screen.getByLabelText('API 令牌（主进程 DPAPI 加密存储）'), {
      target: { value: 'mock-relay-token-alpha' }
    })
    fireEvent.click(screen.getByRole('button', { name: '测试连接并检测模型' }))
    await waitFor(() => expect(mockProbeModels).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Anthropic' }))
    const updatedUrlInput = screen.getByLabelText('Base URL')
    expect(updatedUrlInput instanceof HTMLInputElement ? updatedUrlInput.value : '').toBe(
      'https://api.anthropic.com'
    )
    // 切换协议必须清空已填写的原厂明文密钥，防误发新主机
    const keyInputAfterSwitch = screen.getByLabelText('API 令牌（主进程 DPAPI 加密存储）')
    expect(keyInputAfterSwitch instanceof HTMLInputElement ? keyInputAfterSwitch.value : '').toBe(
      ''
    )

    // 旧探测此时才返回，绝不能污染当前 Anthropic 的模型列表
    staleProbeBox.resolve?.({
      ok: true,
      models: ['stale-gpt-model'],
      endpoint: 'https://api.openai.com/v1/models'
    })
    await Promise.resolve()
    expect(screen.queryByText('stale-gpt-model')).toBeNull()

    // 重新填写 Anthropic 密钥、手动补充模型并提交保存
    fireEvent.change(keyInputAfterSwitch, { target: { value: 'mock-anthropic-token-beta' } })
    fireEvent.change(screen.getByLabelText('代理名称'), { target: { value: '中转 Claude' } })
    fireEvent.change(screen.getByLabelText('手动补充模型 ID'), {
      target: { value: 'claude-sonnet-4-5, claude-haiku-4-5' }
    })
    fireEvent.click(screen.getByRole('button', { name: '加入' }))
    expect(screen.getByText('claude-sonnet-4-5')).toBeTruthy()
    expect(screen.getByText('claude-haiku-4-5')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '添加并开始对话' }))
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1))
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '中转 Claude',
        provider: 'anthropic',
        baseUrl: 'https://api.anthropic.com',
        apiKey: 'mock-anthropic-token-beta',
        models: ['claude-sonnet-4-5', 'claude-haiku-4-5'],
        manualModels: ['claude-sonnet-4-5', 'claude-haiku-4-5'],
        enabled: true
      })
    )

    const shell = useCocoCodexShellStore.getState()
    expect(shell.addedApiTokenIds).toContain('tok-relay-1')
    expect(shell.activeAgentId).toBe(buildApiAgentId('tok-relay-1'))
  })

  it('Tab 2 支持已保存加密令牌一键加入侧栏，且「去设置管理全部密钥」同步调用 openSettingsTarget 与 openSettingsPage', async () => {
    const savedToken: CustomApiTokenSummary = {
      id: 'tok-existing-9',
      name: '已有 DeepSeek',
      provider: 'openai-compatible',
      baseUrl: 'https://api.deepseek.com/v1',
      maskedApiKey: 'mock...9999',
      defaultModel: 'deepseek-chat',
      models: ['deepseek-chat'],
      enabled: true,
      updatedAt: 200
    }
    mockList.mockResolvedValue([savedToken])
    useCocoCodexShellStore.setState({ customAgentModalInitialTab: 'api' })

    render(<CocoCustomAgentDialog />)

    await waitFor(() => expect(screen.getByText('已有 DeepSeek')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '一键加入侧栏' }))

    expect(useCocoCodexShellStore.getState().addedApiTokenIds).toContain('tok-existing-9')
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe(buildApiAgentId('tok-existing-9'))
    expect(useCocoCodexShellStore.getState().customAgentModalOpen).toBe(false)

    // 重新打开 API Tab，点击「去设置管理全部密钥」必须同步调用 openSettingsTarget(agents) + openSettingsPage()
    useCocoCodexShellStore.getState().openAddAgentModal('api')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '去设置管理全部密钥' })).toBeTruthy()
    )
    fireEvent.click(screen.getByRole('button', { name: '去设置管理全部密钥' }))
    expect(mockOpenSettingsTarget).toHaveBeenCalledWith({ pane: 'agents', repoId: null })
    expect(mockOpenSettingsPage).toHaveBeenCalledTimes(1)
  })

  it('全端轻联动边界：API 代理免轮询按量计费、排除原生 Bot 房/流水线重复提示、失效历史条支持加回与管理密钥', () => {
    const apiAgent = {
      id: buildApiAgentId('tok-live-1'),
      name: '直连 GPT',
      kind: 'api' as const,
      iconKind: 'custom' as const,
      badgeText: 'API',
      commandOrUrl: 'https://api.openai.com/v1',
      description: 'OpenAI 兼容 · API 直连',
      builtIn: false,
      defaultModel: 'gpt-5',
      apiTokenId: 'tok-live-1',
      apiProvider: 'openai-compatible' as const,
      apiModels: ['gpt-5']
    }

    const quota = resolveCocoAgentQuota(apiAgent, useAppStore.getState().rateLimits)
    expect(quota.canRefresh).toBe(false)
    expect(quota.primaryValue).toBe('按量计费')
    expect(resolveSupportedNativeBotAgent(apiAgent)).toBeNull()
    expect(toPipelineCustomAgentHints([apiAgent])).toEqual([])

    useCocoApiTokensStore.getState().setTokens([
      {
        id: 'tok-live-1',
        name: '直连 GPT',
        provider: 'openai-compatible',
        baseUrl: 'https://api.openai.com/v1',
        maskedApiKey: 'mock...1111',
        defaultModel: 'gpt-5',
        models: ['gpt-5'],
        enabled: true,
        updatedAt: 300
      }
    ])

    render(
      <CocoRemovedAgentNoticeBar
        sessionAgent={apiAgent}
        onRestoreBuiltinAgent={vi.fn()}
        onOpenDetectModal={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: '加回侧栏' }))
    expect(useCocoCodexShellStore.getState().addedApiTokenIds).toContain('tok-live-1')

    fireEvent.click(screen.getByRole('button', { name: '管理密钥' }))
    expect(mockOpenSettingsTarget).toHaveBeenCalledWith({ pane: 'agents', repoId: null })
    expect(mockOpenSettingsPage).toHaveBeenCalledTimes(1)
  })

  it('Tab 2 探测成功后修改密钥或同域名改路径，清空已探测目录并独立保留手工模型', async () => {
    mockProbeModels.mockResolvedValueOnce({
      ok: true,
      models: ['probed-model-a', 'probed-model-b'],
      endpoint: 'https://relay.example.test/v1/models'
    })
    mockSave.mockResolvedValueOnce({
      id: 'tok-clean-1',
      name: '干净配置',
      provider: 'openai-compatible',
      baseUrl: 'https://relay.example.test/v2',
      maskedApiKey: 'mock...2222',
      defaultModel: 'manual-keep-1',
      models: ['manual-keep-1'],
      manualModels: ['manual-keep-1'],
      enabled: true,
      updatedAt: 400
    })

    useCocoCodexShellStore.setState({ customAgentModalInitialTab: 'api' })
    render(<CocoCustomAgentDialog />)

    const urlInput = screen.getByLabelText('Base URL')
    const keyInput = screen.getByLabelText('API 令牌（主进程 DPAPI 加密存储）')
    fireEvent.change(urlInput, { target: { value: 'https://relay.example.test/v1' } })
    fireEvent.change(keyInput, { target: { value: 'mock-key-tenant-a' } })

    // 添加手工模型并执行探测
    fireEvent.change(screen.getByLabelText('手动补充模型 ID'), {
      target: { value: 'manual-keep-1' }
    })
    fireEvent.click(screen.getByRole('button', { name: '加入' }))
    fireEvent.click(screen.getByRole('button', { name: '测试连接并检测模型' }))

    await waitFor(() => expect(screen.getByText('probed-model-a')).toBeTruthy())
    expect(screen.getByText('manual-keep-1')).toBeTruthy()

    // 修改密钥必须立即清空旧探测模型，但完整保留手工模型
    fireEvent.change(keyInput, { target: { value: 'mock-key-tenant-b' } })
    expect(screen.queryByText('probed-model-a')).toBeNull()
    expect(screen.queryByText('probed-model-b')).toBeNull()
    expect(screen.getByText('manual-keep-1')).toBeTruthy()

    // 同 origin 修改路径也清空已探测结果与旧明文密钥（防止跨路径自动复用），并保留手工模型
    mockProbeModels.mockResolvedValueOnce({
      ok: true,
      models: ['probed-v1-only'],
      endpoint: 'https://relay.example.test/v1/models'
    })
    fireEvent.click(screen.getByRole('button', { name: '测试连接并检测模型' }))
    await waitFor(() => expect(screen.getByText('probed-v1-only')).toBeTruthy())
    fireEvent.change(urlInput, { target: { value: 'https://relay.example.test/v2' } })
    expect(screen.queryByText('probed-v1-only')).toBeNull()
    expect(keyInput instanceof HTMLInputElement ? keyInput.value : '').toBe('')
    expect(screen.getByText('manual-keep-1')).toBeTruthy()

    // 重新填写 /v2 对应密钥后才允许保存
    fireEvent.change(keyInput, { target: { value: 'mock-key-tenant-v2' } })
    fireEvent.change(screen.getByLabelText('代理名称'), { target: { value: '干净配置' } })
    fireEvent.click(screen.getByRole('button', { name: '添加并开始对话' }))
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1))
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: 'https://relay.example.test/v2',
        apiKey: 'mock-key-tenant-v2',
        models: ['manual-keep-1'],
        manualModels: ['manual-keep-1']
      })
    )
  })
})
