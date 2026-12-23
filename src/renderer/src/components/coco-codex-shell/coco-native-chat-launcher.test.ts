import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLocalRuntimeCapabilitiesForTests } from '@/runtime/hosts/capabilities/local-runtime-capabilities'
import {
  forgetHostStructuredAgents,
  readHostStructuredAgentsForRuntime
} from '@/runtime/native-chat/agent-catalogs/host-structured-agents'
import type * as HostStructuredAgentsModule from '@/runtime/native-chat/agent-catalogs/host-structured-agents'

const hostStructuredAgentsMock = vi.hoisted<{
  agents: readonly { agent: string }[] | undefined
}>(() => ({
  agents: undefined
}))

vi.mock('@/runtime/native-chat/agent-catalogs/host-structured-agents', async (importOriginal) => {
  const actual = await importOriginal<typeof HostStructuredAgentsModule>()
  return {
    ...actual,
    readHostStructuredAgentsForRuntime: (
      ...args: Parameters<typeof actual.readHostStructuredAgentsForRuntime>
    ) => hostStructuredAgentsMock.agents ?? actual.readHostStructuredAgentsForRuntime(...args)
  }
})

type MockTab = {
  id: string
  contentType: string
  agentSessionAgent?: string
  entityId?: string
}

const mockStoreState: {
  unifiedTabsByWorktree: Record<string, MockTab[]>
  settings: { agentDefaultSurface: 'chat' | 'terminal' }
  listeners: Set<(state: { unifiedTabsByWorktree: Record<string, MockTab[]> }) => void>
} = {
  unifiedTabsByWorktree: {},
  settings: { agentDefaultSurface: 'terminal' },
  listeners: new Set()
}

const launchAgentInNewTabWithOutcomeMock = vi.fn()
const reportTabOpenedMock = vi.fn()
const reportCreateDispatchedMock = vi.fn()

vi.mock('@/lib/agent-session/structured-agent-timing-client', () => ({
  reportStructuredAgentTabOpened: (...args: unknown[]) => reportTabOpenedMock(...args),
  reportStructuredAgentCreateDispatched: (...args: unknown[]) =>
    reportCreateDispatchedMock(...args),
  reportStructuredAgentSendClicked: vi.fn(() => 't-000000000001')
}))

vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab', () => ({
  launchAgentInNewTabWithOutcome: (...args: unknown[]) =>
    launchAgentInNewTabWithOutcomeMock(...args)
}))

vi.mock('@/components/native-chat/composer/focus/native-chat-composer-focus-intent', () => ({
  captureNativeChatComposerFocusIntent: () => ({ kind: 'none' })
}))

vi.mock('@/store/index', () => ({
  useAppStore: {
    getState: () => ({
      unifiedTabsByWorktree: mockStoreState.unifiedTabsByWorktree,
      settings: mockStoreState.settings
    }),
    subscribe: (
      listener: (state: { unifiedTabsByWorktree: Record<string, MockTab[]> }) => void
    ) => {
      mockStoreState.listeners.add(listener)
      return () => {
        mockStoreState.listeners.delete(listener)
      }
    }
  }
}))

import {
  buildStructuredLaunchOptions,
  dispatchCustomCliPtyInput,
  formatPromptWithAttachments,
  isStructuredChatCapableAgent,
  launchStructuredChatForCoco,
  normalizeValidHttpUrl,
  resolveAttachedFileEntry,
  resolveTuiAgentForCocoEntry
} from './coco-native-chat-launcher'
import { resolveCocoPromptDispatchMode } from './use-coco-shell-execution'
import { getVisibleCocoAgents } from './coco-agent-catalog'
import { resolveInitialShellSliceFromPersisted } from './coco-codex-shell-persistence'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { useSessionDrafts } from './coco-composer-session'
import { createSendDraftRestorer } from './use-coco-chat-send'
import {
  BUILTIN_COCO_AGENTS,
  DEFAULT_MODEL_SENTINEL,
  sanitizePersistedCustomAgents,
  type CocoAgentEntry
} from './coco-codex-shell-types'

