// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { createGlobalSettingsFixture } from '../../../../shared/settings/global-settings-test-fixture'
import { useAppStore } from '@/store/index'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { CocoOnboardingDetectModal } from './CocoOnboardingDetectModal'
import { CocoSidebarAgentList } from './CocoSidebarAgentList'
import { CocoCommandPalette } from './CocoCommandPalette'
import {
  GEMINI_DESKTOP_AGENT_ID,
  buildBuiltinCocoAgentEntry,
  getVisibleCocoAgents,
  listSupportedBuiltinCatalogAgents,
  resolveCocoAgentById
} from './coco-agent-catalog'
import { buildApiAgentId, useCocoApiTokensStore } from './coco-api-tokens-client'
import { validateSelectedModelForSend } from './coco-send-model-guard'
import { CocoCustomAgentDialog } from './CocoCustomAgentDialog'
import { useCocoChatSession } from './use-coco-chat-session'

const mockRefresh = vi.fn<() => Promise<TuiAgent[]>>()
const mockDetectedState: {
  detectedIds: TuiAgent[] | null
  isLoading: boolean
  isRefreshing: boolean
  detectionFailed: boolean
  needsServerUpdate: boolean
} = {
  detectedIds: null,
  isLoading: true,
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
const mockUpdateSettings = vi.fn().mockResolvedValue(undefined)
const mockReadLocalInventory =
  vi.fn<
    (
      worktreeId?: string | null,
      includeDisabled?: boolean,
      nativeHost?: boolean
    ) => { ids: TuiAgent[] | null; state: 'pending' | 'successful' | 'failed' }
  >()

beforeEach(() => {
  mockRefresh.mockReset()
  mockOpenSettingsTarget.mockReset()
  mockUpdateSettings
    .mockReset()
    .mockImplementation(async (patch: { disabledTuiAgents?: TuiAgent[] }) => {
      const cur = useAppStore.getState().settings
      if (cur && patch.disabledTuiAgents) {
        useAppStore.setState({ settings: { ...cur, disabledTuiAgents: patch.disabledTuiAgents } })
      }
    })
  mockReadLocalInventory.mockReset().mockReturnValue({ ids: [], state: 'successful' })
  mockDetectedState.detectedIds = null
  mockDetectedState.isLoading = true
  mockDetectedState.isRefreshing = false
  mockDetectedState.detectionFailed = false

  useAppStore.setState({
    activeView: 'terminal',
    detectedAgentIds: null,
    localDetectedAgentIdsByContext: {},
    openSettingsTarget: mockOpenSettingsTarget,
    updateSettings: mockUpdateSettings,
    readLocalAgentInventory: mockReadLocalInventory
  })

  useCocoCodexShellStore.setState({
    activeAgentId: '',
    addedBuiltinAgentIds: [],
    removedBuiltinAgentIds: [],
    discoveredBuiltinAgentIds: [],
    customAgents: [],
    onboardingAgentDetectDone: false,
    onboardingDetectModalOpen: true,
    pendingLegacyDetectedSync: false,
    activeSessionId: null,
    activeDrawer: null
  })
})

afterEach(() => {
  cleanup()
})

describe('CocoOnboardingDetectModal 与交互反例测试', () => {
  it('首次扫描中明确展示扫描态且禁用提交；检测失败态不误报 0 已安装', () => {
    const { rerender } = render(<CocoOnboardingDetectModal />)

    expect(screen.getByText('正在扫描本机 PATH 与官方安装目录…')).toBeTruthy()
    expect(screen.queryByText('本机暂未检测到已安装的 AI 命令行工具')).toBeNull()
    expect(screen.getByRole('button', { name: '扫描中…' }).hasAttribute('disabled')).toBe(true)

    // 反例：本机探测失败（返回空数组 + detectionFailed=true）绝不能显示「检测到 0 个已安装」
    mockDetectedState.detectedIds = []
    mockDetectedState.isLoading = false
    mockDetectedState.detectionFailed = true
    rerender(<CocoOnboardingDetectModal />)

    expect(screen.getByText('本机代理检测失败')).toBeTruthy()
    expect(screen.queryByText(/检测到 0 个已安装/)).toBeNull()
    expect(screen.getAllByRole('button', { name: '重新检测' }).length).toBeGreaterThanOrEqual(1)
  })

  it('取消勾选后点击「重新检测」按钮，保留用户取消偏好并自动勾选新检出代理；也支持恢复已禁用项', async () => {
    mockDetectedState.detectedIds = ['codex', 'claude']
    mockDetectedState.isLoading = false
    useAppStore.setState({
      settings: createGlobalSettingsFixture({ disabledTuiAgents: ['codex'] })
    })
    useCocoCodexShellStore.setState({ addedBuiltinAgentIds: ['codex'] })

    const { rerender } = render(<CocoOnboardingDetectModal />)

    // 已添加但被禁用的 codex 必须标「已禁用 · 可恢复」且可被勾选，而非锁死「已在侧栏」
    await waitFor(() => {
      expect(screen.getByText('已禁用 · 可恢复')).toBeTruthy()
      expect(screen.getByRole('button', { name: '添加所选代理（2）' })).toBeTruthy()
    })

    // 手动取消勾选 Claude Code
    fireEvent.click(screen.getByRole('checkbox', { name: /Claude Code/ }))
    expect(screen.getByRole('button', { name: '添加所选代理（1）' })).toBeTruthy()

    // 真实点击「重新检测」按钮触发 refresh，并模拟新发现 antigravity
    mockRefresh.mockImplementation(async () => {
      mockDetectedState.detectedIds = ['codex', 'claude', 'antigravity']
      return ['codex', 'claude', 'antigravity']
    })
    fireEvent.click(screen.getByRole('button', { name: '重新检测' }))
    expect(mockRefresh).toHaveBeenCalledTimes(1)
    rerender(<CocoOnboardingDetectModal />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '添加所选代理（2）' })).toBeTruthy()
    })

    // 点击确认添加 -> 解除 codex 禁用并添加 antigravity，保留用户取消的 claude 未添加
    fireEvent.click(screen.getByRole('button', { name: '添加所选代理（2）' }))
    await waitFor(() => {
      const store = useCocoCodexShellStore.getState()
      expect(store.addedBuiltinAgentIds).toEqual(['codex', 'antigravity'])
      expect(store.onboardingAgentDetectDone).toBe(true)
      expect(store.onboardingDetectModalOpen).toBe(false)
    })
    expect(mockUpdateSettings).toHaveBeenCalledWith({ disabledTuiAgents: [] })
  })

  it('干净无依赖 Windows 覆盖「配置 API 令牌」「稍后设置」「遮罩点击」「Esc」及拦截 Ctrl+K', async () => {
    mockDetectedState.detectedIds = []
    mockDetectedState.isLoading = false

    const { rerender } = render(
      <>
        <CocoOnboardingDetectModal />
        <CocoCommandPalette />
      </>
    )

    await waitFor(() => {
      expect(
        screen.getByText(
          `已扫描 ${listSupportedBuiltinCatalogAgents().length} 个内置代理 · 检测到 0 个已安装`
        )
      ).toBeTruthy()
    })

    // 弹窗打开时按 Ctrl+K 不穿透唤起命令面板
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.queryByRole('dialog', { name: '全局命令面板' })).toBeNull()

    // 1. 点击「稍后设置」关闭并持久化完成
    fireEvent.click(screen.getByRole('button', { name: '稍后设置' }))
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(true)
    expect(useCocoCodexShellStore.getState().onboardingDetectModalOpen).toBe(false)

    // 2. 重新打开后点击遮罩关闭
    useCocoCodexShellStore.setState({
      onboardingDetectModalOpen: true,
      onboardingAgentDetectDone: false
    })
    rerender(
      <>
        <CocoOnboardingDetectModal />
        <CocoCommandPalette />
      </>
    )
    fireEvent.mouseDown(screen.getByRole('dialog', { name: '检测本机 AI 代理' }))
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(true)
    expect(useCocoCodexShellStore.getState().onboardingDetectModalOpen).toBe(false)

    // 3. 重新打开后按 Esc 关闭
    useCocoCodexShellStore.setState({
      onboardingDetectModalOpen: true,
      onboardingAgentDetectDone: false
    })
    rerender(
      <>
        <CocoOnboardingDetectModal />
        <CocoCommandPalette />
      </>
    )
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(true)

    // 4. 重新打开点击「配置 API 令牌」直达「+ 添加代理」API 令牌 Tab
    useCocoCodexShellStore.setState({
      onboardingDetectModalOpen: true,
      onboardingAgentDetectDone: false,
      customAgentModalOpen: false,
      customAgentModalInitialTab: 'builtin'
    })
    rerender(
      <>
        <CocoOnboardingDetectModal />
        <CocoCommandPalette />
      </>
    )
    fireEvent.click(screen.getByRole('button', { name: '配置 API 令牌' }))
    expect(useCocoCodexShellStore.getState().customAgentModalOpen).toBe(true)
    expect(useCocoCodexShellStore.getState().customAgentModalInitialTab).toBe('api')
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(true)
  })

  it('侧栏移除按钮与选择按钮平级独立（非嵌套交互），按键盘或点击移除不会误触发选择', () => {
    mockDetectedState.detectedIds = ['codex']
    mockDetectedState.isLoading = false
    const onSelect = vi.fn()
    const onRemove = vi.fn()

    render(
      <CocoSidebarAgentList
        allAgents={[buildBuiltinCocoAgentEntry('codex')]}
        activeAgentId="codex"
        onOpenCustomAgent={vi.fn()}
        onOpenDetectModal={vi.fn()}
        onSelectAgent={onSelect}
        onRemoveAgent={onRemove}
      />
    )

    const removeBtn = screen.getByRole('button', { name: '移除 Codex' })
    // 确认移除按钮不在任何 role=button 或 button 祖先内
    expect(removeBtn.parentElement?.getAttribute('role')).toBe('listitem')
    fireEvent.click(removeBtn)
    expect(onRemove).toHaveBeenCalledWith('codex')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('弹窗支持初始焦点落入、正反向 Tab 焦点环以及关闭后焦点还原', async () => {
    mockDetectedState.detectedIds = []
    mockDetectedState.isLoading = false
    useCocoCodexShellStore.setState({ onboardingDetectModalOpen: false })

    const { rerender } = render(
      <>
        <button type="button" data-testid="modal-trigger">
          触发检测
        </button>
        <CocoOnboardingDetectModal />
      </>
    )
    const trigger = screen.getByTestId('modal-trigger')
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    useCocoCodexShellStore.setState({ onboardingDetectModalOpen: true })
    rerender(
      <>
        <button type="button" data-testid="modal-trigger">
          触发检测
        </button>
        <CocoOnboardingDetectModal />
      </>
    )

    const dialog = screen.getByRole('dialog', { name: '检测本机 AI 代理' })
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true)
    })

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    )
    expect(focusables.length).toBeGreaterThanOrEqual(2)
    const first = focusables[0]
    const last = focusables.at(-1)!

    // 正向 Tab：在末元素按 Tab 回绕至首元素
    last.focus()
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(document.activeElement).toBe(first)

    // 反向 Shift+Tab：在首元素按 Shift+Tab 回绕至末元素
    first.focus()
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)

    // 关闭弹窗后焦点恢复回原触发按钮
    fireEvent.keyDown(window, { key: 'Escape' })
    rerender(
      <>
        <button type="button" data-testid="modal-trigger">
          触发检测
        </button>
        <CocoOnboardingDetectModal />
      </>
    )
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger)
    })
  })

  it('老用户迁移顺序 1（WSL 先完成 -> Windows 后完成）：等待原生 host 成功后合并两者并清锁', async () => {
    const mockEnsureNative = vi.fn().mockResolvedValue([])
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: { aiVault: { listSessions: vi.fn().mockResolvedValue({ sessions: [] }) } }
    })

    // WSL 先完成返回 opencode，但原生 host 仍 pending -> 绝不提前清锁
    mockReadLocalInventory.mockImplementation((_wt, _inc, nativeHost) =>
      nativeHost ? { ids: null, state: 'pending' } : { ids: ['opencode'], state: 'successful' }
    )
    useAppStore.setState({
      detectedAgentIds: ['opencode'],
      localDetectedAgentIdsByContext: { 'wsl:Ubuntu': ['opencode'] },
      isDetectingLocalAgentsByContext: { host: true, 'wsl:Ubuntu': false },
      isRefreshingLocalAgentsByContext: {},
      ensureNativeDetectedAgents: mockEnsureNative,
      fetchRateLimits: vi.fn().mockResolvedValue(undefined)
    })
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['claude', 'codex', 'antigravity', 'gemini'],
      activeAgentId: 'codex',
      onboardingAgentDetectDone: true,
      onboardingDetectModalOpen: false,
      pendingLegacyDetectedSync: true
    })

    function Harness() {
      useCocoChatSession()
      return null
    }
    const { rerender } = render(<Harness />)
    expect(useCocoCodexShellStore.getState().pendingLegacyDetectedSync).toBe(true)
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).not.toContain('opencode')

    // 原生 host 随后完成返回 kimi -> 统一合并 kimi + opencode 并清锁
    mockReadLocalInventory.mockImplementation((_wt, _inc, nativeHost) =>
      nativeHost
        ? { ids: ['kimi'], state: 'successful' }
        : { ids: ['opencode'], state: 'successful' }
    )
    useAppStore.setState({
      detectedAgentIds: ['kimi'],
      localDetectedAgentIdsByContext: { host: ['kimi'], 'wsl:Ubuntu': ['opencode'] },
      isDetectingLocalAgentsByContext: { host: false, 'wsl:Ubuntu': false }
    })
    rerender(<Harness />)

    await waitFor(() => {
      expect(useCocoCodexShellStore.getState().pendingLegacyDetectedSync).toBe(false)
      expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toContain('kimi')
      expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toContain('opencode')
    })
  })

  it('老用户迁移顺序 2（Windows 先完成 -> WSL 仍在途 -> WSL 后完成）：不提前清锁且不漏吸收 WSL 代理，且历史会话绝不错绑 Composer', async () => {
    const mockEnsureNative = vi.fn().mockResolvedValue([])
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: { aiVault: { listSessions: vi.fn().mockResolvedValue({ sessions: [] }) } }
    })

    // 独立初始化：Windows 原生 host 先成功返回 kimi，但 WSL 探测仍在途 -> 绝不提前清锁
    mockReadLocalInventory.mockImplementation((_wt, _inc, nativeHost) =>
      nativeHost ? { ids: ['kimi'], state: 'successful' } : { ids: null, state: 'pending' }
    )
    useAppStore.setState({
      detectedAgentIds: ['kimi'],
      localDetectedAgentIdsByContext: { host: ['kimi'] },
      isDetectingLocalAgentsByContext: { host: false, 'wsl:Ubuntu': true },
      isRefreshingLocalAgentsByContext: {},
      ensureNativeDetectedAgents: mockEnsureNative,
      fetchRateLimits: vi.fn().mockResolvedValue(undefined)
    })
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['claude', 'codex', 'antigravity', 'gemini'],
      activeAgentId: 'codex',
      onboardingAgentDetectDone: true,
      onboardingDetectModalOpen: false,
      pendingLegacyDetectedSync: true
    })

    let latestSnapshot: { currentAgentId: string | null; sessionAgentId: string | null } = {
      currentAgentId: null,
      sessionAgentId: null
    }
    function Harness() {
      const chat = useCocoChatSession()
      latestSnapshot = {
        currentAgentId: chat.currentAgent?.id ?? null,
        sessionAgentId: chat.sessionAgent?.id ?? null
      }
      return null
    }
    const { rerender } = render(<Harness />)
    expect(useCocoCodexShellStore.getState().pendingLegacyDetectedSync).toBe(true)
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).not.toContain('kimi')

    // WSL 随后完成返回 opencode -> 此时全部在途结束，合并 kimi + opencode 并清锁
    mockReadLocalInventory.mockImplementation((_wt, _inc, nativeHost) =>
      nativeHost
        ? { ids: ['kimi'], state: 'successful' }
        : { ids: ['opencode'], state: 'successful' }
    )
    useAppStore.setState({
      detectedAgentIds: ['kimi'],
      localDetectedAgentIdsByContext: { host: ['kimi'], 'wsl:Ubuntu': ['opencode'] },
      isDetectingLocalAgentsByContext: { host: false, 'wsl:Ubuntu': false }
    })
    rerender(<Harness />)

    await waitFor(() => {
      expect(useCocoCodexShellStore.getState().pendingLegacyDetectedSync).toBe(false)
      expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toContain('kimi')
      expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toContain('opencode')
    })

    // currentAgent 最终不变量 — 即使 activeAgentId 指向可见代理 codex，只要打开的是已移除代理 gemini 的历史会话，currentAgent 必为 null
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['codex'],
      activeAgentId: 'codex',
      activeSessionId: 'session-removed-gemini',
      recentSessions: [
        { id: 'session-removed-gemini', title: 'Gemini 历史', agentId: 'gemini', updatedAt: 999 }
      ]
    })
    rerender(<Harness />)
    expect(latestSnapshot.currentAgentId).toBeNull()
    expect(latestSnapshot.sessionAgentId).toBe('gemini')
  })

  it('API 代理身份映射、发送模型校验与侧栏移除不删密钥', () => {
    useCocoApiTokensStore.getState().resetForTests()
    const token = {
      id: 'tok-deepseek',
      name: 'DeepSeek 直连',
      provider: 'openai-compatible' as const,
      baseUrl: 'https://api.deepseek.com/v1',
      maskedApiKey: 'demo••••0001',
      defaultModel: 'deepseek-chat',
      models: ['deepseek-chat', 'deepseek-reasoner'],
      enabled: true,
      updatedAt: 100
    }
    useCocoApiTokensStore.getState().setTokens([token])

    const agentId = useCocoCodexShellStore
      .getState()
      .addApiTokenAgent(token.id, { defaultModel: 'deepseek-chat' })
    expect(agentId).toBe(buildApiAgentId(token.id))
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe('api:tok-deepseek')

    const visible = getVisibleCocoAgents({
      addedBuiltinAgentIds: [],
      addedApiTokenIds: useCocoCodexShellStore.getState().addedApiTokenIds,
      apiTokens: [token],
      customAgents: []
    })
    expect(visible.map((item) => item.id)).toEqual(['api:tok-deepseek'])

    // api-direct 模型发送校验
    expect(
      validateSelectedModelForSend({
        agentName: token.name,
        dispatchMode: 'api-direct',
        selectedModelId: 'deepseek-chat',
        apiToken: token,
        hasActiveBridge: false
      })
    ).toEqual({ ok: true })
    expect(
      validateSelectedModelForSend({
        agentName: token.name,
        dispatchMode: 'api-direct',
        selectedModelId: 'gpt-missing',
        apiToken: token,
        hasActiveBridge: false
      }).ok
    ).toBe(false)
    expect(
      validateSelectedModelForSend({
        agentName: token.name,
        dispatchMode: 'api-direct',
        selectedModelId: '',
        apiToken: { ...token, defaultModel: '', models: [] },
        hasActiveBridge: false
      }).ok
    ).toBe(false)

    // 移除侧栏 API 代理绝不删除 DPAPI store 里的令牌，且历史会话仍能解析出原名称
    useCocoCodexShellStore.getState().removeAgent('api:tok-deepseek', ['api:tok-deepseek'])
    expect(useCocoCodexShellStore.getState().addedApiTokenIds).toEqual([])
    expect(useCocoApiTokensStore.getState().tokens).toHaveLength(1)
    const resolved = resolveCocoAgentById('api:tok-deepseek', new Map(), [], undefined, [token])
    expect(resolved.name).toBe('DeepSeek 直连')
    const missing = resolveCocoAgentById('api:tok-deleted', new Map(), [], undefined, [])
    expect(missing.name).toBe('API 代理（已移除）')
  })

  it('原位 2 Tab「添加代理」弹窗支持 API 令牌探测模型与加密保存', async () => {
    useCocoApiTokensStore.getState().resetForTests()
    const savedToken = {
      id: 'tok-saved-1',
      name: '中转站 Claude',
      provider: 'anthropic' as const,
      baseUrl: 'https://api.anthropic.com',
      maskedApiKey: 'demo••••9999',
      defaultModel: 'claude-sonnet-4-5',
      models: ['claude-sonnet-4-5'],
      enabled: true,
      updatedAt: 200
    }
    const probeModels = vi.fn().mockResolvedValue({
      ok: true,
      models: ['claude-sonnet-4-5'],
      endpoint: 'https://api.anthropic.com/v1/models'
    })
    const save = vi.fn().mockResolvedValue(savedToken)
    const prevApi = window.api
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: Object.assign({}, prevApi, {
        customApiTokens: {
          list: vi.fn().mockResolvedValue([]),
          save,
          toggle: vi.fn().mockResolvedValue([]),
          delete: vi.fn().mockResolvedValue([]),
          migrateLegacy: vi.fn().mockResolvedValue({
            summaries: [],
            migratedIds: [],
            migratedIndexes: [],
            skipped: []
          }),
          probeModels,
          startChatStream: vi.fn(),
          cancelChatStream: vi.fn(),
          onChatStreamEvent: vi.fn(() => () => {}),
          onTokensChanged: vi.fn(() => () => {})
        }
      })
    })

    try {
      useCocoCodexShellStore.getState().openAddAgentModal('api')
      render(<CocoCustomAgentDialog />)

      fireEvent.click(screen.getByRole('button', { name: 'Anthropic' }))
      fireEvent.change(screen.getByLabelText('代理名称'), { target: { value: '中转站 Claude' } })
      fireEvent.change(screen.getByLabelText('API 令牌（主进程 DPAPI 加密存储）'), {
        target: { value: 'demo-key-placeholder' }
      })
      fireEvent.click(screen.getByRole('button', { name: '测试连接并检测模型' }))

      await waitFor(() => {
        expect(probeModels).toHaveBeenCalledWith({
          provider: 'anthropic',
          baseUrl: 'https://api.anthropic.com',
          apiKey: 'demo-key-placeholder'
        })
        expect(screen.getByText('claude-sonnet-4-5')).toBeTruthy()
      })

      fireEvent.click(screen.getByRole('button', { name: '添加并开始对话' }))
      await waitFor(() => {
        expect(save).toHaveBeenCalled()
        expect(useCocoCodexShellStore.getState().addedApiTokenIds).toContain('tok-saved-1')
        expect(useCocoCodexShellStore.getState().activeAgentId).toBe('api:tok-saved-1')
        expect(useCocoCodexShellStore.getState().customAgentModalOpen).toBe(false)
      })
    } finally {
      Object.defineProperty(window, 'api', { configurable: true, value: prevApi })
    }
  })

  it('Windows 探测到已安装 Gemini 桌面端时将其识别为已安装并可勾选添加，同时排除旧 gemini CLI', async () => {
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
    mockDetectedState.detectedIds = []
    mockDetectedState.isLoading = false

    try {
      render(<CocoOnboardingDetectModal />)

      await waitFor(() => {
        expect(screen.getByTestId(`icon-${GEMINI_DESKTOP_AGENT_ID}`)).toBeTruthy()
        expect(screen.getByRole('button', { name: '添加所选代理（1）' })).toBeTruthy()
      })
      // 旧 gemini CLI 不再出现在可添加内置目录中
      expect(screen.queryByTestId('icon-gemini')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: '添加所选代理（1）' }))
      await waitFor(() => {
        const store = useCocoCodexShellStore.getState()
        expect(store.addedBuiltinAgentIds).toEqual([GEMINI_DESKTOP_AGENT_ID])
        expect(store.onboardingAgentDetectDone).toBe(true)
        expect(store.onboardingDetectModalOpen).toBe(false)
      })
    } finally {
      Object.defineProperty(window, 'api', { configurable: true, value: prevApi })
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: prevUa })
    }
  })

  it('CocoSidebarAgentList 展示老用户轻量「发现新本机代理」卡片，支持一键加入与暂不加入', () => {
    const onAccept = vi.fn()
    const onDismiss = vi.fn()
    const codex = buildBuiltinCocoAgentEntry('codex')
    render(
      <CocoSidebarAgentList
        allAgents={[codex]}
        activeAgentId="codex"
        discoveredAgentIds={['codex', 'claude']}
        onOpenCustomAgent={vi.fn()}
        onOpenDetectModal={vi.fn()}
        onSelectAgent={vi.fn()}
        onRemoveAgent={vi.fn()}
        onAcceptDiscoveredAgents={onAccept}
        onDismissDiscoveredAgents={onDismiss}
      />
    )

    const card = screen.getByTestId('coco-sidebar-discover-card')
    expect(card.textContent).toContain('发现新本机代理')
    expect(card.textContent).toContain('Claude Code')
    expect(card.textContent).not.toContain('Codex')

    fireEvent.click(screen.getByTestId('coco-discover-accept'))
    expect(onAccept).toHaveBeenCalledWith(['claude'])

    fireEvent.click(screen.getByTestId('coco-discover-dismiss'))
    expect(onDismiss).toHaveBeenCalledWith(['claude'])
  })

  it('迟到异步结果绝不覆盖用户手动取消勾选，且 CLI 探测失败时仍展示部分成功检出的 Gemini 桌面端', async () => {
    const prevApi = 'api' in window ? window.api : undefined
    const prevUa = navigator.userAgent
    let resolveLateGemini!: (value: { installed: boolean }) => void
    const lateGeminiPromise = new Promise<{ installed: boolean }>((resolve) => {
      resolveLateGemini = resolve
    })
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: Object.assign({}, prevApi && typeof prevApi === 'object' ? prevApi : {}, {
        geminiDesktop: {
          detectInstalled: vi.fn().mockImplementation(() => lateGeminiPromise)
        }
      })
    })
    mockDetectedState.detectedIds = ['codex']
    mockDetectedState.isLoading = false
    mockDetectedState.detectionFailed = false

    try {
      render(<CocoOnboardingDetectModal />)

      // 用户主动取消勾选已检出的 codex
      const codexCheckbox = screen.getByRole('checkbox', { name: /Codex/ })
      expect(codexCheckbox.getAttribute('aria-checked')).toBe('true')
      fireEvent.click(codexCheckbox)
      expect(codexCheckbox.getAttribute('aria-checked')).toBe('false')

      // Gemini 桌面端探测晚返回：新增勾上 Gemini 桌面端，但绝不把用户刚取消的 Codex 重新勾回
      resolveLateGemini({ installed: true })
      await waitFor(() => {
        expect(screen.getByTestId(`icon-${GEMINI_DESKTOP_AGENT_ID}`)).toBeTruthy()
        expect(screen.getByRole('button', { name: '添加所选代理（1）' })).toBeTruthy()
      })
      expect(screen.getByRole('checkbox', { name: /Codex/ }).getAttribute('aria-checked')).toBe(
        'false'
      )
    } finally {
      cleanup()
    }

    // 场景 2：CLI 探测失败但 Gemini 桌面端探测成功 -> 部分成功兜底展示 Gemini 桌面端 + 提示命令行失败
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: Object.assign({}, prevApi && typeof prevApi === 'object' ? prevApi : {}, {
        geminiDesktop: {
          detectInstalled: vi.fn().mockResolvedValue({ installed: true })
        }
      })
    })
    mockDetectedState.detectedIds = null
    mockDetectedState.isLoading = false
    mockDetectedState.detectionFailed = true

    try {
      render(<CocoOnboardingDetectModal />)
      await waitFor(() => {
        expect(screen.getByTestId(`icon-${GEMINI_DESKTOP_AGENT_ID}`)).toBeTruthy()
        expect(screen.getByText(/命令行工具检测失败/)).toBeTruthy()
      })
    } finally {
      Object.defineProperty(window, 'api', { configurable: true, value: prevApi })
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: prevUa })
    }
  })

  it('R1 回归 #10：CLI 卡住但 Gemini 先成功立即可提交；CLI 先空返回而 Gemini 仍在扫描不误报 0 安装；CLI 6s 独立超时脱离扫描态', async () => {
    const prevApi = 'api' in window ? window.api : undefined
    const prevUa = navigator.userAgent
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    })

    // 场景 A：CLI 永远 loading，但 Gemini 桌面端先返回已安装 -> 立即可勾选并提交，不被 CLI 卡死
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: Object.assign({}, prevApi && typeof prevApi === 'object' ? prevApi : {}, {
        geminiDesktop: {
          detectInstalled: vi.fn().mockResolvedValue({ installed: true })
        }
      })
    })
    mockDetectedState.detectedIds = null
    mockDetectedState.isLoading = true
    mockDetectedState.detectionFailed = false

    try {
      render(<CocoOnboardingDetectModal />)
      await waitFor(() => {
        expect(screen.getByTestId(`icon-${GEMINI_DESKTOP_AGENT_ID}`)).toBeTruthy()
        const submitBtn = screen.getByRole('button', { name: '添加所选代理（1）' })
        expect(submitBtn.hasAttribute('disabled')).toBe(false)
      })
    } finally {
      cleanup()
    }

    // 场景 B：CLI 先空返回（[]），而 Gemini 仍在 pending -> 绝不提前误报「本机暂未检测到」或「检测到 0 个」
    let resolvePendingGemini!: (value: { installed: boolean }) => void
    const pendingGemini = new Promise<{ installed: boolean }>((resolve) => {
      resolvePendingGemini = resolve
    })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: Object.assign({}, prevApi && typeof prevApi === 'object' ? prevApi : {}, {
        geminiDesktop: {
          detectInstalled: vi.fn().mockImplementation(() => pendingGemini)
        }
      })
    })
    mockDetectedState.detectedIds = []
    mockDetectedState.isLoading = false
    mockDetectedState.detectionFailed = false

    try {
      render(<CocoOnboardingDetectModal />)
      expect(screen.queryByText(/检测到 0 个已安装/)).toBeNull()
      expect(screen.queryByText('本机暂未检测到已安装的 AI 命令行工具')).toBeNull()
      expect(screen.getByRole('button', { name: '扫描中…' }).hasAttribute('disabled')).toBe(true)

      resolvePendingGemini({ installed: true })
      await waitFor(() => {
        expect(screen.getByRole('button', { name: '添加所选代理（1）' })).toBeTruthy()
      })
    } finally {
      cleanup()
    }

    // 场景 C：CLI 探测超过 6s 独立超时且无 Gemini 桌面端 -> 脱离扫描态并展示失败可重试
    vi.useFakeTimers()
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: Object.assign({}, prevApi && typeof prevApi === 'object' ? prevApi : {}, {
        geminiDesktop: undefined
      })
    })
    mockDetectedState.detectedIds = null
    mockDetectedState.isLoading = true
    mockDetectedState.detectionFailed = false

    try {
      render(<CocoOnboardingDetectModal />)
      expect(screen.getByRole('button', { name: '扫描中…' }).hasAttribute('disabled')).toBe(true)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6_100)
      })
      expect(screen.getByText('本机代理检测失败')).toBeTruthy()
      expect(screen.getAllByRole('button', { name: '重新检测' }).length).toBeGreaterThanOrEqual(1)
    } finally {
      vi.useRealTimers()
      Object.defineProperty(window, 'api', { configurable: true, value: prevApi })
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: prevUa })
    }
  })
})
