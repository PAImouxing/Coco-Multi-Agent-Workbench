import { afterEach, describe, expect, it, vi } from 'vitest'
import { GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { createGlobalSettingsFixture } from '../../../../shared/settings/global-settings-test-fixture'
import {
  GEMINI_DESKTOP_AGENT_ID,
  LEGACY_DEFAULT_BUILTIN_AGENT_IDS,
  buildBuiltinCocoAgentEntry,
  describeBuiltinCocoAgentProtocol,
  getVisibleCocoAgents,
  listSupportedBuiltinCatalogAgents,
  listSupportedBuiltinTuiAgents,
  resolveCocoAgentById,
  resolveNextActiveAgentAfterRemoval,
  sanitizeAddedBuiltinAgentIds
} from './coco-agent-catalog'
import { MULTI_MODEL_AGENT_OPTIONS } from '../../../../shared/orchestration/multi-model-team-preset'
import {
  mapVaultAgentToCocoAgentId,
  mergeTeamBotAgentOptions,
  pickDefaultTeamRoles,
  resolveSupportedNativeBotAgent,
  resolveTeamCreationPlan
} from './coco-agent-migration'
import {
  persistShellSnapshot,
  resolveInitialShellSliceFromPersisted
} from './coco-codex-shell-persistence'
import { DEFAULT_MODEL_SENTINEL, useCocoCodexShellStore } from './coco-codex-shell-store'
import { restoreBuiltinAgentsToSidebar } from './CocoEmptyAgentStage'
import { useAppStore } from '@/store/index'

const INITIAL_SNAPSHOT = (() => {
  const s = useCocoCodexShellStore.getState()
  return {
    activeAgentId: s.activeAgentId,
    addedBuiltinAgentIds: [...s.addedBuiltinAgentIds],
    removedBuiltinAgentIds: [...s.removedBuiltinAgentIds],
    discoveredBuiltinAgentIds: [...s.discoveredBuiltinAgentIds],
    onboardingAgentDetectDone: s.onboardingAgentDetectDone,
    onboardingDetectModalOpen: s.onboardingDetectModalOpen,
    pendingLegacyDetectedSync: s.pendingLegacyDetectedSync,
    customAgents: [...s.customAgents],
    recentSessions: [...s.recentSessions],
    activeSessionId: s.activeSessionId,
    activeDrawer: s.activeDrawer,
    messagesBySession: { ...s.messagesBySession }
  }
})()

afterEach(() => {
  useCocoCodexShellStore.setState({
    ...INITIAL_SNAPSHOT,
    addedBuiltinAgentIds: [...INITIAL_SNAPSHOT.addedBuiltinAgentIds],
    removedBuiltinAgentIds: [...INITIAL_SNAPSHOT.removedBuiltinAgentIds],
    discoveredBuiltinAgentIds: [...INITIAL_SNAPSHOT.discoveredBuiltinAgentIds],
    customAgents: [...INITIAL_SNAPSHOT.customAgents],
    recentSessions: [...INITIAL_SNAPSHOT.recentSessions],
    messagesBySession: { ...INITIAL_SNAPSHOT.messagesBySession }
  })
})

describe('切片 2：44 内置代理目录、按需展示与老用户平滑迁移', () => {
  it('Windows 平台精确枚举 44 个可探测内置代理，核心 4 项置前且无重复', () => {
    const winAgents = listSupportedBuiltinTuiAgents('win32')
    expect(winAgents).toHaveLength(44)
    expect(new Set(winAgents).size).toBe(44)
    expect(winAgents.slice(0, 4)).toEqual(['claude', 'codex', 'antigravity', 'gemini'])
    expect(winAgents).not.toContain('claude-agent-teams')

    const macAgents = listSupportedBuiltinTuiAgents('darwin')
    expect(macAgents).toHaveLength(45)
    expect(macAgents).toContain('claude-agent-teams')

    expect(describeBuiltinCocoAgentProtocol('codex', true)).toBe('原生 App Server')
    expect(describeBuiltinCocoAgentProtocol('claude', true)).toBe('原生 Control')
    expect(describeBuiltinCocoAgentProtocol('antigravity', true)).toBe('原生 ACP')
    expect(describeBuiltinCocoAgentProtocol('aider', false)).toBe('终端 PTY')
  })

  it('listSupportedBuiltinCatalogAgents 在 Windows 纳入 gemini-desktop 且排除旧 gemini CLI，在 macOS 两者均排除', () => {
    const winCatalog = listSupportedBuiltinCatalogAgents('win32')
    expect(winCatalog).toContain(GEMINI_DESKTOP_AGENT_ID)
    expect(winCatalog).not.toContain('gemini')
    expect(new Set(winCatalog).size).toBe(winCatalog.length)
    expect(winCatalog.indexOf(GEMINI_DESKTOP_AGENT_ID)).toBe(winCatalog.indexOf('antigravity') + 1)

    const macCatalog = listSupportedBuiltinCatalogAgents('darwin')
    expect(macCatalog).not.toContain(GEMINI_DESKTOP_AGENT_ID)
    expect(macCatalog).not.toContain('gemini')
    expect(new Set(macCatalog).size).toBe(macCatalog.length)
  })

  it('侧栏按需展示严格不强塞未添加内置项，并正确处理禁用过滤、自定义合并与脏数据清洗', () => {
    expect(
      getVisibleCocoAgents({ addedBuiltinAgentIds: [], customAgents: [], platform: 'win32' })
    ).toEqual([])

    expect(
      sanitizeAddedBuiltinAgentIds([
        'codex',
        'gemini-web',
        'gemini-desktop',
        'codex',
        'not-a-real-agent',
        '',
        123,
        null,
        'kimi'
      ])
    ).toEqual(['codex', GEMINI_DESKTOP_AGENT_ID, 'kimi'])

    const customEntry = {
      id: 'custom-relay-1',
      name: '私有 CLI',
      kind: 'cli' as const,
      iconKind: 'custom' as const,
      commandOrUrl: 'my-cli',
      builtIn: false,
      defaultModel: DEFAULT_MODEL_SENTINEL
    }
    const visible = getVisibleCocoAgents({
      addedBuiltinAgentIds: ['codex', 'trae', 'claude-agent-teams', 'kimi'],
      customAgents: [customEntry],
      disabledTuiAgents: ['trae'],
      platform: 'win32'
    })
    expect(visible.map((a) => a.id)).toEqual(['codex', 'kimi', 'custom-relay-1'])
  })

  it('老用户迁移状态跨重启持久化存活，未完成探测前修改侧栏退出重启不会丢失迁移机会', () => {
    // 1. 全新干净 Windows 安装
    const fresh = resolveInitialShellSliceFromPersisted({})
    expect(fresh.addedBuiltinAgentIds).toEqual([])
    expect(fresh.onboardingAgentDetectDone).toBe(false)
    expect(fresh.onboardingDetectModalOpen).toBe(true)
    expect(fresh.pendingLegacyDetectedSync).toBe(false)
    expect(fresh.activeAgentId).toBe('')

    // 2. 老用户升级 -> 未等本机探测回来就调宽侧栏触发持久化并退出 -> 二次重启仍保留 pendingLegacyDetectedSync
    const legacy = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      activeAgentId: 'gemini-web',
      recentSessions: [{ id: 's-1', title: '旧会话', agentId: 'opencode', updatedAt: 100 }],
      selectedModelByAgent: { grok: 'grok-4' }
    })
    expect(legacy.onboardingAgentDetectDone).toBe(true)
    expect(legacy.onboardingDetectModalOpen).toBe(false)
    expect(legacy.pendingLegacyDetectedSync).toBe(true)
    expect(legacy.addedBuiltinAgentIds).toEqual([
      ...LEGACY_DEFAULT_BUILTIN_AGENT_IDS.filter((id) => id !== 'gemini'),
      GEMINI_DESKTOP_AGENT_ID,
      'opencode',
      'grok'
    ])
    expect(legacy.activeAgentId).toBe(GEMINI_DESKTOP_AGENT_ID)

    // 模拟在同步完成前触发快照落盘并重启
    let savedJson = ''
    const prevWindow = globalThis.window
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          setItem: (_k: string, val: string) => {
            savedJson = val
          },
          getItem: () => savedJson || null
        }
      }
    })
    try {
      useCocoCodexShellStore.setState({
        ...legacy,
        sidebarWidth: 280
      })
      persistShellSnapshot(useCocoCodexShellStore.getState())
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow })
    }
    const reloaded = resolveInitialShellSliceFromPersisted(JSON.parse(savedJson))
    expect(reloaded.pendingLegacyDetectedSync).toBe(true)
    expect(reloaded.onboardingDetectModalOpen).toBe(false)

    // 3. 新版手动删空全部代理后重启绝不误判回老用户
    const emptyV2 = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      onboardingAgentDetectDone: true,
      addedBuiltinAgentIds: [],
      activeAgentId: ''
    })
    expect(emptyV2.addedBuiltinAgentIds).toEqual([])
    expect(emptyV2.onboardingDetectModalOpen).toBe(false)
    expect(emptyV2.pendingLegacyDetectedSync).toBe(false)
  })

  it('5B-02：无 V2 字段老配置含旧 desktop-bridge 会话升级仅保留单入口 gemini-web；显式 CLI 意图保留只读归属且不造双入口', () => {
    const desktopLegacy = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      activeAgentId: 'gemini',
      recentSessions: [
        {
          id: 's-legacy-bridge',
          title: '旧桥接会话',
          agentId: 'gemini',
          geminiChannel: 'desktop-bridge',
          updatedAt: 100
        }
      ]
    })
    expect(desktopLegacy.addedBuiltinAgentIds).toContain(GEMINI_DESKTOP_AGENT_ID)
    expect(desktopLegacy.addedBuiltinAgentIds).not.toContain('gemini')
    const desktopVisible = getVisibleCocoAgents({
      addedBuiltinAgentIds: desktopLegacy.addedBuiltinAgentIds,
      customAgents: desktopLegacy.customAgents,
      platform: 'win32'
    })
    expect(desktopVisible.some((a) => a.id === GEMINI_DESKTOP_AGENT_ID)).toBe(true)
    expect(desktopVisible.some((a) => a.id === 'gemini')).toBe(false)

    const cliLegacy = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      activeAgentId: 'gemini',
      geminiChannel: 'cli',
      recentSessions: [
        {
          id: 's-legacy-cli',
          title: '旧 CLI 会话',
          agentId: 'gemini',
          geminiChannel: 'cli',
          updatedAt: 200
        }
      ]
    })
    expect(cliLegacy.recentSessions.find((s) => s.id === 's-legacy-cli')?.agentId).toBe('gemini')
    expect(cliLegacy.addedBuiltinAgentIds).toContain('gemini')
    expect(cliLegacy.addedBuiltinAgentIds).not.toContain(GEMINI_DESKTOP_AGENT_ID)
    const cliVisible = getVisibleCocoAgents({
      addedBuiltinAgentIds: cliLegacy.addedBuiltinAgentIds,
      customAgents: cliLegacy.customAgents,
      platform: 'win32'
    })
    expect(
      cliVisible.filter((a) => a.id === 'gemini' || a.id === GEMINI_DESKTOP_AGENT_ID)
    ).toHaveLength(1)
  })

  it('5B-02 回归：首次升级后本机探测返回 gemini + gemini-web 不恢复双入口且二次重启仍为单入口，显式 CLI 意图保留归属', () => {
    const legacyBridge = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      activeAgentId: 'gemini',
      recentSessions: [
        {
          id: 's-legacy-bridge-sync',
          title: '旧桥接会话',
          agentId: 'gemini',
          geminiChannel: 'desktop-bridge',
          updatedAt: 100
        }
      ]
    })
    expect(legacyBridge.pendingLegacyDetectedSync).toBe(true)

    let savedJson = ''
    const prevWindow = globalThis.window
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          setItem: (_k: string, val: string) => {
            savedJson = val
          },
          getItem: () => savedJson || null
        }
      }
    })
    try {
      useCocoCodexShellStore.setState({ ...legacyBridge })
      useCocoCodexShellStore
        .getState()
        .syncLegacyDetectedAgents(['gemini', GEMINI_DESKTOP_AGENT_ID, 'opencode'])

      const afterSync = useCocoCodexShellStore.getState()
      expect(afterSync.addedBuiltinAgentIds).toContain(GEMINI_DESKTOP_AGENT_ID)
      expect(afterSync.addedBuiltinAgentIds).toContain('opencode')
      expect(afterSync.addedBuiltinAgentIds).not.toContain('gemini')
      expect(afterSync.pendingLegacyDetectedSync).toBe(false)

      const visibleAfterSync = getVisibleCocoAgents({
        addedBuiltinAgentIds: afterSync.addedBuiltinAgentIds,
        customAgents: afterSync.customAgents,
        platform: 'win32'
      })
      const geminiEntriesAfterSync = visibleAfterSync.filter(
        (a) => a.id === 'gemini' || a.id === GEMINI_DESKTOP_AGENT_ID
      )
      expect(geminiEntriesAfterSync.map((a) => a.id)).toEqual([GEMINI_DESKTOP_AGENT_ID])

      expect(savedJson.length).toBeGreaterThan(0)
      const secondRestart = resolveInitialShellSliceFromPersisted(JSON.parse(savedJson))
      expect(secondRestart.addedBuiltinAgentIds).toContain(GEMINI_DESKTOP_AGENT_ID)
      expect(secondRestart.addedBuiltinAgentIds).toContain('opencode')
      expect(secondRestart.addedBuiltinAgentIds).not.toContain('gemini')
      expect(secondRestart.pendingLegacyDetectedSync).toBe(false)
      const visibleAfterRestart = getVisibleCocoAgents({
        addedBuiltinAgentIds: secondRestart.addedBuiltinAgentIds,
        customAgents: secondRestart.customAgents,
        platform: 'win32'
      })
      expect(
        visibleAfterRestart
          .filter((a) => a.id === 'gemini' || a.id === GEMINI_DESKTOP_AGENT_ID)
          .map((a) => a.id)
      ).toEqual([GEMINI_DESKTOP_AGENT_ID])

      // 显式 CLI 意图场景：自动探测同步保留旧 CLI 历史归属不变
      const legacyCli = resolveInitialShellSliceFromPersisted({
        shellEnabled: true,
        activeAgentId: 'gemini',
        geminiChannel: 'cli',
        recentSessions: [
          {
            id: 's-legacy-cli-sync',
            title: '旧 CLI 会话',
            agentId: 'gemini',
            geminiChannel: 'cli',
            updatedAt: 200
          }
        ]
      })
      useCocoCodexShellStore.setState({ ...legacyCli })
      useCocoCodexShellStore
        .getState()
        .syncLegacyDetectedAgents(['gemini', GEMINI_DESKTOP_AGENT_ID, 'opencode'])
      const afterCliSync = useCocoCodexShellStore.getState()
      expect(afterCliSync.addedBuiltinAgentIds).toContain('gemini')
      expect(afterCliSync.addedBuiltinAgentIds).toContain('opencode')
      expect(afterCliSync.pendingLegacyDetectedSync).toBe(false)
      expect(afterCliSync.recentSessions.find((s) => s.id === 's-legacy-cli-sync')?.agentId).toBe(
        'gemini'
      )
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow })
    }
  })

  it('5B-02 回归：普通老用户（activeAgentId=codex、无 Gemini 历史）首次升级自动探测后仅保留单入口 gemini-web，且持久化与二次重启零双入口', () => {
    const ordinaryLegacy = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      activeAgentId: 'codex',
      recentSessions: []
    })
    expect(ordinaryLegacy.pendingLegacyDetectedSync).toBe(true)
    expect(ordinaryLegacy.activeAgentId).toBe('codex')
    expect(ordinaryLegacy.addedBuiltinAgentIds).toContain('gemini')

    let savedJson = ''
    const prevWindow = globalThis.window
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          setItem: (_k: string, val: string) => {
            savedJson = val
          },
          getItem: () => savedJson || null
        }
      }
    })
    try {
      useCocoCodexShellStore.setState({ ...ordinaryLegacy })
      useCocoCodexShellStore
        .getState()
        .syncLegacyDetectedAgents(['gemini', GEMINI_DESKTOP_AGENT_ID, 'opencode'])

      const afterSync = useCocoCodexShellStore.getState()
      expect(afterSync.addedBuiltinAgentIds).toContain(GEMINI_DESKTOP_AGENT_ID)
      expect(afterSync.addedBuiltinAgentIds).toContain('opencode')
      expect(afterSync.addedBuiltinAgentIds).toContain('claude')
      expect(afterSync.addedBuiltinAgentIds).toContain('codex')
      expect(afterSync.addedBuiltinAgentIds).toContain('antigravity')
      expect(afterSync.addedBuiltinAgentIds).not.toContain('gemini')
      expect(afterSync.activeAgentId).toBe('codex')
      expect(afterSync.pendingLegacyDetectedSync).toBe(false)

      const visibleAfterSync = getVisibleCocoAgents({
        addedBuiltinAgentIds: afterSync.addedBuiltinAgentIds,
        customAgents: afterSync.customAgents,
        platform: 'win32'
      })
      expect(
        visibleAfterSync
          .filter((a) => a.id === 'gemini' || a.id === GEMINI_DESKTOP_AGENT_ID)
          .map((a) => a.id)
      ).toEqual([GEMINI_DESKTOP_AGENT_ID])

      expect(savedJson.length).toBeGreaterThan(0)
      const persisted: {
        addedBuiltinAgentIds?: string[]
        activeAgentId?: string
      } = JSON.parse(savedJson)
      expect(persisted.addedBuiltinAgentIds).toContain(GEMINI_DESKTOP_AGENT_ID)
      expect(persisted.addedBuiltinAgentIds).not.toContain('gemini')
      expect(persisted.activeAgentId).toBe('codex')

      const secondRestart = resolveInitialShellSliceFromPersisted(JSON.parse(savedJson))
      expect(secondRestart.addedBuiltinAgentIds).toContain(GEMINI_DESKTOP_AGENT_ID)
      expect(secondRestart.addedBuiltinAgentIds).toContain('opencode')
      expect(secondRestart.addedBuiltinAgentIds).not.toContain('gemini')
      expect(secondRestart.activeAgentId).toBe('codex')
      expect(secondRestart.pendingLegacyDetectedSync).toBe(false)

      const visibleAfterRestart = getVisibleCocoAgents({
        addedBuiltinAgentIds: secondRestart.addedBuiltinAgentIds,
        customAgents: secondRestart.customAgents,
        platform: 'win32'
      })
      expect(
        visibleAfterRestart
          .filter((a) => a.id === 'gemini' || a.id === GEMINI_DESKTOP_AGENT_ID)
          .map((a) => a.id)
      ).toEqual([GEMINI_DESKTOP_AGENT_ID])

      // 若老用户原 activeAgentId 为 'gemini' 且无活跃会话/无显式 CLI 意图，平滑迁移到 gemini-web
      const legacyActiveGemini = resolveInitialShellSliceFromPersisted({
        shellEnabled: true,
        activeAgentId: 'gemini',
        recentSessions: []
      })
      useCocoCodexShellStore.setState({ ...legacyActiveGemini })
      useCocoCodexShellStore
        .getState()
        .syncLegacyDetectedAgents(['gemini', GEMINI_DESKTOP_AGENT_ID])
      const afterActiveSwitch = useCocoCodexShellStore.getState()
      expect(afterActiveSwitch.addedBuiltinAgentIds).toContain(GEMINI_DESKTOP_AGENT_ID)
      expect(afterActiveSwitch.addedBuiltinAgentIds).not.toContain('gemini')
      expect(afterActiveSwitch.activeAgentId).toBe(GEMINI_DESKTOP_AGENT_ID)

      // 显式 CLI 历史归属不受影响
      const explicitCli = resolveInitialShellSliceFromPersisted({
        shellEnabled: true,
        activeAgentId: 'gemini',
        geminiChannel: 'cli',
        recentSessions: [
          {
            id: 's-ordinary-cli-keep',
            title: '显式 CLI 历史',
            agentId: 'gemini',
            geminiChannel: 'cli',
            updatedAt: 300
          }
        ]
      })
      useCocoCodexShellStore.setState({ ...explicitCli })
      useCocoCodexShellStore
        .getState()
        .syncLegacyDetectedAgents(['gemini', GEMINI_DESKTOP_AGENT_ID, 'opencode'])
      const afterExplicitCli = useCocoCodexShellStore.getState()
      expect(afterExplicitCli.addedBuiltinAgentIds).toContain('gemini')
      expect(afterExplicitCli.activeAgentId).toBe('gemini')
      expect(
        afterExplicitCli.recentSessions.find((s) => s.id === 's-ordinary-cli-keep')?.agentId
      ).toBe('gemini')
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow })
    }
  })

  it('老用户升级一次同步已检测 TUI 代理，且若用户先手动移除则绝不诈尸复活', () => {
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['claude', 'codex', 'antigravity', 'gemini'],
      activeAgentId: 'codex',
      onboardingAgentDetectDone: true,
      onboardingDetectModalOpen: false,
      pendingLegacyDetectedSync: true
    })
    useCocoCodexShellStore.getState().syncLegacyDetectedAgents(['claude', 'kimi', 'trae'], ['trae'])
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual([
      'claude',
      'codex',
      'antigravity',
      'gemini',
      'kimi'
    ])
    expect(useCocoCodexShellStore.getState().pendingLegacyDetectedSync).toBe(false)

    // 反例（防诈尸）：手动删除 claude 后同步不再复活
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['claude', 'codex'],
      activeAgentId: 'codex',
      onboardingAgentDetectDone: true,
      onboardingDetectModalOpen: false,
      pendingLegacyDetectedSync: true
    })
    useCocoCodexShellStore.getState().removeAgent('claude', ['claude', 'codex'])
    expect(useCocoCodexShellStore.getState().pendingLegacyDetectedSync).toBe(false)

    useCocoCodexShellStore.getState().syncLegacyDetectedAgents(['claude', 'kimi'], [])
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual(['codex'])
  })

  it('已移除代理的历史会话在重启、新增自定义代理与切换原始 Vault 预览时均绝不错绑错误代理', () => {
    const restarted = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      onboardingAgentDetectDone: true,
      addedBuiltinAgentIds: ['codex'],
      activeAgentId: 'gemini',
      activeSessionId: 'session-gemini-1',
      recentSessions: [
        { id: 'session-gemini-1', title: 'Gemini 历史', agentId: 'gemini', updatedAt: 200 }
      ]
    })
    expect(restarted.activeSessionId).toBe('session-gemini-1')
    expect(restarted.activeAgentId).toBe('gemini')

    // 运行中：在已移除代理的历史会话下新增自定义代理，必须清掉旧会话避免挂上新代理 Composer
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['codex'],
      activeAgentId: 'gemini',
      activeSessionId: 'session-gemini-1',
      activeDrawer: 'diff',
      recentSessions: [
        { id: 'session-gemini-1', title: 'Gemini 历史', agentId: 'gemini', updatedAt: 200 }
      ]
    })
    const created = useCocoCodexShellStore.getState().addCustomAgent({
      name: '私有工具',
      kind: 'cli',
      commandOrUrl: 'my-tool'
    })
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe(created.id)
    expect(useCocoCodexShellStore.getState().activeSessionId).toBeNull()
    expect(useCocoCodexShellStore.getState().activeDrawer).toBeNull()

    // 运行中：打开原始 Vault 预览（不在 recentSessions 中）后切到其他代理，必须清掉旧预览
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['codex'],
      activeAgentId: 'claude',
      activeSessionId: 'vault:claude:raw-preview-1',
      recentSessions: []
    })
    useCocoCodexShellStore.getState().setActiveAgentId('codex')
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe('codex')
    expect(useCocoCodexShellStore.getState().activeSessionId).toBeNull()

    // 同代理从恢复条加回侧栏时，保留原始 Vault 预览原地恢复
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['codex'],
      activeAgentId: 'claude',
      activeSessionId: 'vault:claude:raw-preview-1',
      recentSessions: []
    })
    useCocoCodexShellStore.getState().addBuiltinAgents(['claude'], { activateFirst: true })
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe('claude')
    expect(useCocoCodexShellStore.getState().activeSessionId).toBe('vault:claude:raw-preview-1')
  })

  it('外部 Vault 映射保留合法非核心 TUI 代理与未知只读身份，不再强制回退 claude', () => {
    expect(mapVaultAgentToCocoAgentId('opencode')).toBe('opencode')
    expect(mapVaultAgentToCocoAgentId('kimi')).toBe('kimi')
    expect(mapVaultAgentToCocoAgentId('cursor')).toBe('cursor')
    expect(mapVaultAgentToCocoAgentId('codex')).toBe('codex')
    expect(mapVaultAgentToCocoAgentId('claude-code')).toBe('claude')
    expect(mapVaultAgentToCocoAgentId('my-local-agent')).toBe('my-local-agent')
    expect(mapVaultAgentToCocoAgentId('')).toBe('unknown')
  })
})