describe('coco-native-chat-launcher invariants', () => {
  it('omits model when default sentinel is selected and maps effort & permissionMode', () => {
    expect(
      buildStructuredLaunchOptions({
        modelId: DEFAULT_MODEL_SENTINEL,
        thinkingLevel: '高',
        permissionMode: 'auto'
      })
    ).toEqual({ effort: 'high', permissionMode: 'auto' })

    expect(
      buildStructuredLaunchOptions({
        modelId: 'claude-sonnet-4-5',
        thinkingLevel: '低',
        permissionMode: 'approve'
      })
    ).toEqual({
      model: 'claude-sonnet-4-5',
      effort: 'low',
      permissionMode: 'ask'
    })
  })

  it('resolves built-in and custom CLI agents to native TuiAgent and excludes web agents', () => {
    expect(resolveTuiAgentForCocoEntry(BUILTIN_COCO_AGENTS[0])).toBe('claude')
    expect(resolveTuiAgentForCocoEntry(BUILTIN_COCO_AGENTS[1])).toBe('codex')
    expect(resolveTuiAgentForCocoEntry(BUILTIN_COCO_AGENTS[2])).toBe('antigravity')
    expect(resolveTuiAgentForCocoEntry(BUILTIN_COCO_AGENTS[3])).toBe('gemini')

    const customKimi: CocoAgentEntry = {
      id: 'custom-1',
      name: 'Kimi',
      kind: 'cli',
      iconKind: 'custom',
      commandOrUrl: 'kimi --verbose',
      builtIn: false,
      defaultModel: DEFAULT_MODEL_SENTINEL
    }
    expect(resolveTuiAgentForCocoEntry(customKimi)).toBe('kimi')

    const customUnknown: CocoAgentEntry = {
      ...customKimi,
      commandOrUrl: 'my-local-agent'
    }
    expect(resolveTuiAgentForCocoEntry(customUnknown)).toBeNull()
  })

  it('extracts absolute Windows file paths via getPathForFile and formats prompt refs', () => {
    const fakeFile = new File(['hello'], 'demo.ts', { type: 'text/typescript' })
    const entry = resolveAttachedFileEntry(fakeFile, () => 'D:\\软件\\coco\\src\\demo.ts')
    expect(entry).toEqual({
      name: 'demo.ts',
      path: 'D:\\软件\\coco\\src\\demo.ts',
      hasAbsolutePath: true
    })
    expect(formatPromptWithAttachments('检查类型错误', [entry])).toBe(
      '@"D:\\软件\\coco\\src\\demo.ts"\n检查类型错误'
    )

    const fallback = resolveAttachedFileEntry(fakeFile)
    expect(fallback).toEqual({ name: 'demo.ts', path: 'demo.ts', hasAbsolutePath: false })
  })

  it('validates custom web agent URLs and blocks unsafe schemes', () => {
    expect(normalizeValidHttpUrl('chat.deepseek.com')).toBe('https://chat.deepseek.com/')
    expect(normalizeValidHttpUrl('https://gemini.google.com/app')).toBe(
      'https://gemini.google.com/app'
    )
    expect(normalizeValidHttpUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeValidHttpUrl('   ')).toBeNull()
  })

  it('launches custom CLI command once and sends bare stdin text on follow-up turns', () => {
    const writes: [string, string, string][] = []
    const onDelivered = vi.fn()
    const customAgent: CocoAgentEntry = {
      id: 'custom-cli',
      name: 'MyCLI',
      kind: 'cli',
      iconKind: 'custom',
      commandOrUrl: 'my-cli',
      builtIn: false,
      defaultModel: DEFAULT_MODEL_SENTINEL
    }
    const getTabs = () => [{ id: 'tab-1', ptyId: 'pty-42' }]

    dispatchCustomCliPtyInput({
      getTabs,
      tabId: 'tab-1',
      agent: customAgent,
      prompt: '第一轮问题',
      alreadyStarted: false,
      writePty: (ptyId, data, source) => writes.push([ptyId, data, source]),
      onDelivered
    })
    dispatchCustomCliPtyInput({
      getTabs,
      tabId: 'tab-1',
      agent: customAgent,
      prompt: '第二轮追问',
      alreadyStarted: true,
      writePty: (ptyId, data, source) => writes.push([ptyId, data, source]),
      onDelivered
    })

    expect(writes).toEqual([
      ['pty-42', 'my-cli "第一轮问题"\r', 'launch'],
      ['pty-42', '第二轮追问\r', 'driving']
    ])
    expect(onDelivered).toHaveBeenCalledTimes(2)
  })

  it('downgrades legacy persisted api custom agents safely to cli', () => {
    const sanitized = sanitizePersistedCustomAgents([
      { id: 'c1', name: 'OldApi', kind: 'api', commandOrUrl: 'https://example.com' },
      { id: 'c2', name: 'WebBot', kind: 'web', commandOrUrl: 'https://gemini.google.com' },
      { bad: true }
    ])
    expect(sanitized).toHaveLength(2)
    expect(sanitized[0]?.kind).toBe('cli')
    expect(sanitized[1]?.kind).toBe('web')
  })
})

