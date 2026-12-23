// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  type GeminiDesktopOfficialUsageSnapshot,
  type GeminiDesktopStatusSnapshot
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { isDesktopBridgeReviewIdentifier } from '../../../../shared/pipelines/cross-model-review-rules'
import { useAppStore } from '@/store/index'
import {
  BUILTIN_COCO_AGENTS,
  GEMINI_DESKTOP_AGENT_ID,
  GEMINI_DESKTOP_BUILTIN_AGENT,
  GEMINI_WEB_AGENT_ID,
  LEGACY_GEMINI_DESKTOP_AGENT_ID,
  getVisibleCocoAgents,
  isGeminiDesktopAgentId
} from './coco-agent-catalog'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { resolveInitialShellSliceFromPersisted } from './coco-codex-shell-persistence'
import { migrateLegacyGeminiPersistedState } from './coco-gemini-channels'
import { rehydrateSessionDraftsFromStorage, useSessionDrafts } from './coco-composer-session'
import {
  GEMINI_DESKTOP_FIXED_MODEL_LABEL,
  handleGeminiDesktopBridgeEvent,
  hydrateGeminiOfficialUsage,
  openGeminiOfficialUsagePopover,
  refreshGeminiOfficialUsage,
  sendGeminiDesktopBridgePrompt,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-client'
import { createBridgeStream } from './coco-gemini-desktop-bridge-events'
import { resolveCocoComposerGeminiViewState } from './coco-composer-gemini-view'
import { CocoGeminiChannelReadonlyBar } from './CocoGeminiChannelReadonlyBar'
import { CocoGeminiDesktopModelPicker } from './CocoGeminiDesktopModelPicker'
import { resolveGeminiDesktopRemediation } from './coco-gemini-desktop-remediation'
import { CocoGeminiDesktopStatusBar } from './CocoGeminiDesktopStatusBar'
import {
  CocoGeminiDesktopFooterBar,
  CocoGeminiDesktopLeftControls
} from './CocoGeminiDesktopComposerControls'
import { CocoSidebarAgentList } from './CocoSidebarAgentList'
import { CocoCodexComposer } from './CocoCodexComposer'
import { CocoCodexRail } from './CocoCodexRail'
import { useCocoQuotaActions } from './CocoQuotaPopoverContent'
import { buildApiAgentId, useCocoApiTokensStore } from './coco-api-tokens-client'

function buildOfficialUsage(
  overrides: Partial<GeminiDesktopOfficialUsageSnapshot> = {}
): GeminiDesktopOfficialUsageSnapshot {
  return {
    status: 'ok',
    accountKey: 'acct-web-1',
    fetchedAt: 1_760_000_000_000,
    sourcePath: '/usage',
    summaryText: 'Gemini 官方用量正常',
    usedPercent: 25,
    remainingPercent: 75,
    resetsAt: 1_760_003_600_000,
    resetText: '1h 后重置',
    items: [
      {
        label: 'Gemini 2.5 Pro',
        usedPercent: 25,
        remainingPercent: 75,
        resetsAt: 1_760_003_600_000,
        resetText: '1h 后重置'
      }
    ],
    turnsSinceSync: 1,
    stale: false,
    expired: false,
    ...overrides
  }
}

function buildStatus(
  overrides: Partial<GeminiDesktopStatusSnapshot> = {}
): GeminiDesktopStatusSnapshot {
  return {
    platform: 'win32',
    consent: {
      accepted: true,
      version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
      acceptedAt: 1_760_000_000_000
    },
    quota: {
      hourlyUsed: 15,
      hourlyLimit: 15,
      dailyUsed: 40,
      dailyLimit: 40,
      cooldownRemainingMs: 0,
      inFlight: false
    },
    circuit: { tripped: false },
    lastHealth: null,
    barState: 'ready',
    unknownSendSessionIds: [],
    ...overrides
  }
}

function QuotaActionHarness(props: { agentId: string }) {
  const { refreshQuota } = useCocoQuotaActions(props.agentId)
  return (
    <button type="button" data-testid="trigger-refresh" onClick={() => void refreshQuota()}>
      刷新额度
    </button>
  )
}

describe('Stage 5B: Gemini Web 主 ID 统一、官方额度全链路与状态栏去硬限流', () => {
  const originalWindowApi = window.api

  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    useCocoGeminiDesktopBridgeStore.getState().resetForTests()
    useCocoApiTokensStore.getState().resetForTests()
    useSessionDrafts.setState({}, true)
    useCocoCodexShellStore.setState({
      activeAgentId: GEMINI_DESKTOP_AGENT_ID,
      addedBuiltinAgentIds: [GEMINI_DESKTOP_AGENT_ID, 'codex'],
      removedBuiltinAgentIds: [],
      addedApiTokenIds: [],
      customAgents: [],
      recentSessions: [],
      activeSessionId: null,
      messagesBySession: {},
      geminiDesktopBridgeConsent: {
        accepted: true,
        version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
        acceptedAt: 1_760_000_000_000
      }
    })
  })

  afterEach(() => {
    cleanup()
    Object.defineProperty(window, 'api', { configurable: true, value: originalWindowApi })
  })

  it('official_usage_changed 同步写入 store 且 resetForTests 重置为 null', () => {
    expect(useCocoGeminiDesktopBridgeStore.getState().officialUsage).toBeNull()
    const snap = buildOfficialUsage({ remainingPercent: 68, usedPercent: 32 })
    handleGeminiDesktopBridgeEvent({ type: 'official_usage_changed', snapshot: snap })
    expect(useCocoGeminiDesktopBridgeStore.getState().officialUsage).toEqual(snap)

    handleGeminiDesktopBridgeEvent({ type: 'official_usage_changed', snapshot: null })
    expect(useCocoGeminiDesktopBridgeStore.getState().officialUsage).toBeNull()

    handleGeminiDesktopBridgeEvent({ type: 'official_usage_changed', snapshot: snap })
    useCocoGeminiDesktopBridgeStore.getState().resetForTests()
    expect(useCocoGeminiDesktopBridgeStore.getState().officialUsage).toBeNull()
  })

  it('hydrate / openPopover / refreshOfficialUsage 正确更新 store，cooldown 与 send_in_flight 弹轻量提示', async () => {
    const toastInfoSpy = vi.spyOn(toast, 'info').mockImplementation(() => '')
    const initialSnap = buildOfficialUsage({ remainingPercent: 80, usedPercent: 20 })
    const refreshedSnap = buildOfficialUsage({ remainingPercent: 72, usedPercent: 28 })
    const getOfficialUsage = vi.fn().mockResolvedValue(initialSnap)
    const openUsagePopover = vi.fn().mockResolvedValue(initialSnap)
    const refreshOfficialUsage = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, snapshot: refreshedSnap })
      .mockResolvedValueOnce({
        ok: false,
        reason: 'cooldown',
        cooldownRemainingMs: 4200,
        snapshot: refreshedSnap
      })
      .mockResolvedValueOnce({
        ok: false,
        reason: 'send_in_flight',
        snapshot: initialSnap
      })

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          onBridgeEvent: vi.fn(() => vi.fn()),
          getOfficialUsage,
          openUsagePopover,
          refreshOfficialUsage
        }
      }
    })

    expect(await hydrateGeminiOfficialUsage()).toEqual(initialSnap)
    expect(useCocoGeminiDesktopBridgeStore.getState().officialUsage).toEqual(initialSnap)

    expect(await openGeminiOfficialUsagePopover()).toEqual(initialSnap)
    expect(openUsagePopover).toHaveBeenCalledTimes(1)

    await refreshGeminiOfficialUsage()
    expect(useCocoGeminiDesktopBridgeStore.getState().officialUsage).toEqual(refreshedSnap)
    expect(toastInfoSpy).not.toHaveBeenCalled()

    await refreshGeminiOfficialUsage()
    expect(useCocoGeminiDesktopBridgeStore.getState().officialUsage).toEqual(refreshedSnap)
    expect(toastInfoSpy).toHaveBeenCalledWith(expect.stringContaining('5 秒'))

    await refreshGeminiOfficialUsage()
    expect(useCocoGeminiDesktopBridgeStore.getState().officialUsage).toEqual(initialSnap)
    expect(toastInfoSpy).toHaveBeenCalledWith(expect.stringContaining('正在生成回复'))
  })

  it('CocoCodexRail 透传 officialUsage 并调用 openUsagePopover，CocoCodexComposer 渲染网页隔离态底部条', async () => {
    const snap = buildOfficialUsage({ remainingPercent: 64, usedPercent: 36 })
    useCocoGeminiDesktopBridgeStore.setState({ officialUsage: snap })

    const openUsagePopover = vi.fn().mockResolvedValue(snap)
    const fetchRateLimits = vi.fn().mockResolvedValue(undefined)
    useAppStore.setState({ fetchRateLimits })

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          onBridgeEvent: vi.fn(() => vi.fn()),
          openUsagePopover
        },
        skills: {
          discover: vi.fn().mockResolvedValue([]),
          listManagedInstalls: vi.fn().mockResolvedValue([])
        },
        updater: { getVersion: vi.fn().mockResolvedValue('1.2.33') }
      }
    })

    const { unmount } = render(<CocoCodexRail />)
    fireEvent.click(screen.getByLabelText('当前代理额度'))
    await waitFor(() => expect(openUsagePopover).toHaveBeenCalledTimes(1))
    expect(fetchRateLimits).not.toHaveBeenCalled()
    expect(screen.getByText('Gemini 网页端（官方额度）')).toBeTruthy()
    expect(screen.getAllByText('剩余 64%').length).toBeGreaterThan(0)
    unmount()

    render(
      <CocoCodexComposer
        currentAgent={GEMINI_DESKTOP_BUILTIN_AGENT}
        projectName="coco"
        branchName="main"
        workDir="D:/repo"
        geminiDesktopStatus={buildStatus()}
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        onUserMessageSent={vi.fn()}
        onExecuteAgentPrompt={vi.fn()}
      />
    )
    const footerStrip = screen.getByTestId('gemini-desktop-footer-strip')
    expect(footerStrip.textContent).toContain('已连接')
    expect(footerStrip.textContent).not.toContain('今日')
    expect(footerStrip.textContent).not.toContain('本小时')
    expect(fetchRateLimits).not.toHaveBeenCalled()
  })

  it('CocoQuotaPopoverContent 的 useCocoQuotaActions 对 gemini-web / gemini-desktop 联动 refreshOfficialUsage', async () => {
    const refreshOfficialUsage = vi.fn().mockResolvedValue({ ok: true, snapshot: null })
    const refreshRateLimits = vi.fn().mockResolvedValue(undefined)
    useAppStore.setState({ refreshRateLimits })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          onBridgeEvent: vi.fn(() => vi.fn()),
          refreshOfficialUsage
        }
      }
    })

    const { rerender } = render(<QuotaActionHarness agentId={GEMINI_WEB_AGENT_ID} />)
    fireEvent.click(screen.getByTestId('trigger-refresh'))
    await waitFor(() => expect(refreshOfficialUsage).toHaveBeenCalledTimes(1))
    expect(refreshRateLimits).not.toHaveBeenCalled()

    rerender(<QuotaActionHarness agentId={LEGACY_GEMINI_DESKTOP_AGENT_ID} />)
    fireEvent.click(screen.getByTestId('trigger-refresh'))
    await waitFor(() => expect(refreshOfficialUsage).toHaveBeenCalledTimes(2))
    expect(refreshRateLimits).not.toHaveBeenCalled()
  })

  it('StatusBar / FooterBar 去掉旧 quotaChip 与 quota_exhausted 拦截，保留计时胶囊', () => {
    const handlers = {
      checkingHealth: false,
      cooldownRemainingSec: 0,
      unknownSendResult: false,
      onOpenRiskModal: vi.fn(),
      onOpenHealthModal: vi.fn(),
      onRecheck: vi.fn(),
      onRevokeConsent: vi.fn(),
      onStopGeneration: vi.fn()
    }

    const { rerender } = render(
      <CocoGeminiDesktopStatusBar
        status={buildStatus({ barState: 'busy_or_cooldown' })}
        consentAccepted={true}
        isStreaming={true}
        elapsedSec={12}
        {...handlers}
      />
    )
    const streamingText = screen.getByTestId('gemini-bridge-bar').textContent ?? ''
    expect(streamingText).toContain('已用 12s / 180s')
    expect(streamingText).not.toContain('今日')
    expect(streamingText).not.toContain('本小时')

    rerender(
      <CocoGeminiDesktopStatusBar
        status={buildStatus({ barState: 'quota_exhausted' })}
        consentAccepted={true}
        isStreaming={false}
        elapsedSec={0}
        {...handlers}
      />
    )
    expect(screen.queryByTestId('gemini-bridge-bar')).toBeNull()

    const footer = render(
      <CocoGeminiDesktopFooterBar
        status={buildStatus({ barState: 'quota_exhausted' })}
        uiMode="chat"
        consentAccepted={true}
      />
    )
    expect(footer.getByTestId('gemini-desktop-footer-strip').textContent).toBe('已连接 · 对话模式')

    footer.rerender(
      <CocoGeminiDesktopFooterBar
        status={buildStatus({ barState: 'busy_or_cooldown' })}
        uiMode="task"
        consentAccepted={true}
      />
    )
    expect(footer.getByTestId('gemini-desktop-footer-strip').textContent).toBe(
      '后台运行或冷却中 · 工作模式'
    )

    const viewState = resolveCocoComposerGeminiViewState({
      isGeminiAgent: false,
      isGeminiDesktopAgent: true,
      geminiChannel: 'desktop-bridge',
      isApiAgent: false,
      status: buildStatus({ barState: 'quota_exhausted' }),
      streaming: false,
      cooldownSec: 0
    })
    expect(viewState.textareaDisabled).toBe(false)
    expect(viewState.sendDisabled).toBe(false)
  })

  it('历史 UIA 锚点首次发送失败不弹升级提示，成功后弹一次并绑定 gemini-web，次轮不再弹（含空 processInstanceId）', async () => {
    const toastInfoSpy = vi.spyOn(toast, 'info').mockImplementation(() => '')
    const toastErrorSpy = vi.spyOn(toast, 'error').mockImplementation(() => '')
    let callCount = 0
    const sendMessage = vi.fn(async (req: { sessionId: string }) => {
      callCount += 1
      if (callCount === 1) {
        return {
          ok: false as const,
          code: 'cooldown_active' as const,
          message: '提交冷却中',
          preserveDraft: true,
          quota: buildStatus().quota
        }
      }
      return {
        ok: true as const,
        requestId: `req-${callCount}`,
        sessionId: req.sessionId,
        anchor: {
          processInstanceId: GEMINI_DESKTOP_AGENT_ID,
          transcriptFingerprint: 'fp-web-1',
          boundAt: Date.now()
        },
        clearDraft: true as const,
        quota: buildStatus().quota
      }
    })

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          onBridgeEvent: vi.fn(() => vi.fn()),
          getStatus: vi.fn().mockResolvedValue(buildStatus()),
          sendMessage
        }
      }
    })

    const legacySession = useCocoCodexShellStore.getState().createSession({
      agentId: GEMINI_DESKTOP_AGENT_ID,
      title: '历史 UIA 会话'
    })
    useCocoCodexShellStore.getState().bindSessionGeminiDesktopAnchor(legacySession.id, {
      processInstanceId: 'win32-uia-pid-9527',
      transcriptFingerprint: 'fp-uia-old',
      boundAt: 1_750_000_000_000
    })

    // 1. 首次发送失败（ok: false）：仍传 expectedAnchor: null，但绝不弹升级 toast.info
    const sessionBeforeFail =
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === legacySession.id) ??
      null
    const failed = await sendGeminiDesktopBridgePrompt({
      session: sessionBeforeFail,
      text: '失败的首次尝试'
    })
    expect(failed.ok).toBe(false)
    expect(sendMessage).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ expectedAnchor: null })
    )
    expect(toastInfoSpy).not.toHaveBeenCalled()
    expect(toastErrorSpy).toHaveBeenCalledTimes(1)

    // 2. 再次发送成功（ok: true）：此时才弹一次升级提示并绑定新 gemini-web 锚点
    const sessionBeforeFirst =
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === legacySession.id) ??
      null
    const first = await sendGeminiDesktopBridgePrompt({
      session: sessionBeforeFirst,
      text: '继续上次的问题'
    })
    expect(first.ok).toBe(true)
    expect(sendMessage).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ expectedAnchor: null })
    )
    expect(toastInfoSpy).toHaveBeenCalledTimes(1)
    expect(toastInfoSpy).toHaveBeenCalledWith(
      '已升级为 Gemini 网页隔离通道，将为您开启新网页会话继续对话'
    )

    const sessionAfterFirst =
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === legacySession.id) ??
      null
    expect(sessionAfterFirst?.geminiDesktopAnchor?.processInstanceId).toBe(GEMINI_DESKTOP_AGENT_ID)

    // 3. 绑定 gemini-web 后的次轮续聊：透传新锚点且不再重复弹升级提示
    const second = await sendGeminiDesktopBridgePrompt({
      session: sessionAfterFirst,
      text: '第二轮续聊'
    })
    expect(second.ok).toBe(true)
    expect(sendMessage).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        expectedAnchor: expect.objectContaining({ processInstanceId: GEMINI_DESKTOP_AGENT_ID })
      })
    )
    expect(toastInfoSpy).toHaveBeenCalledTimes(1)

    // 4. 空 processInstanceId 的旧锚点同样视作旧 UIA 锚点处理
    const emptyPidSession = useCocoCodexShellStore.getState().createSession({
      agentId: GEMINI_DESKTOP_AGENT_ID,
      title: '空 PID 旧锚点会话'
    })
    useCocoCodexShellStore.getState().bindSessionGeminiDesktopAnchor(emptyPidSession.id, {
      processInstanceId: '   ',
      transcriptFingerprint: 'fp-empty-pid',
      boundAt: 1_750_000_000_001
    })
    const emptyPidBefore =
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === emptyPidSession.id) ??
      null
    const emptyPidRes = await sendGeminiDesktopBridgePrompt({
      session: emptyPidBefore,
      text: '空 PID 续聊'
    })
    expect(emptyPidRes.ok).toBe(true)
    expect(sendMessage).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({ expectedAnchor: null })
    )
    expect(toastInfoSpy).toHaveBeenCalledTimes(2)
  })

  it('老配置幂等迁移至 gemini-web：不覆盖已有键、不造双入口、保留只读历史与草稿迁移、守卫拦截 gemini-web', () => {
    expect(GEMINI_DESKTOP_AGENT_ID).toBe('gemini-web')
    expect(isGeminiDesktopAgentId('gemini-web')).toBe(true)
    expect(isGeminiDesktopAgentId('gemini-desktop')).toBe(true)
    expect(isDesktopBridgeReviewIdentifier('gemini-web')).toBe(true)

    const rawPersisted = {
      activeAgentId: 'gemini-desktop',
      addedBuiltinAgentIds: ['codex', 'gemini-desktop', 'gemini-web'],
      removedBuiltinAgentIds: ['gemini-desktop'],
      selectedModelByAgent: {
        'gemini-desktop': 'legacy-model',
        'gemini-web': 'existing-web-model'
      },
      fastModeByAgent: {
        'gemini-desktop': true
      },
      recentSessions: [
        { id: 's-legacy-desk', title: '旧桌面', agentId: 'gemini-desktop', updatedAt: 10 },
        {
          id: 's-cli',
          title: '旧 CLI',
          agentId: 'gemini',
          geminiChannel: 'cli' as const,
          updatedAt: 20
        },
        { id: 's-unknown', title: '未知', agentId: 'gemini', updatedAt: 30 }
      ],
      messagesBySession: {
        's-legacy-desk': [
          {
            id: 'm-1',
            role: 'user' as const,
            content: 'hi',
            agentId: 'gemini-desktop',
            model: 'm',
            createdAt: 10
          }
        ]
      }
    }

    const once = migrateLegacyGeminiPersistedState(rawPersisted)
    const twice = migrateLegacyGeminiPersistedState(once)
    expect(twice).toBe(once)
    expect(once.activeAgentId).toBe('gemini-web')
    expect(once.addedBuiltinAgentIds).toEqual(['codex'])
    expect(once.removedBuiltinAgentIds).toEqual(['gemini-web'])
    expect(once.selectedModelByAgent).toEqual({ 'gemini-web': 'existing-web-model' })
    expect(once.fastModeByAgent).toEqual({ 'gemini-web': true })
    expect(once.recentSessions?.find((s) => s.id === 's-legacy-desk')?.agentId).toBe('gemini-web')
    expect(once.recentSessions?.find((s) => s.id === 's-cli')?.agentId).toBe('gemini')
    expect(once.recentSessions?.find((s) => s.id === 's-unknown')?.agentId).toBe('gemini')
    expect(once.messagesBySession?.['s-legacy-desk']?.[0]?.agentId).toBe('gemini-web')

    // 5B-01：连续模拟两次启动恢复，侧栏不含 gemini-web、移除标记保留、旧历史可读，手动恢复后清除移除标记
    const boot1 = resolveInitialShellSliceFromPersisted(rawPersisted)
    const boot2 = resolveInitialShellSliceFromPersisted({
      ...rawPersisted,
      ...boot1
    })
    for (const boot of [boot1, boot2]) {
      const visible = getVisibleCocoAgents({
        addedBuiltinAgentIds: boot.addedBuiltinAgentIds,
        customAgents: boot.customAgents,
        platform: 'win32'
      })
      expect(visible.some((a) => a.id === GEMINI_DESKTOP_AGENT_ID)).toBe(false)
      expect(boot.removedBuiltinAgentIds).toEqual([GEMINI_DESKTOP_AGENT_ID])
      expect(boot.recentSessions.find((s) => s.id === 's-legacy-desk')?.agentId).toBe('gemini-web')
      expect(boot.messagesBySession['s-legacy-desk']?.[0]?.content).toBe('hi')
    }
    useCocoCodexShellStore.setState({
      addedBuiltinAgentIds: boot2.addedBuiltinAgentIds,
      removedBuiltinAgentIds: boot2.removedBuiltinAgentIds
    })
    useCocoCodexShellStore.getState().addBuiltinAgents([GEMINI_DESKTOP_AGENT_ID])
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toContain(
      GEMINI_DESKTOP_AGENT_ID
    )
    expect(useCocoCodexShellStore.getState().removedBuiltinAgentIds).not.toContain(
      GEMINI_DESKTOP_AGENT_ID
    )

    // 含已有 addedApiTokenIds 时二次调用同样保持引用级幂等
    const withExistingApiOnce = migrateLegacyGeminiPersistedState({
      ...rawPersisted,
      addedApiTokenIds: ['tok-existing']
    })
    const withExistingApiTwice = migrateLegacyGeminiPersistedState(withExistingApiOnce)
    expect(withExistingApiTwice).toBe(withExistingApiOnce)
    expect(withExistingApiOnce.addedApiTokenIds).toEqual(['tok-existing'])

    // 旧 3 元组 gemini-desktop 草稿键迁入 gemini-web
    const legacy3Tuple = JSON.stringify(['wt-1', 'sess-1', 'gemini-desktop'])
    const new3Tuple = JSON.stringify(['wt-1', 'sess-1', 'gemini-web'])
    localStorage.setItem(
      'coco-composer-drafts-v1',
      JSON.stringify({ [legacy3Tuple]: { text: '旧桌面草稿', files: [] } })
    )
    rehydrateSessionDraftsFromStorage()
    expect(useSessionDrafts.getState()[new3Tuple]?.text).toBe('旧桌面草稿')
    expect(useSessionDrafts.getState()[legacy3Tuple]).toBeUndefined()
  })

  it('5B-04：Composer 底部条展示官方额度入口并可真实打开浮窗、手动刷新，全程不走通用 rateLimits', async () => {
    const initialSnap = buildOfficialUsage({ remainingPercent: 64, usedPercent: 36 })
    const refreshedSnap = buildOfficialUsage({ remainingPercent: 58, usedPercent: 42 })
    useCocoGeminiDesktopBridgeStore.setState({ officialUsage: initialSnap })

    const openUsagePopover = vi.fn().mockResolvedValue(initialSnap)
    const refreshOfficialUsage = vi.fn().mockResolvedValue({ ok: true, snapshot: refreshedSnap })
    const fetchRateLimits = vi.fn().mockResolvedValue(undefined)
    const refreshRateLimits = vi.fn().mockResolvedValue(undefined)
    useAppStore.setState({ fetchRateLimits, refreshRateLimits })

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          onBridgeEvent: vi.fn(() => vi.fn()),
          openUsagePopover,
          refreshOfficialUsage
        },
        skills: {
          discover: vi.fn().mockResolvedValue([]),
          listManagedInstalls: vi.fn().mockResolvedValue([])
        }
      }
    })

    render(
      <CocoCodexComposer
        currentAgent={GEMINI_DESKTOP_BUILTIN_AGENT}
        projectName="coco"
        branchName="main"
        workDir="D:/repo"
        geminiDesktopStatus={buildStatus()}
        onOpenGeminiDesktopHealthModal={vi.fn()}
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        onUserMessageSent={vi.fn()}
        onExecuteAgentPrompt={vi.fn()}
      />
    )

    const quotaBtn = screen.getByTestId('gemini-desktop-quota-trigger')
    expect(quotaBtn.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByTestId('gemini-desktop-health-entry')).toBeTruthy()

    fireEvent.click(quotaBtn)
    await waitFor(() => expect(openUsagePopover).toHaveBeenCalledTimes(1))
    expect(quotaBtn.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Gemini 网页端（官方额度）')).toBeTruthy()
    expect(screen.getAllByText('剩余 64%').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByLabelText('按需刷新本机额度'))
    await waitFor(() => expect(refreshOfficialUsage).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getAllByText('剩余 58%').length).toBeGreaterThan(0))

    expect(fetchRateLimits).not.toHaveBeenCalled()
    expect(refreshRateLimits).not.toHaveBeenCalled()
  })

  it('5B-05：旧 gemini（CLI/API）与独立 api:<tokenId> 绝不误显示网页端官方额度，切回 gemini-web 正常展示', async () => {
    const webSnap = buildOfficialUsage({ remainingPercent: 64, usedPercent: 36 })
    useCocoGeminiDesktopBridgeStore.setState({ officialUsage: webSnap })

    const openUsagePopover = vi.fn().mockResolvedValue(webSnap)
    const refreshOfficialUsage = vi.fn().mockResolvedValue({ ok: true, snapshot: webSnap })
    const fetchRateLimits = vi.fn().mockResolvedValue(undefined)
    const refreshRateLimits = vi.fn().mockResolvedValue(undefined)
    useAppStore.setState({ fetchRateLimits, refreshRateLimits })

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          onBridgeEvent: vi.fn(() => vi.fn()),
          openUsagePopover,
          refreshOfficialUsage
        },
        skills: {
          discover: vi.fn().mockResolvedValue([]),
          listManagedInstalls: vi.fn().mockResolvedValue([])
        },
        updater: { getVersion: vi.fn().mockResolvedValue('1.2.33') }
      }
    })

    const apiTokenId = 'tok-gemini-5b05'
    const apiAgentId = buildApiAgentId(apiTokenId)
    useCocoApiTokensStore.setState({
      tokens: [
        {
          id: apiTokenId,
          name: 'Gemini API Key',
          provider: 'google',
          baseUrl: 'https://generativelanguage.googleapis.com',
          defaultModel: 'gemini-2.5-pro',
          models: ['gemini-2.5-pro'],
          maskedApiKey: 'AIza***1234',
          enabled: true,
          updatedAt: 1
        }
      ],
      loaded: true,
      loadStatus: 'loaded'
    })
    const legacyGeminiAgent = BUILTIN_COCO_AGENTS.find((a) => a.id === 'gemini')!
    const apiAgent = {
      id: apiAgentId,
      name: 'Gemini API Key',
      kind: 'api' as const,
      iconKind: 'gemini' as const,
      commandOrUrl: 'https://generativelanguage.googleapis.com',
      builtIn: false,
      defaultModel: 'gemini-2.5-pro',
      apiTokenId
    }

    // 1. 旧 gemini（CLI / API）
    useCocoCodexShellStore.setState({
      activeAgentId: 'gemini',
      geminiChannel: 'api',
      addedBuiltinAgentIds: ['gemini', GEMINI_DESKTOP_AGENT_ID],
      addedApiTokenIds: [apiTokenId]
    })
    const railLegacy = render(<CocoCodexRail />)
    fireEvent.click(screen.getByLabelText('当前代理额度'))
    expect(screen.queryByText('Gemini 网页端（官方额度）')).toBeNull()
    expect(screen.queryByText('剩余 64%')).toBeNull()
    expect(openUsagePopover).not.toHaveBeenCalled()
    expect(refreshOfficialUsage).not.toHaveBeenCalled()
    railLegacy.unmount()

    const compLegacy = render(
      <CocoCodexComposer
        currentAgent={legacyGeminiAgent}
        projectName="coco"
        branchName="main"
        workDir="D:/repo"
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        onUserMessageSent={vi.fn()}
        onExecuteAgentPrompt={vi.fn()}
      />
    )
    expect(screen.queryByText(/64%/)).toBeNull()
    expect(openUsagePopover).not.toHaveBeenCalled()
    compLegacy.unmount()

    // 2. 独立 api:<tokenId>
    useCocoCodexShellStore.setState({ activeAgentId: apiAgentId })
    const railApi = render(<CocoCodexRail />)
    fireEvent.click(screen.getByLabelText('当前代理额度'))
    expect(screen.queryByText('Gemini 网页端（官方额度）')).toBeNull()
    expect(screen.queryByText('剩余 64%')).toBeNull()
    expect(openUsagePopover).not.toHaveBeenCalled()
    expect(refreshOfficialUsage).not.toHaveBeenCalled()
    railApi.unmount()

    const compApi = render(
      <CocoCodexComposer
        currentAgent={apiAgent}
        projectName="coco"
        branchName="main"
        workDir="D:/repo"
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        onUserMessageSent={vi.fn()}
        onExecuteAgentPrompt={vi.fn()}
      />
    )
    expect(screen.queryByText(/64%/)).toBeNull()
    expect(openUsagePopover).not.toHaveBeenCalled()
    compApi.unmount()

    // 3. 切回 gemini-web 正常展示与更新
    useCocoCodexShellStore.setState({ activeAgentId: GEMINI_DESKTOP_AGENT_ID })
    render(<CocoCodexRail />)
    fireEvent.click(screen.getByLabelText('当前代理额度'))
    await waitFor(() => expect(openUsagePopover).toHaveBeenCalledTimes(1))
    expect(screen.getByText('Gemini 网页端（官方额度）')).toBeTruthy()
    expect(screen.getAllByText('剩余 64%').length).toBeGreaterThan(0)
  })

  it('5B-06：侧栏悬停/标签、默认模型、未授权、连接异常及回复记录统一呈现网页端身份', () => {
    expect(GEMINI_DESKTOP_BUILTIN_AGENT.defaultModel).toBe('跟随网页端当前模型')
    expect(GEMINI_DESKTOP_FIXED_MODEL_LABEL).toBe('跟随网页端当前模型')

    const createdSession = useCocoCodexShellStore.getState().createSession({
      agentId: GEMINI_DESKTOP_AGENT_ID,
      title: '网页端默认模型校验'
    })
    expect(createdSession.modelId).toBe('跟随网页端当前模型')

    const recorded = useCocoCodexShellStore
      .getState()
      .recordUserMessage('测试消息', { agentId: GEMINI_DESKTOP_AGENT_ID })
    expect(recorded).not.toBeNull()
    const storedMsg = useCocoCodexShellStore.getState().messagesBySession[recorded!.id]?.[0]
    expect(storedMsg?.model).toBe('跟随网页端当前模型')

    const stream = createBridgeStream('req-web-1', createdSession.id, '回复中')
    expect(stream.modelId).toBe('跟随网页端当前模型')

    // 侧栏悬停与元标签
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        ...window.api,
        preflight: {
          detectAgents: vi.fn().mockResolvedValue([])
        }
      }
    })
    const sidebar = render(
      <CocoSidebarAgentList
        allAgents={[GEMINI_DESKTOP_BUILTIN_AGENT]}
        activeAgentId={GEMINI_DESKTOP_AGENT_ID}
        onOpenCustomAgent={vi.fn()}
        onOpenDetectModal={vi.fn()}
        onSelectAgent={vi.fn()}
        onRemoveAgent={vi.fn()}
      />
    )
    const selectBtn = sidebar.getByTitle('Gemini 网页端 · 隔离通道')
    expect(selectBtn.textContent).toContain('网页端')
    expect(selectBtn.textContent).not.toContain('桌面端')
    sidebar.unmount()

    // 左侧官方链接按钮
    const leftControls = render(
      <CocoGeminiDesktopLeftControls
        deepResearchEnabled={false}
        onPickTextFiles={vi.fn()}
        onToggleDeepResearch={vi.fn()}
        onOpenOfficialApp={vi.fn()}
      />
    )
    const officialBtn = leftControls.getByTestId('gemini-desktop-open-official')
    expect(officialBtn.getAttribute('title')).toBe('打开或切换到官方 Gemini 网页端')
    expect(officialBtn.textContent).toContain('去官方网页端')
    leftControls.unmount()

    // 底部条：未授权 / 非对话页 / 连接待检查
    const footer = render(
      <CocoGeminiDesktopFooterBar status={buildStatus()} uiMode="chat" consentAccepted={false} />
    )
    expect(footer.getByTestId('gemini-desktop-footer-strip').textContent).toBe(
      '等待网页端桥接风险确认'
    )
    footer.rerender(
      <CocoGeminiDesktopFooterBar
        status={buildStatus({
          barState: 'tripped_or_not_ready',
          lastHealth: {
            checkedAt: Date.now(),
            allPassed: false,
            items: [],
            pageView: 'non_chat_page',
            nonChatPageName: 'Settings',
            safetyState: 'ok',
            barState: 'tripped_or_not_ready',
            summary: '当前停留在 Settings'
          }
        })}
        uiMode="chat"
        consentAccepted={true}
      />
    )
    expect(footer.getByTestId('gemini-desktop-footer-strip').textContent).toBe(
      '网页端停留在非对话页（Settings）'
    )
    footer.rerender(
      <CocoGeminiDesktopFooterBar
        status={buildStatus({ barState: 'tripped_or_not_ready' })}
        uiMode="chat"
        consentAccepted={true}
      />
    )
    expect(footer.getByTestId('gemini-desktop-footer-strip').textContent).toBe('网页端连接待检查')
    footer.unmount()

    // 状态条：未授权 & 非对话页折叠态
    const statusHandlers = {
      checkingHealth: false,
      isStreaming: false,
      cooldownRemainingSec: 0,
      elapsedSec: 0,
      unknownSendResult: false,
      onOpenRiskModal: vi.fn(),
      onOpenHealthModal: vi.fn(),
      onRecheck: vi.fn(),
      onRevokeConsent: vi.fn(),
      onStopGeneration: vi.fn()
    }
    const statusBar = render(
      <CocoGeminiDesktopStatusBar
        status={buildStatus()}
        consentAccepted={false}
        {...statusHandlers}
      />
    )
    expect(statusBar.getByTestId('gemini-bridge-bar').textContent).toContain(
      '尚未启用网页端桥接授权'
    )
    statusBar.rerender(
      <CocoGeminiDesktopStatusBar
        status={buildStatus({
          barState: 'tripped_or_not_ready',
          lastHealth: {
            checkedAt: Date.now(),
            allPassed: false,
            items: [],
            pageView: 'non_chat_page',
            nonChatPageName: 'Settings',
            safetyState: 'ok',
            barState: 'tripped_or_not_ready',
            summary: '当前停留在 Settings'
          }
        })}
        consentAccepted={true}
        {...statusHandlers}
      />
    )
    expect(statusBar.getByTestId('gemini-bridge-bar').textContent).toContain(
      '网页端当前在非对话页（Settings）'
    )
    fireEvent.click(statusBar.getByTestId('gemini-bridge-bar-dismiss'))
    expect(statusBar.getByTestId('gemini-bridge-bar-collapsed').textContent).toContain(
      '网页端停留在非对话页 · 点击展开'
    )
  })

  it('5B-06 回归：只读条、状态栏/修复指引、桥接事件、输入控件与模型选择器全程展示网页端身份，无桌面端/桌面 2/原生无障碍残留', () => {
    const legacyPhraseRe = /桌面端|桌面\s*2|原生无障碍/

    // 1. 未授权与冻结态只读条
    const unconsentedBar = render(
      <CocoGeminiChannelReadonlyBar
        isolation={{
          readonly: true,
          reason: 'desktop-bridge-consent-required',
          activeChannel: 'desktop-bridge',
          sessionChannel: 'desktop-bridge'
        }}
        onCreateNewSession={vi.fn()}
        onOpenRiskModal={vi.fn()}
      />
    )
    const unconsentedText = unconsentedBar.getByTestId('gemini-readonly-bar').textContent
    expect(unconsentedText).toContain('网页端')
    expect(unconsentedText).not.toMatch(legacyPhraseRe)
    unconsentedBar.unmount()

    const frozenBar = render(
      <CocoGeminiChannelReadonlyBar
        isolation={{
          readonly: true,
          reason: 'desktop-bridge-session-frozen',
          activeChannel: 'desktop-bridge',
          sessionChannel: 'desktop-bridge',
          freezeReason: '页面已切换'
        }}
        onCreateNewSession={vi.fn()}
        onOpenRiskModal={vi.fn()}
      />
    )
    const frozenText = frozenBar.getByTestId('gemini-readonly-bar').textContent
    expect(frozenText).toContain('网页端')
    expect(frozenText).not.toMatch(legacyPhraseRe)
    frozenBar.unmount()

    // 2. 非对话页、故障态修复指引、状态栏与桥接事件落盘
    const nonChatRemediation = resolveGeminiDesktopRemediation({
      status: buildStatus({
        barState: 'tripped_or_not_ready',
        lastHealth: {
          checkedAt: Date.now(),
          allPassed: false,
          items: [],
          pageView: 'non_chat_page',
          nonChatPageName: 'Extensions',
          safetyState: 'ok',
          barState: 'tripped_or_not_ready',
          summary: ''
        }
      })
    })
    expect(nonChatRemediation?.summary).toContain('官方网页端')
    expect(nonChatRemediation?.summary).not.toMatch(legacyPhraseRe)

    const loginRemediation = resolveGeminiDesktopRemediation({
      status: buildStatus({
        barState: 'tripped_or_not_ready',
        circuit: { tripped: true, reasonCode: 'auth_wall' }
      })
    })
    expect(loginRemediation?.summary).toContain('官方 Gemini 网页端')
    expect(loginRemediation?.summary).not.toMatch(legacyPhraseRe)

    const isolationRemediation = resolveGeminiDesktopRemediation({
      status: buildStatus({
        barState: 'tripped_or_not_ready',
        circuit: { tripped: true, reasonCode: 'desktop_not_isolated' }
      })
    })
    expect(isolationRemediation?.summary).toContain('官方 Gemini 网页端')
    expect(isolationRemediation?.summary).not.toMatch(legacyPhraseRe)

    const openRemediation = resolveGeminiDesktopRemediation({
      status: buildStatus({
        barState: 'tripped_or_not_ready',
        circuit: { tripped: true, reasonCode: 'minimized' }
      })
    })
    expect(openRemediation?.summary).toContain('官方 Gemini 网页端')
    expect(openRemediation?.summary).not.toMatch(legacyPhraseRe)

    const statusHandlers = {
      checkingHealth: false,
      cooldownRemainingSec: 0,
      elapsedSec: 5,
      onOpenRiskModal: vi.fn(),
      onOpenHealthModal: vi.fn(),
      onRecheck: vi.fn(),
      onRevokeConsent: vi.fn(),
      onStopGeneration: vi.fn()
    }
    const statusView = render(
      <CocoGeminiDesktopStatusBar
        status={buildStatus({ barState: 'busy_or_cooldown' })}
        consentAccepted={true}
        isStreaming={true}
        unknownSendResult={true}
        {...statusHandlers}
      />
    )
    const streamingBarText = statusView.getByTestId('gemini-bridge-bar').textContent
    expect(streamingBarText).toContain('网页端后台生成中')
    expect(streamingBarText).not.toMatch(legacyPhraseRe)
    const unknownNoticeText = statusView.getByTestId('gemini-unknown-send-notice').textContent
    expect(unknownNoticeText).toContain('官方网页端')
    expect(unknownNoticeText).not.toMatch(legacyPhraseRe)
    statusView.unmount()

    const session = useCocoCodexShellStore.getState().createSession({
      agentId: GEMINI_DESKTOP_AGENT_ID,
      title: '网页端事件会话'
    })
    const toastWarnSpy = vi.spyOn(toast, 'warning').mockImplementation(() => '')
    handleGeminiDesktopBridgeEvent({
      type: 'send_unknown',
      requestId: 'req-unk',
      sessionId: session.id,
      message: ''
    })
    handleGeminiDesktopBridgeEvent({
      type: 'error',
      requestId: 'req-err',
      sessionId: session.id,
      code: 'bridge_read_failed',
      message: ''
    })
    handleGeminiDesktopBridgeEvent({
      type: 'completed',
      requestId: 'req-ok',
      sessionId: session.id,
      replyText: '网页端正式回复',
      anchor: { processInstanceId: 'web:1', transcriptFingerprint: 'fp-1', boundAt: 1000 }
    })
    handleGeminiDesktopBridgeEvent({
      type: 'session_frozen',
      sessionId: session.id,
      reason: '窗口已重启'
    })
    const eventMsgs = useCocoCodexShellStore.getState().messagesBySession[session.id] ?? []
    expect(eventMsgs).toHaveLength(3)
    expect(eventMsgs[0]?.error).toContain('官方网页端')
    expect(eventMsgs[0]?.error).not.toMatch(legacyPhraseRe)
    expect(eventMsgs[0]?.model).toBe(GEMINI_DESKTOP_FIXED_MODEL_LABEL)
    expect(eventMsgs[1]?.error).toContain('网页端桥接回复读取失败')
    expect(eventMsgs[1]?.error).not.toMatch(legacyPhraseRe)
    expect(eventMsgs[2]?.content).toBe('网页端正式回复')
    expect(eventMsgs[2]?.agentId).toBe(GEMINI_DESKTOP_AGENT_ID)
    expect(eventMsgs[2]?.model).toBe(GEMINI_DESKTOP_FIXED_MODEL_LABEL)
    expect(String(toastWarnSpy.mock.calls[0]?.[0] ?? '')).toContain('官方网页端')
    expect(String(toastWarnSpy.mock.calls[0]?.[0] ?? '')).not.toMatch(legacyPhraseRe)

    // 3. 正常输入/生成中/阻断态视图状态与左侧控件提示
    const readyView = resolveCocoComposerGeminiViewState({
      isApiAgent: false,
      isGeminiAgent: false,
      isGeminiDesktopAgent: true,
      geminiChannel: 'desktop-bridge',
      status: buildStatus({ barState: 'ready' }),
      streaming: false
    })
    const streamingView = resolveCocoComposerGeminiViewState({
      isApiAgent: false,
      isGeminiAgent: false,
      isGeminiDesktopAgent: true,
      geminiChannel: 'desktop-bridge',
      status: buildStatus({ barState: 'busy_or_cooldown' }),
      streaming: true
    })
    const blockedView = resolveCocoComposerGeminiViewState({
      isApiAgent: false,
      isGeminiAgent: false,
      isGeminiDesktopAgent: true,
      geminiChannel: 'desktop-bridge',
      status: buildStatus({ barState: 'tripped_or_not_ready' }),
      streaming: false
    })
    for (const viewState of [readyView, streamingView, blockedView]) {
      expect(viewState.placeholder).not.toMatch(legacyPhraseRe)
      expect(viewState.sendTitle ?? '').not.toMatch(legacyPhraseRe)
    }
    expect(readyView.placeholder).toContain('Gemini 网页端')
    expect(readyView.sendTitle).toContain('官方 Gemini 网页端')
    expect(streamingView.placeholder).toContain('网页端后台生成回复中')
    expect(blockedView.sendTitle).toContain('网页端桥接')

    const controlsView = render(
      <CocoGeminiDesktopLeftControls
        deepResearchEnabled={false}
        onPickTextFiles={vi.fn()}
        onToggleDeepResearch={vi.fn()}
        onOpenOfficialApp={vi.fn()}
      />
    )
    const switcher = controlsView.getByTestId('gemini-desktop-mode-switcher')
    const chatBtn = controlsView.getByTestId('gemini-desktop-mode-chat')
    const taskBtn = controlsView.getByTestId('gemini-desktop-mode-task')
    const deepResearchBtn = controlsView.getByTestId('gemini-desktop-deep-research-toggle')
    expect(switcher.getAttribute('aria-label')).toBe('网页端工作模式切换')
    for (const titleVal of [
      chatBtn.getAttribute('title') ?? '',
      taskBtn.getAttribute('title') ?? '',
      deepResearchBtn.getAttribute('title') ?? ''
    ]) {
      expect(titleVal).toContain('官方网页端')
      expect(titleVal).not.toMatch(legacyPhraseRe)
    }
    controlsView.unmount()

    // 4. 模型选择器空列表态
    const picker = render(
      <CocoGeminiDesktopModelPicker
        controls={null}
        onRefreshControls={vi.fn()}
        onSelectModel={vi.fn()}
      />
    )
    const trigger = picker.getByTestId('gemini-desktop-model-trigger')
    expect(trigger.getAttribute('title')).toContain('官方 Gemini 网页端')
    expect(trigger.getAttribute('title')).not.toMatch(legacyPhraseRe)
    fireEvent.click(trigger)
    const popover = picker.getByTestId('gemini-desktop-model-popover')
    expect(popover.textContent).toContain('网页端模型')
    expect(popover.textContent).not.toMatch(legacyPhraseRe)
    expect(picker.getByLabelText('刷新网页端模型列表')).toBeTruthy()
    expect(picker.getByTestId('gemini-desktop-model-empty').textContent).toContain(
      '未读取到网页端模型'
    )
    toastWarnSpy.mockRestore()
    picker.unmount()
  })
})
