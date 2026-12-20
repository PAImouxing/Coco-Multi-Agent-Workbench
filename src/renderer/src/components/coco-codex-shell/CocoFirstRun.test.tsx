// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { useAppStore } from '@/store/index'
import { CocoFirstRun, useFirstRun } from './CocoFirstRun'
import { buildBuiltinCocoAgentEntry, GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'
import type { CocoAgentEntry } from './coco-codex-shell-store'

const mockRefresh = vi.fn<() => Promise<TuiAgent[]>>()
const mockOpenModal = vi.fn()
const mockFetchRateLimits = vi.fn()

const mockDetectedState: {
  detectedIds: TuiAgent[] | null
  isLoading: boolean
  detectionFailed: boolean
} = {
  detectedIds: ['codex'],
  isLoading: false,
  detectionFailed: false
}

vi.mock('@/lib/agent-session/launch/inventory/useDetectedAgents', () => ({
  useDetectedAgents: () => ({
    ...mockDetectedState,
    refresh: mockRefresh
  })
}))

vi.mock('./CocoAgentIcons', () => ({
  CocoAgentIcon: ({ agent }: { agent: { id: string; name: string } }) => (
    <span data-testid={`first-run-icon-${agent.id}`}>{agent.name[0]}</span>
  )
}))

function FirstRunHarness(props: {
  agent: CocoAgentEntry | null
  hasProject: boolean
  onWeb?: () => void
}) {
  const setup = useFirstRun(props.agent, props.hasProject)
  if (!setup || !props.agent) {
    return <div data-testid="first-run-ready">READY</div>
  }
  return <CocoFirstRun agent={props.agent} setup={setup} onWeb={props.onWeb ?? vi.fn()} />
}

beforeEach(() => {
  mockRefresh.mockReset()
  mockOpenModal.mockReset()
  mockFetchRateLimits.mockReset()
  mockDetectedState.detectedIds = ['codex']
  mockDetectedState.isLoading = false
  mockDetectedState.detectionFailed = false
  useAppStore.setState({
    rateLimits: {
      ...useAppStore.getState().rateLimits,
      codex: {
        provider: 'codex',
        status: 'unavailable',
        session: null,
        weekly: null,
        error: 'login required',
        updatedAt: Date.now()
      },
      claude: {
        provider: 'claude',
        status: 'error',
        session: null,
        weekly: null,
        error: 'network error',
        updatedAt: Date.now()
      },
      antigravity: {
        provider: 'antigravity',
        status: 'idle',
        session: null,
        weekly: null,
        error: null,
        updatedAt: 0
      }
    },
    openModal: mockOpenModal,
    fetchRateLimits: mockFetchRateLimits
  })
})

afterEach(() => {
  cleanup()
})

describe('CocoFirstRun（彻底移除假登录门禁，额度同步退出准入）', () => {
  it('即使 rateLimits 为 unauthenticated/error/idle，已安装 CLI 且已选项目时直接进入聊天，绝不弹出「我已登录，继续」', () => {
    const codex = buildBuiltinCocoAgentEntry('codex')
    render(<FirstRunHarness agent={codex} hasProject={true} />)

    expect(screen.getByTestId('first-run-ready').textContent).toBe('READY')
    expect(screen.queryByText(/我已登录/)).toBeNull()
    expect(screen.queryByText(/确认登录/)).toBeNull()
    expect(mockFetchRateLimits).not.toHaveBeenCalled()
  })

  it('未检测到 CLI 时展示两步引导第一步「检测工具」，不含「确认登录」文案', () => {
    mockDetectedState.detectedIds = []
    const codex = buildBuiltinCocoAgentEntry('codex')
    render(<FirstRunHarness agent={codex} hasProject={false} />)

    expect(screen.getByText('配置第一个模型')).toBeTruthy()
    expect(screen.getByText(/1\s+检测工具/)).toBeTruthy()
    expect(screen.getByText(/2\s+打开项目/)).toBeTruthy()
    expect(screen.queryByText(/确认登录/)).toBeNull()
    expect(screen.queryByText(/我已登录/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '检测本机工具' }))
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

  it('已安装 CLI 但未选项目时直接进入「打开项目文件夹」步骤，不卡在登录确认', () => {
    mockDetectedState.detectedIds = ['claude']
    const claude = buildBuiltinCocoAgentEntry('claude')
    render(<FirstRunHarness agent={claude} hasProject={false} />)

    expect(screen.getByText('打开你的第一个项目')).toBeTruthy()
    expect(screen.queryByText(/我已登录/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '打开项目文件夹' }))
    expect(mockOpenModal).toHaveBeenCalledWith('add-repo')
  })

  it('api 与 desktop 代理不显示首次引导，web 代理直接展示内置网页入口', () => {
    const desktop = buildBuiltinCocoAgentEntry(GEMINI_DESKTOP_AGENT_ID, 'win32')
    const { rerender } = render(<FirstRunHarness agent={desktop} hasProject={false} />)
    expect(screen.getByTestId('first-run-ready')).toBeTruthy()

    const onWeb = vi.fn()
    const webAgent: CocoAgentEntry = {
      id: 'custom-web-1',
      name: '示例网页',
      kind: 'web',
      iconKind: 'custom',
      commandOrUrl: 'https://example.com',
      builtIn: false,
      defaultModel: '__default__'
    }
    rerender(<FirstRunHarness agent={webAgent} hasProject={false} onWeb={onWeb} />)
    fireEvent.click(screen.getByRole('button', { name: '打开内置网页' }))
    expect(onWeb).toHaveBeenCalledTimes(1)
  })
})