describe('launchStructuredChatForCoco routing and tab binding', () => {
  afterEach(() => {
    launchAgentInNewTabWithOutcomeMock.mockReset()
    mockStoreState.unifiedTabsByWorktree = {}
    mockStoreState.listeners.clear()
    setLocalRuntimeCapabilitiesForTests(null)
    hostStructuredAgentsMock.agents = undefined
    forgetHostStructuredAgents(['local'])
    expect(readHostStructuredAgentsForRuntime('local', null)).toBeUndefined()
  })

  it('omits requestedSurface and binds new host-published agent tab immediately via store subscribe', () => {
    mockStoreState.unifiedTabsByWorktree = {
      wt1: [{ id: 'old-tab', contentType: 'agent-session', agentSessionAgent: 'codex' }]
    }
    launchAgentInNewTabWithOutcomeMock.mockReturnValue({
      surface: { kind: 'host-published' },
      pasteDraftAfterLaunch: false,
      structuredSettlement: new Promise(() => {})
    })
    const onBindNativeTab = vi.fn()
    const onOpenNativeSurface = vi.fn()
    const onFallbackTerminal = vi.fn()

    const res = launchStructuredChatForCoco({
      tuiAgent: 'codex',
      worktreeId: 'wt1',
      prompt: 'hello',
      launchOptions: { effort: 'medium', permissionMode: 'ask' },
      callbacks: { onBindNativeTab, onOpenNativeSurface, onFallbackTerminal }
    })

    expect(res).toEqual({ started: true, surfaceKind: 'host-published' })
    const callArg: unknown = launchAgentInNewTabWithOutcomeMock.mock.calls[0]?.[0]
    expect(callArg).toMatchObject({ preferredSurface: 'chat' })
    expect(callArg).not.toHaveProperty('requestedSurface')
    expect(onOpenNativeSurface).toHaveBeenCalledTimes(1)
    expect(onBindNativeTab).not.toHaveBeenCalled()
    expect(mockStoreState.listeners.size).toBe(1)

    mockStoreState.unifiedTabsByWorktree = {
      wt1: [
        { id: 'old-tab', contentType: 'agent-session', agentSessionAgent: 'codex' },
        {
          id: 'new-tab',
          contentType: 'agent-session',
          agentSessionAgent: 'codex',
          entityId: 'sess-1'
        }
      ]
    }
    for (const listener of Array.from(mockStoreState.listeners)) {
      listener({ unifiedTabsByWorktree: mockStoreState.unifiedTabsByWorktree })
    }

    expect(onBindNativeTab).toHaveBeenCalledTimes(1)
    expect(onBindNativeTab).toHaveBeenCalledWith('new-tab')
    expect(mockStoreState.listeners.size).toBe(0)
    expect(onFallbackTerminal).not.toHaveBeenCalled()
  })

  it('reports error via onFallbackTerminal when surface falls back to local-terminal', () => {
    launchAgentInNewTabWithOutcomeMock.mockReturnValue({
      surface: { kind: 'local-terminal', tabId: 'term-1' },
      pasteDraftAfterLaunch: false
    })
    const onBindNativeTab = vi.fn()
    const onOpenNativeSurface = vi.fn()
    const onFallbackTerminal = vi.fn()

    const res = launchStructuredChatForCoco({
      tuiAgent: 'antigravity',
      worktreeId: 'wt1',
      prompt: 'hi',
      launchOptions: {},
      callbacks: { onBindNativeTab, onOpenNativeSurface, onFallbackTerminal }
    })

    expect(res).toEqual({ started: true, surfaceKind: 'local-terminal' })
    expect(onOpenNativeSurface).not.toHaveBeenCalled()
    expect(onFallbackTerminal).toHaveBeenCalledWith(
      '当前代理原生对话未就绪，请检查 CLI 安装或登录状态'
    )
  })

  it('cleans up subscription and notifies fallback when host-published settlement fails', async () => {
    launchAgentInNewTabWithOutcomeMock.mockReturnValue({
      surface: { kind: 'host-published' },
      pasteDraftAfterLaunch: false,
      structuredSettlement: Promise.resolve({
        kind: 'failed',
        error: new Error('CLI 未登录')
      })
    })
    const onBindNativeTab = vi.fn()
    const onOpenNativeSurface = vi.fn()
    const onFallbackTerminal = vi.fn()

    launchStructuredChatForCoco({
      tuiAgent: 'gemini',
      worktreeId: 'wt1',
      prompt: 'hi',
      launchOptions: {},
      callbacks: { onBindNativeTab, onOpenNativeSurface, onFallbackTerminal }
    })
    await Promise.resolve()

    expect(mockStoreState.listeners.size).toBe(0)
    expect(onFallbackTerminal).toHaveBeenCalledWith('CLI 未登录')
  })
})

