import { afterEach, describe, expect, it, vi } from 'vitest'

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
import {
  BUILTIN_COCO_AGENTS,
  DEFAULT_MODEL_SENTINEL,
  getAllCocoAgents,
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

  it('includes detected enabled TUI agents, excludes disabled ones, and keeps 4 builtins on clean Windows', () => {
    const clean = getAllCocoAgents([], {}, [])
    expect(clean.map((a) => a.id)).toEqual(['claude', 'codex', 'antigravity', 'gemini'])

    const synced = getAllCocoAgents([], { grok: true, trae: true }, ['trae'])
    expect(synced.map((a) => a.id)).toContain('grok')
    expect(synced.map((a) => a.id)).not.toContain('trae')
    expect(synced.slice(0, 4).map((a) => a.id)).toEqual([
      'claude',
      'codex',
      'antigravity',
      'gemini'
    ])
  })
})
