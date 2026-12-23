// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  GEMINI_DESKTOP_BRIDGE_MAX_CHARS,
  type GeminiDesktopControlsSnapshot,
  type GeminiDesktopHealthReport,
  type GeminiDesktopInteractiveCard,
  type GeminiDesktopStatusSnapshot
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { createGlobalSettingsFixture } from '../../../../shared/settings/global-settings-test-fixture'
import { useAppStore } from '@/store/index'
import { GEMINI_DESKTOP_AGENT_ID, GEMINI_DESKTOP_BUILTIN_AGENT } from './coco-agent-catalog'
import { COCO_GEMINI_CHANNELS } from './coco-gemini-channels'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import {
  sendGeminiDesktopBridgePrompt,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-client'
import { applyBridgeStatusSnapshot } from './coco-gemini-desktop-bridge-events'
import {
  clickGeminiDesktopCardAction,
  openOfficialGeminiDesktopApp,
  selectGeminiDesktopModel,
  setGeminiDesktopMode
} from './coco-gemini-desktop-controls-client'
import { CocoCodexComposer } from './CocoCodexComposer'
import { CocoGeminiDesktopHealthCard } from './CocoGeminiDesktopHealthCard'
import { CocoOnboardingDetectModal } from './CocoOnboardingDetectModal'
import { CocoShellChatStage } from './CocoShellChatStage'
import { useCocoCrossModelReview } from './use-coco-cross-model-review'
import { useCocoShellExecution } from './use-coco-shell-execution'

const STALE_DESKTOP_PATTERNS =
  /桌面端|桌面\s*2|虚拟桌面|原生无障碍|零剪贴板|零\s*Python|每日\s*40|每小时\s*15|每\s*5\s*分钟|不传图片/i

function assertNoStaleDesktopCopy(text: string): void {
  expect(text).not.toMatch(STALE_DESKTOP_PATTERNS)
}

const mockRefreshDetected = vi.fn<() => Promise<TuiAgent[]>>()
const mockDetectedState: {
  detectedIds: TuiAgent[] | null
  isLoading: boolean
  isRefreshing: boolean
  detectionFailed: boolean
  needsServerUpdate: boolean
} = {
  detectedIds: [],
  isLoading: false,
  isRefreshing: false,
  detectionFailed: false,
  needsServerUpdate: false
}

vi.mock('@/lib/agent-session/launch/inventory/useDetectedAgents', () => ({
  useDetectedAgents: () => ({
    ...mockDetectedState,
    refresh: mockRefreshDetected
  })
}))

function buildHealthReport(
  overrides: Partial<GeminiDesktopHealthReport> = {}
): GeminiDesktopHealthReport {
  return {
    checkedAt: 1_760_000_000_000,
    allPassed: true,
    items: [],
    safetyState: 'ok',
    barState: 'ready',
    summary: '官方 Gemini 网页端连接正常',
    processInstanceId: GEMINI_DESKTOP_AGENT_ID,
    ...overrides
  }
}

function buildStatus(
  overrides: Partial<GeminiDesktopStatusSnapshot> = {}
): GeminiDesktopStatusSnapshot {
  return {
    platform: 'win32',
    consent: {
      accepted: false,
      version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
    },
    quota: {
      hourlyUsed: 0,
      hourlyLimit: 15,
      dailyUsed: 0,
      dailyLimit: 40,
      cooldownRemainingMs: 0,
      inFlight: false
    },
    circuit: { tripped: false },
    lastHealth: buildHealthReport(),
    barState: 'ready',
    unknownSendSessionIds: [],
    ...overrides
  }
}

function buildControls(
  overrides: Partial<GeminiDesktopControlsSnapshot> = {}
): GeminiDesktopControlsSnapshot {
  return {
    processInstanceId: GEMINI_DESKTOP_AGENT_ID,
    currentModel: 'Gemini 2.5 Pro',
    models: [
      { id: 'pro', label: 'Gemini 2.5 Pro', tier: 'neon', selected: true },
      { id: 'flash', label: 'Gemini 2.5 Flash', tier: 'auto', selected: false }
    ],
    deepResearchEnabled: false,
    deepResearchAvailable: true,
    foregroundUnchanged: true,
    ...overrides,
    thinkingLevels: overrides.thinkingLevels ?? []
  }
}

function ChatStageHarness(): React.JSX.Element {
  const agent = GEMINI_DESKTOP_BUILTIN_AGENT
  const agentMap = new Map([[agent.id, agent]])
  const execution = useCocoShellExecution({
    activeSession: null,
    currentAgent: agent,
    matchedRawVault: null
  })
  const crossReview = useCocoCrossModelReview({
    sessionKey: 'e2e-stage-session',
    workDir: 'D:\\work\\coco',
    authorAgentId: agent.id,
    embeddedBridge: null
  })

  return (
    <CocoShellChatStage
      activeWorktreeId={null}
      activeSessionId={null}
      activeAgentId={agent.id}
      activeSession={null}
      currentAgent={agent}
      sessionAgent={null}
      agentMap={agentMap}
      currentMessages={[]}
      matchedRawVault={null}
      isWelcomeEmpty={true}
      setup={null}
      liveNativeTab={null}
      activeBridge={null}
      activeContext={{ projectName: 'coco', branchName: 'main', workDir: 'D:\\work\\coco' }}
      execution={execution}
      crossReview={crossReview}
      onBridgeChange={() => {}}
      onTurnEnded={() => {}}
      onOpenDetectModal={() => {}}
      onOpenApiTokenSettings={() => {}}
    />
  )
}

describe('5B-06 端到端贯通：Gemini 网页端身份与交互文案零旧桌面端残留', () => {
  const originalWindowApi = window.api
  const originalUserAgent = navigator.userAgent

  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    useCocoGeminiDesktopBridgeStore.getState().resetForTests()
    useCocoCodexShellStore.setState({
      activeAgentId: GEMINI_DESKTOP_AGENT_ID,
      activeSessionId: null,
      addedBuiltinAgentIds: [GEMINI_DESKTOP_AGENT_ID],
      removedBuiltinAgentIds: [],
      customAgents: [],
      recentSessions: [],
      messagesBySession: {},
      onboardingAgentDetectDone: true,
      onboardingDetectModalOpen: false,
      geminiDesktopBridgeConsent: {
        accepted: false,
        version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
      }
    })
    useAppStore.setState({
      settings: createGlobalSettingsFixture()
    })
    mockRefreshDetected.mockReset().mockResolvedValue([])
    mockDetectedState.detectedIds = []
    mockDetectedState.isLoading = false
    mockDetectedState.isRefreshing = false
    mockDetectedState.detectionFailed = false
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        skills: {
          discover: vi.fn().mockResolvedValue([]),
          listManagedInstalls: vi.fn().mockResolvedValue([])
        }
      }
    })
  })

  afterEach(() => {
    cleanup()
    Object.defineProperty(window, 'api', { configurable: true, value: originalWindowApi })
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: originalUserAgent
    })
    vi.restoreAllMocks()
  })

  it('1-2. 真实 CocoShellChatStage 首次未授权弹窗、确认授权（成/败）、连接体检与撤销授权（成/败）全链路为网页端文案', async () => {
    const toastSuccess = vi.spyOn(toast, 'success').mockImplementation(() => '')
    const toastError = vi.spyOn(toast, 'error').mockImplementation(() => '')
    const toastInfo = vi.spyOn(toast, 'info').mockImplementation(() => '')

    const unaccepted = buildStatus({
      consent: { accepted: false, version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION }
    })
    const accepted = buildStatus({
      consent: {
        accepted: true,
        acceptedAt: 1_760_000_001_000,
        version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
      }
    })

    let currentStatus = unaccepted
    const acceptConsent = vi
      .fn<() => Promise<GeminiDesktopStatusSnapshot>>()
      .mockRejectedValueOnce(new Error('disk write failed'))
      .mockImplementationOnce(async () => {
        currentStatus = accepted
        return accepted
      })
    const revokeConsent = vi
      .fn<() => Promise<GeminiDesktopStatusSnapshot>>()
      .mockRejectedValueOnce(new Error('revoke failed'))
      .mockImplementationOnce(async () => {
        currentStatus = unaccepted
        return unaccepted
      })
    const runHealthCheck = vi.fn().mockResolvedValue(buildHealthReport())
    const listControls = vi.fn().mockResolvedValue({ ok: true as const, controls: buildControls() })
    const detectInstalled = vi.fn().mockResolvedValue({ installed: true, platform: 'win32' })

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        skills: {
          discover: vi.fn().mockResolvedValue([]),
          listManagedInstalls: vi.fn().mockResolvedValue([])
        },
        geminiDesktop: {
          getStatus: vi.fn().mockImplementation(async () => currentStatus),
          acceptConsent,
          revokeConsent,
          runHealthCheck,
          listControls,
          detectInstalled,
          onBridgeEvent: vi.fn().mockReturnValue(() => {})
        }
      }
    })

    render(<ChatStageHarness />)

    // 1. 首次未授权自动弹出风险确认弹窗
    const riskModal = await screen.findByTestId('gemini-risk-modal')
    await waitFor(() => {
      expect(screen.getByTestId('gemini-desktop-probe-status').textContent).toContain(
        '已检测到本机官方 Gemini 网页端运行环境'
      )
    })
    const modalText = riskModal.textContent ?? ''
    expect(modalText).toContain('启用 Gemini 网页端（人工交互）')
    expect(modalText).toContain('独立隔离浏览器连接官方 Gemini 网页端')
    expect(modalText).toContain('仅作用于本机 Gemini 网页端通道')
    expect(screen.getByTestId('gemini-risk-confirm').textContent).toContain('确认风险并启用网页端')
    assertNoStaleDesktopCopy(modalText)

    // 2A. 勾选并确认授权：先测失败 toast，再测成功 toast
    fireEvent.click(screen.getByTestId('gemini-risk-checkbox'))
    fireEvent.click(screen.getByTestId('gemini-risk-confirm'))
    await waitFor(() => {
      expect(toastError).toHaveBeenCalled()
    })
    const acceptFailMsg = String(toastError.mock.calls[0]?.[0] ?? '')
    expect(acceptFailMsg).toContain('Gemini 网页端')
    assertNoStaleDesktopCopy(acceptFailMsg)

    fireEvent.click(screen.getByTestId('gemini-risk-confirm'))
    await waitFor(() => {
      expect(toastSuccess).toHaveBeenCalled()
    })
    const acceptOkMsg = String(toastSuccess.mock.calls[0]?.[0] ?? '')
    expect(acceptOkMsg).toContain('Gemini 网页端')
    assertNoStaleDesktopCopy(acceptOkMsg)

    // 2B. 打开连接体检弹窗（health 模式）并测试撤销授权（失败 + 成功）
    const healthBtn = await screen.findByTestId('gemini-desktop-health-entry')
    fireEvent.click(healthBtn)
    const healthModal = await screen.findByTestId('gemini-risk-modal')
    const healthModalText = healthModal.textContent ?? ''
    expect(healthModalText).toContain('Gemini 网页端 · 实时连接体检')
    assertNoStaleDesktopCopy(healthModalText)

    fireEvent.click(screen.getByTestId('gemini-consent-revoke'))
    await waitFor(() => {
      expect(toastError.mock.calls.length).toBeGreaterThanOrEqual(2)
    })
    const revokeFailMsg = String(toastError.mock.calls[1]?.[0] ?? '')
    expect(revokeFailMsg).toContain('Gemini 网页端')
    assertNoStaleDesktopCopy(revokeFailMsg)

    fireEvent.click(screen.getByTestId('gemini-consent-revoke'))
    await waitFor(() => {
      expect(toastInfo).toHaveBeenCalled()
    })
    const revokeOkMsg = String(toastInfo.mock.calls[0]?.[0] ?? '')
    expect(revokeOkMsg).toContain('Gemini 网页端')
    assertNoStaleDesktopCopy(revokeOkMsg)

    // 2C. 单独核验 CocoGeminiDesktopHealthCard 三态文案（loading / allPassed / idle）
    cleanup()
    const { rerender } = render(
      <CocoGeminiDesktopHealthCard report={null} loading={true} showRecheckButton={true} />
    )
    const loadingText = screen.getByTestId('gemini-health-card').textContent ?? ''
    expect(loadingText).toContain('官方 Gemini 网页端')
    assertNoStaleDesktopCopy(loadingText)

    rerender(
      <CocoGeminiDesktopHealthCard
        report={buildHealthReport({ allPassed: true })}
        loading={false}
        showRecheckButton={true}
      />
    )
    const readyText = screen.getByTestId('gemini-health-card').textContent ?? ''
    expect(readyText).toContain('官方 Gemini 网页端已满足隔离与交互条件')
    assertNoStaleDesktopCopy(readyText)

    rerender(<CocoGeminiDesktopHealthCard report={null} loading={false} showRecheckButton={true} />)
    const idleText = screen.getByTestId('gemini-health-card').textContent ?? ''
    expect(idleText).toContain('检测官方 Gemini 网页端状态')
    assertNoStaleDesktopCopy(idleText)
  })

  it('3. 真实 CocoCodexComposer 渲染 captcha / auth_wall / rate_limited 三类安全墙与高风险确认卡均无旧桌面端残留', () => {
    useCocoCodexShellStore.setState({
      geminiDesktopBridgeConsent: {
        accepted: true,
        acceptedAt: 1_760_000_001_000,
        version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
      }
    })
    const acceptedStatus = buildStatus({
      consent: {
        accepted: true,
        acceptedAt: 1_760_000_001_000,
        version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
      }
    })
    const commonComposerProps = {
      currentAgent: GEMINI_DESKTOP_BUILTIN_AGENT,
      projectName: 'coco',
      branchName: 'main',
      workDir: 'D:\\work\\coco',
      onOpenTerminal: () => {},
      onOpenDiff: () => {},
      onOpenPreview: () => {},
      onUserMessageSent: () => {},
      onExecuteAgentPrompt: () => true,
      geminiDesktopStatus: acceptedStatus,
      onClickGeminiDesktopCardAction: vi.fn().mockResolvedValue(undefined),
      onOpenOfficialGeminiDesktop: () => {},
      onRecheckGeminiDesktopHealth: () => {}
    }

    const safetyCases: readonly {
      kind: 'captcha' | 'auth_wall' | 'rate_limited'
      expectedTitle: string
    }[] = [
      { kind: 'captcha', expectedTitle: '官方 Gemini 网页端需要人工完成人机验证' },
      { kind: 'auth_wall', expectedTitle: '官方 Gemini 网页端需要登录 Google 账号' },
      { kind: 'rate_limited', expectedTitle: '官方 Gemini 网页端已触发额度或频率限流' }
    ]

    for (const item of safetyCases) {
      cleanup()
      const statusWithSafety = buildStatus({
        ...acceptedStatus,
        circuit: { tripped: true, reasonCode: item.kind },
        lastHealth: buildHealthReport({ allPassed: false, safetyState: item.kind })
      })
      render(<CocoCodexComposer {...commonComposerProps} geminiDesktopStatus={statusWithSafety} />)
      const safetyCard = screen.getByTestId('gemini-safety-wall-card')
      const safetyText = safetyCard.textContent ?? ''
      expect(safetyText).toContain(item.expectedTitle)
      expect(screen.getByTestId('gemini-safety-open-official').textContent).toContain(
        '打开官方网页端'
      )
      assertNoStaleDesktopCopy(safetyText)
    }

    // 高风险确认卡（标题为空时命中默认标题「官方网页端高风险确认」）
    cleanup()
    const highRiskCard: GeminiDesktopInteractiveCard = {
      fingerprint: 'fp-highrisk-1',
      kind: 'sensitive_confirm',
      title: '',
      body: '即将访问外部服务，请确认是否继续。',
      actions: [{ name: 'allow_once', label: '允许本次', kind: 'primary' }]
    }
    render(
      <CocoCodexComposer {...commonComposerProps} geminiDesktopInteractiveCards={[highRiskCard]} />
    )
    const confirmCard = screen.getByTestId('gemini-sensitive-confirm-card')
    const confirmText = confirmCard.textContent ?? ''
    expect(confirmText).toContain('官方网页端高风险确认')
    expect(confirmText).toContain('去官方网页端核实')
    assertNoStaleDesktopCopy(confirmText)
  })

  it('4. 真实控件操作、桥接发送、通道元数据与会话冻结默认原因全部为网页端文案', async () => {
    useCocoCodexShellStore.setState({
      geminiDesktopBridgeConsent: {
        accepted: true,
        acceptedAt: 1_760_000_001_000,
        version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
      }
    })
    const toastWarning = vi.spyOn(toast, 'warning').mockImplementation(() => '')
    const toastError = vi.spyOn(toast, 'error').mockImplementation(() => '')
    const toastInfo = vi.spyOn(toast, 'info').mockImplementation(() => '')

    // 4A. COCO_GEMINI_CHANNELS 兼容键保留，文案为网页端
    const bridgeMeta = COCO_GEMINI_CHANNELS.find((c) => c.id === 'desktop-bridge')
    expect(bridgeMeta).toBeDefined()
    expect(bridgeMeta?.label).toContain('网页端')
    assertNoStaleDesktopCopy(
      `${bridgeMeta?.label ?? ''} ${bridgeMeta?.shortLabel ?? ''} ${bridgeMeta?.badge ?? ''} ${bridgeMeta?.desc ?? ''}`
    )

    // 4B. selectGeminiDesktopModel：回读不一致 warning + 失败 error + unsupported
    const acceptedStatus = buildStatus({
      consent: {
        accepted: true,
        acceptedAt: 1_760_000_001_000,
        version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
      }
    })
    const mismatchControls = buildControls({ currentModel: 'Gemini 2.5 Pro' })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          selectModel: vi
            .fn()
            .mockResolvedValueOnce({ ok: true as const, controls: mismatchControls })
            .mockResolvedValueOnce({ ok: false as const, code: 'err', message: '' }),
          listControls: vi
            .fn()
            .mockResolvedValue({ ok: true as const, controls: mismatchControls }),
          getStatus: vi.fn().mockResolvedValue(acceptedStatus),
          setMode: vi.fn().mockResolvedValue({ ok: false as const, code: 'err', message: '' }),
          clickCardAction: vi
            .fn()
            .mockResolvedValue({ ok: false as const, code: 'err', message: '' }),
          openOfficialApp: vi
            .fn()
            .mockResolvedValueOnce({ ok: false as const, message: '' })
            .mockRejectedValueOnce(new Error('launch failed')),
          sendMessage: vi.fn().mockResolvedValue({
            ok: false as const,
            unknownSendResult: true,
            preserveDraft: false,
            message: ''
          }),
          onBridgeEvent: vi.fn().mockReturnValue(() => {})
        }
      }
    })

    await selectGeminiDesktopModel({ modelLabel: 'Gemini 2.5 Flash' })
    expect(toastWarning).toHaveBeenCalled()
    assertNoStaleDesktopCopy(String(toastWarning.mock.calls[0]?.[0] ?? ''))
    expect(String(toastWarning.mock.calls[0]?.[0] ?? '')).toContain('官方 Gemini 网页端')

    await selectGeminiDesktopModel({ modelLabel: 'Gemini 2.5 Flash' })
    await setGeminiDesktopMode({ mode: 'task' })

    // clickGeminiDesktopCardAction：未绑定实例
    useCocoGeminiDesktopBridgeStore.getState().resetForTests()
    await clickGeminiDesktopCardAction({
      sessionId: 's-unbind',
      cardFingerprint: 'fp-1',
      buttonName: '继续'
    })

    // clickGeminiDesktopCardAction：已绑定但返回失败
    applyBridgeStatusSnapshot(acceptedStatus)
    await clickGeminiDesktopCardAction({
      sessionId: 's-bind',
      cardFingerprint: 'fp-2',
      buttonName: '继续'
    })

    // openOfficialGeminiDesktopApp：返回失败 + 抛错 + 未挂载
    await openOfficialGeminiDesktopApp()
    await openOfficialGeminiDesktopApp()

    // sendGeminiDesktopBridgePrompt：超长 + unknownSendResult 兜底
    await sendGeminiDesktopBridgePrompt({
      session: null,
      text: 'a'.repeat(GEMINI_DESKTOP_BRIDGE_MAX_CHARS + 1)
    })
    const unknownRes = await sendGeminiDesktopBridgePrompt({
      session: null,
      text: '测试发送结果未知'
    })
    expect(unknownRes.sessionId).toBeTruthy()
    const unknownMsgs = unknownRes.sessionId
      ? (useCocoCodexShellStore.getState().messagesBySession[unknownRes.sessionId] ?? [])
      : []
    const unknownAssistantError = unknownMsgs.find((m) => m.role === 'assistant')?.error ?? ''
    expect(unknownAssistantError).toContain('官方 Gemini 网页端')
    assertNoStaleDesktopCopy(unknownAssistantError)

    // 未挂载场景（openOfficialApp / sendMessage / selectModel / setMode / clickCardAction）
    Object.defineProperty(window, 'api', { configurable: true, value: {} })
    await openOfficialGeminiDesktopApp()
    await sendGeminiDesktopBridgePrompt({ session: null, text: '未挂载测试' })
    await selectGeminiDesktopModel({ modelLabel: 'Gemini 2.5 Flash' })
    await setGeminiDesktopMode({ mode: 'chat' })
    await clickGeminiDesktopCardAction({
      sessionId: 's-unmounted',
      cardFingerprint: 'fp-3',
      buttonName: '继续'
    })

    expect(toastInfo.mock.calls.length).toBeGreaterThanOrEqual(3)
    for (const call of toastInfo.mock.calls) {
      const msg = String(call[0] ?? '')
      expect(msg).toContain('官方 Gemini 网页端')
      assertNoStaleDesktopCopy(msg)
    }
    expect(toastError.mock.calls.length).toBeGreaterThanOrEqual(6)
    for (const call of toastError.mock.calls) {
      const msg = String(call[0] ?? '')
      assertNoStaleDesktopCopy(msg)
    }

    // 4C. freezeSessionGeminiDesktop 默认原因
    const created = useCocoCodexShellStore.getState().recordUserMessage('冻结默认原因测试', {
      agentId: GEMINI_DESKTOP_AGENT_ID
    })
    expect(created).not.toBeNull()
    if (created) {
      useCocoCodexShellStore.getState().freezeSessionGeminiDesktop(created.id, '   ')
      const frozen = useCocoCodexShellStore
        .getState()
        .recentSessions.find((item) => item.id === created.id)
      expect(frozen?.geminiDesktopFrozenReason).toBe('检测到官方网页端会话已切换或重启')
      assertNoStaleDesktopCopy(frozen?.geminiDesktopFrozenReason ?? '')
    }
  })

  it('5. 真实 CocoOnboardingDetectModal 零 CLI 描述与部分检测警告均为 Gemini 网页端', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    })
    useCocoCodexShellStore.setState({
      onboardingAgentDetectDone: false,
      onboardingDetectModalOpen: true,
      addedBuiltinAgentIds: []
    })

    // 5A. 零 CLI 场景
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          detectInstalled: vi.fn().mockResolvedValue({ installed: false })
        }
      }
    })
    mockDetectedState.detectedIds = []
    mockDetectedState.isLoading = false
    mockDetectedState.detectionFailed = false

    render(<CocoOnboardingDetectModal />)
    await waitFor(() => {
      expect(screen.getByText(/Gemini 网页端后再点击检测一键添加/)).toBeTruthy()
    })
    assertNoStaleDesktopCopy(document.body.textContent ?? '')

    // 5B. CLI 失败但 Gemini 网页端检测成功的部分检测警告
    cleanup()
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          detectInstalled: vi.fn().mockResolvedValue({ installed: true })
        }
      }
    })
    mockDetectedState.detectedIds = null
    mockDetectedState.isLoading = false
    mockDetectedState.detectionFailed = true

    render(<CocoOnboardingDetectModal />)
    await waitFor(() => {
      const warning = screen.getByText(/命令行工具检测失败/)
      expect(warning.textContent).toContain('Gemini 网页端')
      assertNoStaleDesktopCopy(warning.textContent ?? '')
    })
  })
})