describe('45-agent dispatch capability & sidebar catalog sync regressions', () => {
  const makeCliAgent = (id: string, commandOrUrl = id): CocoAgentEntry => ({
    id,
    name: id,
    kind: 'cli',
    iconKind: 'custom',
    commandOrUrl,
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  })

  it('routes structured-chat agents to structured-chat even when agentDefaultSurface is terminal', () => {
    mockStoreState.settings = { agentDefaultSurface: 'terminal' }
    const structuredIds = [
      'antigravity',
      'codex',
      'claude',
      'gemini',
      'grok',
      'opencode',
      'copilot',
      'mimo-code'
    ] as const
    for (const id of structuredIds) {
      expect(isStructuredChatCapableAgent(id)).toBe(true)
      expect(resolveCocoPromptDispatchMode(makeCliAgent(id))).toBe('structured-chat')
    }
  })

  it('routes CLI-only agents to terminal-pty and web agents to web', () => {
    for (const id of ['trae', 'ante', 'muse'] as const) {
      expect(isStructuredChatCapableAgent(id)).toBe(false)
      expect(resolveCocoPromptDispatchMode(makeCliAgent(id))).toBe('terminal-pty')
    }
    const webAgent: CocoAgentEntry = {
      id: 'web-gemini',
      name: 'Gemini Web',
      kind: 'web',
      iconKind: 'custom',
      commandOrUrl: 'https://gemini.google.com',
      builtIn: false,
      defaultModel: DEFAULT_MODEL_SENTINEL
    }
    expect(resolveCocoPromptDispatchMode(webAgent)).toBe('web')
  })

  it('shows only explicitly added agents on clean Windows, filters disabled ones, and preserves 4 builtins for legacy upgrades', () => {
    const clean = getVisibleCocoAgents({
      addedBuiltinAgentIds: [],
      customAgents: [],
      disabledTuiAgents: [],
      platform: 'win32'
    })
    expect(clean).toEqual([])

    const synced = getVisibleCocoAgents({
      addedBuiltinAgentIds: ['claude', 'codex', 'antigravity', 'gemini', 'grok', 'trae'],
      customAgents: [],
      disabledTuiAgents: ['trae'],
      platform: 'win32'
    })
    expect(synced.map((a) => a.id)).toContain('grok')
    expect(synced.map((a) => a.id)).not.toContain('trae')
    expect(synced.slice(0, 4).map((a) => a.id)).toEqual([
      'claude',
      'codex',
      'antigravity',
      'gemini'
    ])

    const legacy = resolveInitialShellSliceFromPersisted({
      shellEnabled: true,
      activeAgentId: 'codex'
    })
    expect(legacy.onboardingAgentDetectDone).toBe(true)
    expect(legacy.onboardingDetectModalOpen).toBe(false)
    expect(legacy.addedBuiltinAgentIds).toEqual(['claude', 'codex', 'antigravity', 'gemini'])
  })

  it('omits effort, fastMode, and serviceTier when unsupported or when fastMode is off', () => {
    const unsupportedCaps = {
      supportsEffort: false,
      supportedEfforts: [],
      fastMode: { supported: false as const }
    }
    expect(
      buildStructuredLaunchOptions({
        modelId: DEFAULT_MODEL_SENTINEL,
        thinkingLevel: '高',
        permissionMode: 'approve',
        fastMode: true,
        capabilities: unsupportedCaps
      })
    ).toEqual({ permissionMode: 'ask' })

    const codexCaps = {
      supportsEffort: true,
      supportedEfforts: ['low', 'medium', 'high'],
      fastMode: {
        supported: true as const,
        optionId: 'serviceTier' as const,
        fastValue: 'priority',
        standardValue: 'default'
      }
    }
    expect(
      buildStructuredLaunchOptions({
        modelId: 'gpt-5.4',
        thinkingLevel: '中',
        permissionMode: 'auto',
        fastMode: false,
        capabilities: codexCaps
      })
    ).toEqual({
      model: 'gpt-5.4',
      effort: 'medium',
      permissionMode: 'auto'
    })

    expect(
      buildStructuredLaunchOptions({
        modelId: 'gpt-5.4',
        thinkingLevel: '高',
        permissionMode: 'auto',
        fastMode: true,
        capabilities: codexCaps
      })
    ).toEqual({
      model: 'gpt-5.4',
      effort: 'high',
      permissionMode: 'auto',
      serviceTier: 'priority'
    })

    const claudeCaps = {
      supportsEffort: true,
      supportedEfforts: ['low', 'high'],
      fastMode: {
        supported: true as const,
        optionId: 'fastMode' as const,
        fastValue: 'true' as const,
        standardValue: 'false' as const
      }
    }
    expect(
      buildStructuredLaunchOptions({
        modelId: 'claude-opus-4-6',
        thinkingLevel: '高',
        permissionMode: 'approve',
        fastMode: true,
        capabilities: claudeCaps
      })
    ).toEqual({
      model: 'claude-opus-4-6',
      effort: 'high',
      permissionMode: 'ask',
      fastMode: 'true'
    })
  })

  it('passes requestedSurface chat immediately once local capabilities and host agents are ready', () => {
    setLocalRuntimeCapabilitiesForTests(['agent-session'])
    hostStructuredAgentsMock.agents = [{ agent: 'codex' }, { agent: 'antigravity' }]
    launchAgentInNewTabWithOutcomeMock.mockReturnValue({
      surface: { kind: 'local-chat', tabId: 'tab-ready' },
      pasteDraftAfterLaunch: false
    })
    const onBindNativeTab = vi.fn()
    const onOpenNativeSurface = vi.fn()
    const onFallbackTerminal = vi.fn()

    const res = launchStructuredChatForCoco({
      tuiAgent: 'antigravity',
      worktreeId: 'wt1',
      prompt: 'hi',
      launchOptions: { permissionMode: 'ask' },
      callbacks: { onBindNativeTab, onOpenNativeSurface, onFallbackTerminal }
    })

    expect(res).toEqual({ started: true, surfaceKind: 'local-chat' })
    expect(launchAgentInNewTabWithOutcomeMock.mock.calls[0]?.[0]).toMatchObject({
      requestedSurface: 'chat',
      preferredSurface: 'chat'
    })
    expect(onBindNativeTab).toHaveBeenCalledWith('tab-ready')
    expect(onOpenNativeSurface).toHaveBeenCalledTimes(1)
    expect(onFallbackTerminal).not.toHaveBeenCalled()
  })

  it('dispatches custom CLI PTY input immediately via store subscription without 250ms polling and cancels on switch', () => {
    const writes: [string, string, string][] = []
    const onDelivered = vi.fn()
    const listeners = new Set<() => void>()
    const tabs: { id: string; ptyId?: string | null }[] = [{ id: 'tab-pty', ptyId: null }]
    const customAgent: CocoAgentEntry = {
      id: 'custom-pty',
      name: 'MyPty',
      kind: 'cli',
      iconKind: 'custom',
      commandOrUrl: 'my-pty',
      builtIn: false,
      defaultModel: DEFAULT_MODEL_SENTINEL
    }

    dispatchCustomCliPtyInput({
      getTabs: () => tabs,
      tabId: 'tab-pty',
      agent: customAgent,
      prompt: '秒发验证',
      alreadyStarted: false,
      writePty: (ptyId, data, source) => writes.push([ptyId, data, source]),
      onDelivered,
      subscribeTabs: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      isStillActive: () => true
    })

    expect(writes).toHaveLength(0)
    expect(listeners.size).toBe(1)

    // Emit store update immediately (0ms elapsed): must write at once and unsubscribe.
    tabs[0] = { id: 'tab-pty', ptyId: 'pty-99' }
    for (const listener of Array.from(listeners)) {
      listener()
    }
    expect(writes).toEqual([['pty-99', 'my-pty "秒发验证"\r', 'launch']])
    expect(onDelivered).toHaveBeenCalledTimes(1)
    expect(listeners.size).toBe(0)

    // Switching away before PTY attaches cancels cleanly and never mis-delivers.
    let active = true
    const staleTabs: { id: string; ptyId?: string | null }[] = [{ id: 'tab-stale', ptyId: null }]
    const staleWrites: string[] = []
    dispatchCustomCliPtyInput({
      getTabs: () => staleTabs,
      tabId: 'tab-stale',
      agent: customAgent,
      prompt: '不应误发',
      alreadyStarted: false,
      writePty: (ptyId) => staleWrites.push(ptyId),
      subscribeTabs: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      isStillActive: () => active
    })

    active = false
    for (const listener of Array.from(listeners)) {
      listener()
    }
    expect(listeners.size).toBe(0)
    staleTabs[0] = { id: 'tab-stale', ptyId: 'pty-late' }
    expect(staleWrites).toEqual([])
  })

  it('reports tab_opened and create_dispatched on local-chat and restores draft on async settlement failure', async () => {
    reportTabOpenedMock.mockClear()
    reportCreateDispatchedMock.mockClear()
    let resolveSettlement!: (value: { kind: 'failed'; error: Error }) => void
    const settlement = new Promise<{ kind: 'failed'; error: Error }>((resolve) => {
      resolveSettlement = resolve
    })
    launchAgentInNewTabWithOutcomeMock.mockReturnValue({
      surface: { kind: 'local-chat', tabId: 'tab-local-fail' },
      pasteDraftAfterLaunch: false,
      structuredSettlement: settlement
    })
    const onBindNativeTab = vi.fn()
    const onOpenNativeSurface = vi.fn()
    const onRestoreDraft = vi.fn()
    const onFallbackTerminal = vi.fn()

    const res = launchStructuredChatForCoco({
      tuiAgent: 'gemini',
      worktreeId: 'wt-1',
      prompt: 'test local-chat',
      launchOptions: { permissionMode: 'ask' },
      callbacks: { onBindNativeTab, onOpenNativeSurface, onRestoreDraft, onFallbackTerminal }
    })

    expect(res).toEqual({ started: true, surfaceKind: 'local-chat' })
    expect(reportTabOpenedMock).toHaveBeenCalledWith({ agent: 'gemini' })
    expect(reportCreateDispatchedMock).toHaveBeenCalledWith({ agent: 'gemini' })
    expect(onBindNativeTab).toHaveBeenCalledWith('tab-local-fail')
    expect(onRestoreDraft).not.toHaveBeenCalled()

    resolveSettlement({ kind: 'failed', error: new Error('cli crashed') })
    await settlement
    await Promise.resolve()

    expect(onRestoreDraft).toHaveBeenCalledTimes(1)
    expect(onFallbackTerminal).toHaveBeenCalledWith('cli crashed')
  })

  it('restores draft on host-published settlement failure and on synchronous refusal', async () => {
    reportTabOpenedMock.mockClear()
    reportCreateDispatchedMock.mockClear()
    let resolveSettlement!: (value: { kind: 'cancelled' }) => void
    const settlement = new Promise<{ kind: 'cancelled' }>((resolve) => {
      resolveSettlement = resolve
    })
    mockStoreState.unifiedTabsByWorktree = { 'wt-host': [] }
    launchAgentInNewTabWithOutcomeMock.mockImplementation(() => {
      mockStoreState.unifiedTabsByWorktree['wt-host'] = [
        { id: 'tab-host-1', contentType: 'agent-session', agentSessionAgent: 'codex' }
      ]
      return {
        surface: { kind: 'host-published' },
        structuredSettlement: settlement
      }
    })
    const onRestoreDraft = vi.fn()
    const onFallbackTerminal = vi.fn()

    const hostRes = launchStructuredChatForCoco({
      tuiAgent: 'codex',
      worktreeId: 'wt-host',
      prompt: 'test host',
      launchOptions: { permissionMode: 'ask' },
      callbacks: {
        onBindNativeTab: vi.fn(),
        onOpenNativeSurface: vi.fn(),
        onRestoreDraft,
        onFallbackTerminal
      }
    })
    expect(hostRes).toEqual({ started: true, surfaceKind: 'host-published' })
    expect(reportCreateDispatchedMock).toHaveBeenCalledWith({ agent: 'codex' })
    expect(reportTabOpenedMock).toHaveBeenCalledWith({ agent: 'codex' })

    resolveSettlement({ kind: 'cancelled' })
    await settlement
    await Promise.resolve()
    expect(onRestoreDraft).toHaveBeenCalledTimes(1)
    expect(onFallbackTerminal).toHaveBeenCalledWith(undefined)

    // Synchronous refusal invokes onRestoreDraft immediately and returns started: false.
    launchAgentInNewTabWithOutcomeMock.mockReturnValue({
      refused: true,
      recovery: 'busy'
    })
    const refusedRestore = vi.fn()
    const refusedFallback = vi.fn()
    const refusedRes = launchStructuredChatForCoco({
      tuiAgent: 'claude',
      worktreeId: 'wt-host',
      prompt: 'refused',
      launchOptions: { permissionMode: 'ask' },
      callbacks: {
        onBindNativeTab: vi.fn(),
        onOpenNativeSurface: vi.fn(),
        onRestoreDraft: refusedRestore,
        onFallbackTerminal: refusedFallback
      }
    })
    expect(refusedRes).toEqual({ started: false, surfaceKind: 'refused' })
    expect(refusedRestore).toHaveBeenCalledTimes(1)
    expect(refusedFallback).toHaveBeenCalledWith('busy')
  })

  it('restores draft into the active session slot only when empty and never overwrites newly typed input', () => {
    const newChatKey = JSON.stringify(['wt-1', null, 'gemini'])
    const boundKey = JSON.stringify(['wt-1', 'sess-created-1', 'gemini'])
    const prevActive = useCocoCodexShellStore.getState().activeSessionId

    // When activeSessionId differs, restore targets the original draftKey.
    useCocoCodexShellStore.setState({ activeSessionId: 'other-session' })
    useSessionDrafts.setState({ [newChatKey]: { text: '', files: [], pending: false } })
    const restore = createSendDraftRestorer(newChatKey, 'sess-created-1', '被失败退回的草稿', [
      { name: 'a.ts', path: 'D:/a.ts', hasAbsolutePath: true }
    ])
    restore()
    expect(useSessionDrafts.getState()[newChatKey]?.text).toBe('被失败退回的草稿')

    // When activeSessionId matches the newly created session, restore targets the bound slot.
    useCocoCodexShellStore.setState({ activeSessionId: 'sess-created-1' })
    useSessionDrafts.setState({ [boundKey]: { text: '', files: [], pending: false } })
    restore()
    expect(useSessionDrafts.getState()[boundKey]).toEqual({
      text: '被失败退回的草稿',
      files: [{ name: 'a.ts', path: 'D:/a.ts', hasAbsolutePath: true }],
      pending: false
    })

    // User types new content; restoring again must not overwrite it.
    useSessionDrafts.setState({
      [boundKey]: { text: '用户新输入的内容', files: [], pending: false }
    })
    restore()
    expect(useSessionDrafts.getState()[boundKey]?.text).toBe('用户新输入的内容')
    useCocoCodexShellStore.setState({ activeSessionId: prevActive })
  })
})