describe('切片 2：删除代理智能回退、禁用恢复与全端团队联动不变量', () => {
  it('删除代理按可见顺序智能回退，绝不选中隐藏禁用代理，也绝不硬编码回退 claude', () => {
    expect(
      resolveNextActiveAgentAfterRemoval({
        removedId: 'codex',
        currentActiveAgentId: 'codex',
        orderedVisibleIds: ['codex', 'antigravity', 'gemini']
      })
    ).toBe('antigravity')

    expect(
      resolveNextActiveAgentAfterRemoval({
        removedId: 'gemini',
        currentActiveAgentId: 'gemini',
        orderedVisibleIds: ['codex', 'antigravity', 'gemini']
      })
    ).toBe('antigravity')

    expect(
      resolveNextActiveAgentAfterRemoval({
        removedId: 'codex',
        currentActiveAgentId: 'codex',
        orderedVisibleIds: ['codex']
      })
    ).toBe('')

    // 反例：配置里含被禁用的 claude，但侧栏可见顺序仅 ['codex', 'gemini']，删末项 gemini 必须回退 codex 而非 claude
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: ['codex', 'gemini', 'claude'],
      customAgents: [],
      activeAgentId: 'gemini',
      onboardingAgentDetectDone: true,
      onboardingDetectModalOpen: false,
      pendingLegacyDetectedSync: false
    })
    const nextAfterHidden = useCocoCodexShellStore
      .getState()
      .removeAgent('gemini', ['codex', 'gemini'])
    expect(nextAfterHidden).toBe('codex')
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe('codex')
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual(['codex', 'claude'])
  })

  it('恢复已添加但被禁用的代理时必须先成功更新设置，失败时绝不假报成功', async () => {
    const prevSettings = useAppStore.getState().settings
    const prevUpdate = useAppStore.getState().updateSettings
    try {
      // 反例：updateSettings 抛错 -> 返回 ok: false
      const failingUpdate = vi.fn().mockRejectedValue(new Error('disk error'))
      useAppStore.setState({
        settings: createGlobalSettingsFixture({ disabledTuiAgents: ['codex'] }),
        updateSettings: failingUpdate
      })
      useCocoCodexShellStore.setState({
        addedBuiltinAgentIds: ['codex'],
        activeAgentId: ''
      })
      const failRes = await restoreBuiltinAgentsToSidebar(['codex'], { activateFirst: true })
      expect(failRes.ok).toBe(false)

      // 正例：updateSettings 成功移除禁用 -> 真实可见且激活 codex
      const okUpdate = vi
        .fn()
        .mockImplementation(async (patch: { disabledTuiAgents?: 'codex'[] }) => {
          const cur = useAppStore.getState().settings ?? createGlobalSettingsFixture()
          useAppStore.setState({
            settings: { ...cur, ...patch }
          })
        })
      useAppStore.setState({ updateSettings: okUpdate })
      const okRes = await restoreBuiltinAgentsToSidebar(['codex'], { activateFirst: true })
      expect(okRes.ok).toBe(true)
      expect(okRes.visibleIds).toEqual(['codex'])
      expect(useCocoCodexShellStore.getState().activeAgentId).toBe('codex')
    } finally {
      useAppStore.setState({ settings: prevSettings, updateSettings: prevUpdate })
    }
  })

  it('团队默认角色与 Bot 下拉严格校验原生支持能力，零代理反例返回 null 绝不硬造 3 角色', () => {
    // 1. 真正空集合反例 -> 返回 null
    expect(pickDefaultTeamRoles({ visibleAgents: [], detectedIds: [] })).toBeNull()

    // 2. 仅添加不受原生房间支持的 custom-1 -> 返回 null，下拉也不混入 custom-1
    const unsupportedCustom = {
      id: 'custom-1',
      name: '私有脚本',
      kind: 'cli' as const,
      iconKind: 'custom' as const,
      commandOrUrl: 'my-private-tool',
      builtIn: false,
      defaultModel: DEFAULT_MODEL_SENTINEL
    }
    expect(resolveSupportedNativeBotAgent(unsupportedCustom)).toBeNull()
    expect(pickDefaultTeamRoles({ visibleAgents: [unsupportedCustom], detectedIds: [] })).toBeNull()
    const mergedOpts = mergeTeamBotAgentOptions(MULTI_MODEL_AGENT_OPTIONS, [
      unsupportedCustom,
      buildBuiltinCocoAgentEntry('kimi')
    ])
    expect(mergedOpts.map((o) => o.id)).not.toContain('gemini')
    expect(mergedOpts.map((o) => o.id)).not.toContain('custom-1')
    expect(mergedOpts.map((o) => o.id)).toEqual(
      expect.arrayContaining(['claude', 'codex', 'antigravity', 'kimi'])
    )

    // 3. 可映射到原生支持引擎的自定义 CLI -> 解析为真实支持 ID
    const mappedCustom = {
      ...unsupportedCustom,
      id: 'custom-2',
      commandOrUrl: 'codex --fast'
    }
    expect(resolveSupportedNativeBotAgent(mappedCustom)).toBe('codex')

    // 4. 老用户侧栏保留 4 旧代理但本机实测 0 CLI / 失败 / 扫描中 -> 绝不创建不可执行团队
    const legacyFour = LEGACY_DEFAULT_BUILTIN_AGENT_IDS.map((id) => buildBuiltinCocoAgentEntry(id))
    expect(
      pickDefaultTeamRoles({
        visibleAgents: legacyFour,
        detectedIds: [],
        probeState: 'successful'
      })
    ).toBeNull()
    const zeroCliPlan = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      nativeOutcome: { ids: [], state: 'successful' }
    })
    expect(zeroCliPlan.ok).toBe(false)
    if (!zeroCliPlan.ok) {
      expect(zeroCliPlan.shouldOpenDetectModal).toBe(true)
    }
    const failedPlan = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      nativeOutcome: { ids: [], state: 'failed' }
    })
    expect(failedPlan.ok).toBe(false)
    if (!failedPlan.ok) {
      expect(failedPlan.shouldOpenDetectModal).toBe(true)
      expect(failedPlan.notice).toContain('失败')
    }
    const pendingPlan = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      nativeOutcome: { ids: null, state: 'pending' }
    })
    expect(pendingPlan.ok).toBe(false)
    if (!pendingPlan.ok) {
      expect(pendingPlan.shouldOpenDetectModal).toBe(false)
    }
    const onlyCodexPlan = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      activeOutcome: { ids: ['codex'], state: 'successful' },
      nativeOutcome: { ids: null, state: 'pending' }
    })
    expect(onlyCodexPlan.ok).toBe(true)
    if (onlyCodexPlan.ok) {
      expect(new Set(Object.values(onlyCodexPlan.roles))).toEqual(new Set(['codex']))
    }

    // 4b. 双上下文混合态四组真值表（成功零 CLI + 扫描中/失败，绝不误判为全部探测完成）
    const mixSuccessZeroAndPending = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      activeOutcome: { ids: [], state: 'successful' },
      nativeOutcome: { ids: null, state: 'pending' }
    })
    expect(mixSuccessZeroAndPending).toEqual({
      ok: false,
      shouldOpenDetectModal: false,
      notice: '正在检测本机可用代理，请稍后再试'
    })

    const mixPendingAndSuccessZero = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      activeOutcome: { ids: null, state: 'pending' },
      nativeOutcome: { ids: [], state: 'successful' }
    })
    expect(mixPendingAndSuccessZero).toEqual({
      ok: false,
      shouldOpenDetectModal: false,
      notice: '正在检测本机可用代理，请稍后再试'
    })

    const mixSuccessZeroAndFailed = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      activeOutcome: { ids: [], state: 'successful' },
      nativeOutcome: { ids: [], state: 'failed' }
    })
    expect(mixSuccessZeroAndFailed).toEqual({
      ok: false,
      shouldOpenDetectModal: true,
      notice: '本机代理检测失败，请重新检测后再建群'
    })

    const mixFailedAndSuccessZero = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      activeOutcome: { ids: [], state: 'failed' },
      nativeOutcome: { ids: [], state: 'successful' }
    })
    expect(mixFailedAndSuccessZero).toEqual({
      ok: false,
      shouldOpenDetectModal: true,
      notice: '本机代理检测失败，请重新检测后再建群'
    })

    const bothSuccessZero = resolveTeamCreationPlan({
      visibleAgents: legacyFour,
      activeOutcome: { ids: [], state: 'successful' },
      nativeOutcome: { ids: [], state: 'successful' }
    })
    expect(bothSuccessZero).toEqual({
      ok: false,
      shouldOpenDetectModal: true,
      notice: '当前本机暂无可用的协作代理，请先检测并安装后再建群'
    })

    // 5. 非原生 BOT_AGENTS 代理（如 gemini）会被过滤；仅装 codex + antigravity 时不硬绑 claude
    expect(
      pickDefaultTeamRoles({
        visibleAgents: [buildBuiltinCocoAgentEntry('gemini')],
        detectedIds: ['gemini']
      })
    ).toBeNull()
    const roles = pickDefaultTeamRoles({
      visibleAgents: [
        buildBuiltinCocoAgentEntry('codex'),
        buildBuiltinCocoAgentEntry('antigravity')
      ],
      detectedIds: ['codex', 'antigravity']
    })
    expect(roles).not.toBeNull()
    expect(new Set(Object.values(roles!))).toEqual(new Set(['codex', 'antigravity']))

    // 6. 历史解析安全兜底
    expect(resolveCocoAgentById('claude', new Map()).name).toBe('Claude Code')
    expect(resolveCocoAgentById('', new Map()).name).toBe('未添加代理')
  })

  it('首启恢复勾选窗且老用户增量发现正常：新装保持勾选窗不静默挂入；老用户侧栏轻提示并永久记住主动移除/暂不加入', () => {
    // 1. 新装干净 Windows 未检测到任何工具 -> 保持引导弹窗不强塞
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: [],
      removedBuiltinAgentIds: [],
      discoveredBuiltinAgentIds: [],
      addedApiTokenIds: [],
      customAgents: [],
      activeAgentId: '',
      onboardingAgentDetectDone: false,
      onboardingDetectModalOpen: true,
      pendingLegacyDetectedSync: false
    })
    expect(useCocoCodexShellStore.getState().reconcileAutoDetectedAgents([], [], 'win32')).toEqual(
      []
    )
    expect(useCocoCodexShellStore.getState().onboardingDetectModalOpen).toBe(true)

    // 2. 新装本机已装 codex + gemini-desktop -> 不再静默挂入，保持勾选窗待用户确认
    const autoAdded = useCocoCodexShellStore
      .getState()
      .reconcileAutoDetectedAgents(['codex', 'gemini', GEMINI_DESKTOP_AGENT_ID], [], 'win32')
    expect(autoAdded).toEqual([])
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual([])
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(false)
    expect(useCocoCodexShellStore.getState().onboardingDetectModalOpen).toBe(true)

    // 用户在勾选窗中确认添加 codex + gemini-desktop
    useCocoCodexShellStore.getState().addBuiltinAgents(['codex', GEMINI_DESKTOP_AGENT_ID])
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual([
      'codex',
      GEMINI_DESKTOP_AGENT_ID
    ])
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(true)
    expect(useCocoCodexShellStore.getState().onboardingDetectModalOpen).toBe(false)

    // 3. 老用户主动移除 gemini-desktop -> 记入 removedBuiltinAgentIds，后续自动扫描绝不弹回
    useCocoCodexShellStore
      .getState()
      .removeAgent(GEMINI_DESKTOP_AGENT_ID, ['codex', GEMINI_DESKTOP_AGENT_ID])
    expect(useCocoCodexShellStore.getState().removedBuiltinAgentIds).toContain(
      GEMINI_DESKTOP_AGENT_ID
    )
    const discoveredAfterRemove = useCocoCodexShellStore
      .getState()
      .reconcileAutoDetectedAgents(['codex', 'claude', GEMINI_DESKTOP_AGENT_ID], [], 'win32')
    expect(discoveredAfterRemove).toEqual(['claude'])
    expect(useCocoCodexShellStore.getState().discoveredBuiltinAgentIds).toEqual(['claude'])
    // 不强塞进侧栏
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual(['codex'])

    // 4. 点「暂不加入」后记入 removedBuiltinAgentIds 且持久化，重启后不再弹回
    useCocoCodexShellStore.getState().dismissDiscoveredBuiltinAgents(['claude'])
    expect(useCocoCodexShellStore.getState().discoveredBuiltinAgentIds).toEqual([])
    expect(useCocoCodexShellStore.getState().removedBuiltinAgentIds).toEqual([
      GEMINI_DESKTOP_AGENT_ID,
      'claude'
    ])
    expect(
      useCocoCodexShellStore
        .getState()
        .reconcileAutoDetectedAgents(['codex', 'claude', GEMINI_DESKTOP_AGENT_ID], [], 'win32')
    ).toEqual([])

    const persistedReload = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      onboardingAgentDetectDone: true,
      addedBuiltinAgentIds: ['codex'],
      removedBuiltinAgentIds: [GEMINI_DESKTOP_AGENT_ID, 'claude', 'codex']
    })
    // removedBuiltinAgentIds 自动清洗并与 addedBuiltinAgentIds 保持互斥
    expect(persistedReload.removedBuiltinAgentIds).toEqual([GEMINI_DESKTOP_AGENT_ID, 'claude'])

    // 5. 手动加回 claude 后，自动从 removedBuiltinAgentIds 中剔除
    useCocoCodexShellStore.getState().addBuiltinAgents(['claude'])
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toContain('claude')
    expect(useCocoCodexShellStore.getState().removedBuiltinAgentIds).not.toContain('claude')
  })

  it('老配置保留 geminiChannel=cli 且已授权桌面端时，主动移除 gemini-desktop 经连续重启仍保持移除，且历史消息不丢、手动恢复可清标记', () => {
    const legacyPersisted = {
      shellEnabled: true,
      geminiChannel: 'cli' as const,
      geminiDesktopBridgeConsent: {
        accepted: true,
        acceptedAt: 1700000000000,
        version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
      },
      addedBuiltinAgentIds: ['gemini'],
      removedBuiltinAgentIds: [GEMINI_DESKTOP_AGENT_ID],
      onboardingAgentDetectDone: true,
      activeAgentId: 'gemini',
      recentSessions: [
        {
          id: 'sess-legacy-desktop',
          title: '桌面端老对话',
          agentId: 'gemini',
          geminiChannel: 'desktop-bridge' as const,
          geminiAccountRef: 'desktop-bridge:local',
          updatedAt: 1700000001000
        }
      ],
      messagesBySession: {
        'sess-legacy-desktop': [
          {
            id: 'm1',
            role: 'user' as const,
            content: '历史问题',
            agentId: 'gemini',
            model: 'default',
            createdAt: 1700000001000
          }
        ]
      }
    }

    // 第 1 次重启：保留历史会话迁移，但绝不把已主动移除的 gemini-desktop 塞回侧栏
    const restart1 = resolveInitialShellSliceFromPersisted(legacyPersisted)
    expect(restart1.addedBuiltinAgentIds).toEqual(['gemini'])
    expect(restart1.removedBuiltinAgentIds).toEqual([GEMINI_DESKTOP_AGENT_ID])
    expect(restart1.recentSessions[0]?.agentId).toBe(GEMINI_DESKTOP_AGENT_ID)
    expect(restart1.messagesBySession['sess-legacy-desktop']?.[0]?.agentId).toBe(
      GEMINI_DESKTOP_AGENT_ID
    )

    // 第 2 次连续重启（基于第 1 次持久化后的形态）：仍保持移除状态
    const restart2 = resolveInitialShellSliceFromPersisted({
      ...legacyPersisted,
      addedBuiltinAgentIds: restart1.addedBuiltinAgentIds,
      removedBuiltinAgentIds: restart1.removedBuiltinAgentIds,
      recentSessions: restart1.recentSessions,
      messagesBySession: restart1.messagesBySession,
      activeAgentId: restart1.activeAgentId
    })
    expect(restart2.addedBuiltinAgentIds).toEqual(['gemini'])
    expect(restart2.removedBuiltinAgentIds).toEqual([GEMINI_DESKTOP_AGENT_ID])

    // 用户显式手动加回 gemini-desktop 后，清除移除标记且重启不再被挡回
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: restart2.addedBuiltinAgentIds,
      removedBuiltinAgentIds: restart2.removedBuiltinAgentIds,
      onboardingAgentDetectDone: true
    })
    useCocoCodexShellStore.getState().addBuiltinAgents([GEMINI_DESKTOP_AGENT_ID])
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toContain(
      GEMINI_DESKTOP_AGENT_ID
    )
    expect(useCocoCodexShellStore.getState().removedBuiltinAgentIds).not.toContain(
      GEMINI_DESKTOP_AGENT_ID
    )
  })
})
