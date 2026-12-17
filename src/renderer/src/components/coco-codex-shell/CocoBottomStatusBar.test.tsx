// @vitest-environment happy-dom
import type React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as OwnerUsageRateLimitsModule from '../status-bar/usage/use-owner-usage-rate-limits'
import type * as ProviderDetailsMenuModule from '../status-bar/usage/ProviderDetailsMenu'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type {
  ProviderRateLimits,
  RateLimitState
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { createEmptyRateLimitState } from '../../../../shared/agent-usage/rate-limits/rate-limit-state-factory'
import type { StatusBarUsageMode } from '../../../../shared/status-bar/status-bar-usage-mode'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { CocoBottomStatusBar } from './CocoBottomStatusBar'

type MockAppStoreState = {
  rateLimits: RateLimitState
  settings: {
    codexManagedAccounts?: unknown[]
    claudeManagedAccounts?: unknown[]
    opencodeSessionCookie?: string
  } | null
  refreshRateLimits: ReturnType<typeof vi.fn>
  detectedAgentIds: TuiAgent[] | null
  ensureDetectedAgents: ReturnType<typeof vi.fn>
  refreshDetectedAgents: ReturnType<typeof vi.fn>
  usagePercentageDisplay: 'used' | 'remaining'
  setUsagePercentageDisplay: ReturnType<typeof vi.fn>
  statusBarUsageMode: StatusBarUsageMode
  setStatusBarUsageMode: ReturnType<typeof vi.fn>
  statusBarUsageFormat: string
  statusBarVisible: boolean
  statusBarItems: string[]
  recordFeatureInteraction: ReturnType<typeof vi.fn>
  persistedUIReady: boolean
  statusBarCompactChangeNoticeDismissed: boolean
  dismissStatusBarCompactChangeNotice: ReturnType<typeof vi.fn>
  usagePercentageDisplayChangeNoticeDismissed: boolean
  dismissUsagePercentageDisplayChangeNotice: ReturnType<typeof vi.fn>
  activeModal: string
}

let mockStoreState: MockAppStoreState

const claudeSwitcherSpy = vi.fn()
const codexSwitcherSpy = vi.fn()
const providerDetailsSpy = vi.fn()

vi.mock('@/store/index', () => ({
  useAppStore: <T,>(selector: (state: MockAppStoreState) => T): T => selector(mockStoreState)
}))

vi.mock('@/store', () => ({
  useAppStore: <T,>(selector: (state: MockAppStoreState) => T): T => selector(mockStoreState)
}))

vi.mock('../status-bar/usage/use-owner-usage-rate-limits', async (importOriginal) => {
  const actual = await importOriginal<typeof OwnerUsageRateLimitsModule>()
  return {
    ...actual,
    useOwnerUsageRateLimits: (local: RateLimitState) => ({
      owner: { kind: 'local' as const, target: { kind: 'local' as const } },
      rateLimits: local,
      accounts: null,
      remoteOwner: null,
      refreshRemote: null
    })
  }
})

vi.mock('../status-bar/accounts/ClaudeSwitcherMenu', () => ({
  ClaudeSwitcherMenu: (props: {
    claude: ProviderRateLimits | null
    asSubmenu?: boolean
    triggerContent?: React.ReactNode
  }) => {
    claudeSwitcherSpy(props)
    return (
      <div data-testid="claude-switcher-submenu" data-as-submenu={String(Boolean(props.asSubmenu))}>
        <button
          type="button"
          data-testid="claude-switcher-trigger"
          onClick={() => claudeSwitcherSpy('interacted')}
        >
          {props.triggerContent}
        </button>
      </div>
    )
  }
}))

vi.mock('../status-bar/accounts/CodexSwitcherMenu', () => ({
  CodexSwitcherMenu: (props: {
    codex: ProviderRateLimits
    asSubmenu?: boolean
    triggerContent?: React.ReactNode
  }) => {
    codexSwitcherSpy(props)
    return (
      <div data-testid="codex-switcher-submenu" data-as-submenu={String(Boolean(props.asSubmenu))}>
        <button
          type="button"
          data-testid="codex-switcher-trigger"
          onClick={() => codexSwitcherSpy('interacted')}
        >
          {props.triggerContent}
        </button>
      </div>
    )
  }
}))

vi.mock('../status-bar/usage/ProviderDetailsMenu', async (importOriginal) => {
  const actual = await importOriginal<typeof ProviderDetailsMenuModule>()
  return {
    ...actual,
    ProviderDetailsMenu: (props: {
      provider: ProviderRateLimits | null
      asSubmenu?: boolean
      triggerContent?: React.ReactNode
      ariaLabel: string
    }) => {
      providerDetailsSpy(props)
      return (
        <div
          data-testid={`provider-details-${props.provider?.provider ?? 'unknown'}`}
          data-as-submenu={String(Boolean(props.asSubmenu))}
          aria-label={props.ariaLabel}
        >
          {props.triggerContent}
        </div>
      )
    }
  }
})

function makeProvider(
  provider: ProviderRateLimits['provider'],
  usedPercent: number
): ProviderRateLimits {
  return {
    provider,
    status: 'ok',
    session: {
      usedPercent,
      windowMinutes: 300,
      resetsAt: null,
      resetDescription: null
    },
    weekly: {
      usedPercent: Math.min(100, usedPercent + 10),
      windowMinutes: 10_080,
      resetsAt: null,
      resetDescription: null
    },
    updatedAt: Date.now(),
    error: null
  }
}

function makeUnavailableProvider(provider: ProviderRateLimits['provider']): ProviderRateLimits {
  return {
    provider,
    status: 'unavailable',
    session: null,
    weekly: null,
    updatedAt: 0,
    error: null
  }
}

function createMockStoreState(overrides: Partial<MockAppStoreState> = {}): MockAppStoreState {
  return {
    rateLimits: createEmptyRateLimitState(),
    settings: {},
    refreshRateLimits: vi.fn().mockResolvedValue(undefined),
    detectedAgentIds: ['claude', 'codex', 'antigravity'],
    ensureDetectedAgents: vi.fn().mockResolvedValue(undefined),
    refreshDetectedAgents: vi.fn().mockResolvedValue(undefined),
    usagePercentageDisplay: 'used',
    setUsagePercentageDisplay: vi.fn(),
    statusBarUsageMode: 'verbose',
    setStatusBarUsageMode: vi.fn(),
    statusBarUsageFormat: '',
    statusBarVisible: true,
    statusBarItems: ['claude', 'codex', 'antigravity'],
    recordFeatureInteraction: vi.fn(),
    persistedUIReady: false,
    statusBarCompactChangeNoticeDismissed: true,
    dismissStatusBarCompactChangeNotice: vi.fn(),
    usagePercentageDisplayChangeNoticeDismissed: true,
    dismissUsagePercentageDisplayChangeNotice: vi.fn(),
    activeModal: 'none',
    ...overrides
  }
}

function renderStatusBar() {
  return render(
    <TooltipProvider>
      <CocoBottomStatusBar />
    </TooltipProvider>
  )
}

function openUsageMenu(trigger: HTMLElement): void {
  fireEvent.keyDown(trigger, { key: 'Enter' })
}

describe('CocoBottomStatusBar', () => {
  beforeEach(() => {
    claudeSwitcherSpy.mockClear()
    codexSwitcherSpy.mockClear()
    providerDetailsSpy.mockClear()
    useCocoCodexShellStore.setState({
      activeSection: 'chat',
      customAgentModalOpen: false,
      customAgentModalInitialTab: 'builtin'
    })
    mockStoreState = createMockStoreState()
  })

  afterEach(() => {
    cleanup()
  })

  it('免疫旧版 statusBarVisible=false 与 statusBarItems=[]，依然渲染可见额度芯片', () => {
    mockStoreState = createMockStoreState({
      statusBarVisible: false,
      statusBarItems: [],
      detectedAgentIds: ['claude', 'codex'],
      rateLimits: createEmptyRateLimitState({
        claude: makeProvider('claude', 32),
        codex: makeProvider('codex', 58)
      })
    })

    const { container } = renderStatusBar()

    const footer = container.querySelector('footer.coco-orca-statusbar')
    expect(footer).not.toBeNull()
    const trigger = container.querySelector<HTMLButtonElement>('[data-usage-trigger]')
    expect(trigger).not.toBeNull()
    expect(trigger?.textContent).toContain('32%')
    expect(trigger?.textContent).toContain('58%')
  })

  it('展示多代理额度，展开总览弹窗后可见 UsageRosterPanel 并能切换详细/紧凑模式', () => {
    const setStatusBarUsageMode = vi.fn()
    mockStoreState = createMockStoreState({
      statusBarUsageMode: 'verbose',
      setStatusBarUsageMode,
      detectedAgentIds: ['claude', 'codex', 'antigravity'],
      rateLimits: createEmptyRateLimitState({
        claude: makeProvider('claude', 25),
        codex: makeProvider('codex', 45),
        antigravity: makeProvider('antigravity', 62)
      })
    })

    const { container } = renderStatusBar()
    const trigger = container.querySelector<HTMLButtonElement>('[data-usage-trigger]')
    expect(trigger).not.toBeNull()
    expect(trigger?.textContent).toContain('25%')
    expect(trigger?.textContent).toContain('45%')
    expect(trigger?.textContent).toContain('62%')

    openUsageMenu(trigger!)

    const modeGroup = screen.getByRole('radiogroup', { name: /Usage footer detail|底部额度明细/i })
    expect(modeGroup).toBeTruthy()
    const compactRadio = screen.getByRole('radio', { name: /Compact|紧凑/i })
    fireEvent.click(compactRadio)
    expect(setStatusBarUsageMode).toHaveBeenCalledWith('compact')
  })

  it('展开总览后 Claude/Codex 行走各自 SwitcherMenu 路径，其他代理走 ProviderDetailsMenu', () => {
    mockStoreState = createMockStoreState({
      detectedAgentIds: ['claude', 'codex', 'antigravity'],
      rateLimits: createEmptyRateLimitState({
        claude: makeProvider('claude', 40),
        codex: makeProvider('codex', 50),
        antigravity: makeProvider('antigravity', 20)
      })
    })

    const { container } = renderStatusBar()
    const trigger = container.querySelector<HTMLButtonElement>('[data-usage-trigger]')
    expect(trigger).not.toBeNull()

    openUsageMenu(trigger!)

    const claudeSubmenu = screen.getByTestId('claude-switcher-submenu')
    const codexSubmenu = screen.getByTestId('codex-switcher-submenu')
    const antigravityDetails = screen.getByTestId('provider-details-antigravity')

    expect(claudeSubmenu.getAttribute('data-as-submenu')).toBe('true')
    expect(codexSubmenu.getAttribute('data-as-submenu')).toBe('true')
    expect(antigravityDetails.getAttribute('data-as-submenu')).toBe('true')

    fireEvent.click(screen.getByTestId('claude-switcher-trigger'))
    fireEvent.click(screen.getByTestId('codex-switcher-trigger'))
    expect(claudeSwitcherSpy).toHaveBeenCalledWith('interacted')
    expect(codexSwitcherSpy).toHaveBeenCalledWith('interacted')
  })

  it('干净 Windows 全 unavailable 且无 CLI 时显示中文兜底提示，点击刷新触发 refreshRateLimits', () => {
    const refreshRateLimits = vi.fn().mockResolvedValue(undefined)
    const refreshDetectedAgents = vi.fn().mockResolvedValue(undefined)
    mockStoreState = createMockStoreState({
      detectedAgentIds: [],
      refreshRateLimits,
      refreshDetectedAgents,
      rateLimits: createEmptyRateLimitState({
        claude: makeUnavailableProvider('claude'),
        codex: makeUnavailableProvider('codex'),
        antigravity: makeUnavailableProvider('antigravity'),
        opencodeGo: makeUnavailableProvider('opencode-go'),
        kimi: makeUnavailableProvider('kimi'),
        minimax: makeUnavailableProvider('minimax'),
        grok: makeUnavailableProvider('grok'),
        cursor: makeUnavailableProvider('cursor'),
        zcode: makeUnavailableProvider('zcode'),
        muse: makeUnavailableProvider('muse')
      })
    })

    const { container } = renderStatusBar()

    const fallbackButton = screen.getByRole('button', {
      name: '未检测到额度（登录 CLI 后显示）'
    })
    expect(fallbackButton).toBeTruthy()
    fireEvent.click(fallbackButton)
    expect(useCocoCodexShellStore.getState().customAgentModalOpen).toBe(true)
    expect(useCocoCodexShellStore.getState().customAgentModalInitialTab).toBe('builtin')

    const refreshBtn = container.querySelector<HTMLButtonElement>('[data-usage-refresh]')
    expect(refreshBtn).not.toBeNull()
    fireEvent.click(refreshBtn!)
    expect(refreshRateLimits).toHaveBeenCalledTimes(1)
    expect(refreshDetectedAgents).toHaveBeenCalledTimes(1)
  })
})
