// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  GEMINI_DESKTOP_BRIDGE_MAX_CHARS,
  type GeminiDesktopHealthReport,
  type GeminiDesktopStatusSnapshot
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import {
  discardGeminiDesktopBridgeSession,
  ensureGeminiDesktopBridgeListener,
  GEMINI_DESKTOP_FIXED_MODEL_LABEL,
  handleGeminiDesktopBridgeEvent,
  sendGeminiDesktopBridgePrompt,
  stopGeminiDesktopBridgeGeneration,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-client'
import {
  useCocoGeminiDesktopBridge,
  useGeminiDesktopBridgeLifecycle
} from './use-coco-gemini-desktop-bridge'
import { CocoGeminiDesktopRiskModal, CocoGeminiDesktopStatusBar } from './CocoGeminiChannelControls'
import { CocoComposerRightControls } from './CocoComposerTray'
import { resolveCocoComposerGeminiViewState } from './coco-composer-gemini-view'
import { CocoGeminiDesktopFooterBar } from './CocoGeminiDesktopComposerControls'
import { buildCocoAutomationCreateInput } from './coco-automations-helper'
import { toPipelineCustomAgentHints } from './coco-bot-team-helper'
import { resolveSupportedNativeBotAgent } from './coco-team-agent-policy'
import { GEMINI_DESKTOP_AGENT_ID, buildBuiltinCocoAgentEntry } from './coco-agent-catalog'
import {
  buildCrossModelReviewRequest,
  dispatchAutoReviewFollowUp,
  isGeminiDesktopBridgeReviewBlocked
} from './coco-cross-review-helpers'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { getIntlLocale } from '@/i18n/i18n'

function buildHealthReport(allPassed: boolean): GeminiDesktopHealthReport {
  return {
    checkedAt: Date.now(),
    allPassed,
    safetyState: 'ok',
    barState: allPassed ? 'ready' : 'tripped_or_not_ready',
    summary: allPassed ? '7 项体检全部通过' : '窗口未置于桌面 2',
    items: [
      { id: 'binary_integrity', label: '小组件哈希完整', status: 'pass', detail: 'OK' },
      { id: 'official_process', label: '官方进程与签名', status: 'pass', detail: 'OK' },
      {
        id: 'virtual_desktop',
        label: '位于虚拟桌面 2',
        status: allPassed ? 'pass' : 'fail',
        detail: allPassed ? 'OK' : '当前在桌面 1',
        ...(allPassed ? {} : { actionHint: '请将 Gemini 窗口拖到虚拟桌面 2' })
      },
      { id: 'window_visible', label: '运行且未最小化', status: 'pass', detail: 'OK' },
      { id: 'chat_mode', label: '处于纯对话模式', status: 'pass', detail: 'OK' },
      { id: 'editor_ready', label: '输入框空闲可用', status: 'pass', detail: 'OK' },
      { id: 'safety_clear', label: '无验证码与限流异常', status: 'pass', detail: 'OK' }
    ]
  }
}

function buildStatusSnapshot(
  overrides: Partial<GeminiDesktopStatusSnapshot> = {}
): GeminiDesktopStatusSnapshot {
  return {
    platform: 'win32',
    consent: {
      accepted: true,
      version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
      acceptedAt: Date.now()
    },
    quota: {
      hourlyUsed: 2,
      hourlyLimit: 15,
      dailyUsed: 5,
      dailyLimit: 40,
      cooldownRemainingMs: 0,
      inFlight: false
    },
    circuit: { tripped: false },
    lastHealth: buildHealthReport(true),
    barState: 'ready',
    unknownSendSessionIds: [],
    ...overrides
  }
}

function resetStores(): void {
  useCocoGeminiDesktopBridgeStore.getState().resetForTests()
  useCocoCodexShellStore.setState({
    activeAgentId: 'gemini',
    addedBuiltinAgentIds: ['gemini'],
    geminiChannel: 'desktop-bridge',
    geminiDesktopBridgeConsent: {
      accepted: true,
      acceptedAt: Date.now(),
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION_FALLBACK
    },
    recentSessions: [],
    messagesBySession: {},
    activeSessionId: null
  })
}

const GEMINI_DESKTOP_RISK_CONSENT_VERSION_FALLBACK = GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION

afterEach(() => {
  cleanup()
  resetStores()
  Reflect.deleteProperty(window, 'api')
  vi.restoreAllMocks()
})

describe('Wave 2B 前端桥接客户端：WAL 事务、增量回显、停止与删会话止损', () => {
  it('超 8000 字符直接前端拒发且保留草稿，不调用主进程 IPC', async () => {
    resetStores()
    const sendMessage = vi.fn()
    Object.defineProperty(window, 'api', {
      value: { geminiDesktop: { sendMessage } },
      configurable: true
    })

    const res = await sendGeminiDesktopBridgePrompt({
      session: null,
      text: 'a'.repeat(GEMINI_DESKTOP_BRIDGE_MAX_CHARS + 1)
    })
    expect(res).toEqual({ ok: false, clearDraft: false })
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it('WAL 预检失败保留草稿且不污染消息列表；WAL 确认成功后清草稿、绑定锚点并走增量回显到落盘', async () => {
    resetStores()
    const anchor = {
      processInstanceId: '4321:999',
      transcriptFingerprint: 'digest-1',
      boundAt: Date.now()
    }
    const sendMessage = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        code: 'HEALTH_FAILED',
        message: '窗口未在桌面 2',
        preserveDraft: true
      })
      .mockResolvedValueOnce({
        ok: true,
        requestId: 'req-1',
        sessionId: 'sess-1',
        anchor
      })
    const getStatus = vi.fn().mockResolvedValue(buildStatusSnapshot())
    Object.defineProperty(window, 'api', {
      value: {
        geminiDesktop: {
          sendMessage,
          getStatus,
          onBridgeEvent: vi.fn(() => vi.fn())
        }
      },
      configurable: true
    })

    // 1. 失败时不记消息、保留草稿
    const failed = await sendGeminiDesktopBridgePrompt({ session: null, text: '你好桌面端' })
    expect(failed).toEqual({ ok: false, clearDraft: false })
    expect(useCocoCodexShellStore.getState().recentSessions).toHaveLength(0)

    // 2. 确认发送成功后才记用户消息、清草稿、绑双锚点并建流式条目
    const okRes = await sendGeminiDesktopBridgePrompt({ session: null, text: '你好桌面端' })
    expect(okRes.ok).toBe(true)
    expect(okRes.clearDraft).toBe(true)
    const sessionId = okRes.sessionId!
    const created = useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === sessionId)
    expect(created?.geminiChannel).toBe('desktop-bridge')
    expect(created?.geminiDesktopAnchor).toEqual(anchor)
    expect(
      useCocoGeminiDesktopBridgeStore.getState().activeStreamBySession[sessionId]?.requestId
    ).toBe('req-1')

    // 3. 1–2 秒增量回显 -> 完成落盘
    handleGeminiDesktopBridgeEvent({
      type: 'reply_chunk',
      sessionId,
      requestId: 'req-1',
      replyText: '第一段增量...',
      busy: true
    })
    expect(useCocoGeminiDesktopBridgeStore.getState().activeStreamBySession[sessionId]?.text).toBe(
      '第一段增量...'
    )

    handleGeminiDesktopBridgeEvent({
      type: 'completed',
      sessionId,
      requestId: 'req-1',
      replyText: '第一段增量...最终完整回复',
      anchor: { ...anchor, transcriptFingerprint: 'digest-2' }
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().activeStreamBySession[sessionId]
    ).toBeUndefined()
    const msgs = useCocoCodexShellStore.getState().messagesBySession[sessionId] ?? []
    expect(msgs.at(-1)?.role).toBe('assistant')
    expect(msgs.at(-1)?.content).toBe('第一段增量...最终完整回复')
    expect(msgs.at(-1)?.model).toBe(GEMINI_DESKTOP_FIXED_MODEL_LABEL)
  })

  it('发送结果未知标红且严禁自动重发；停止与删除会话立即止损并丢弃迟到回调', async () => {
    resetStores()
    const stopGeneration = vi.fn().mockResolvedValue(undefined)
    const cancelSessionWait = vi.fn().mockResolvedValue(undefined)
    const sendMessage = vi.fn().mockResolvedValue({
      ok: false,
      code: 'SEND_RESULT_UNKNOWN',
      message: '点击发送后超时，发送结果未知',
      preserveDraft: false,
      unknownSendResult: true
    })
    Object.defineProperty(window, 'api', {
      value: {
        geminiDesktop: {
          sendMessage,
          stopGeneration,
          cancelSessionWait,
          getStatus: vi.fn().mockResolvedValue(buildStatusSnapshot()),
          onBridgeEvent: vi.fn(() => vi.fn())
        }
      },
      configurable: true
    })

    const unknownRes = await sendGeminiDesktopBridgePrompt({ session: null, text: '检查订单' })
    expect(unknownRes.ok).toBe(false)
    expect(unknownRes.clearDraft).toBe(true)
    const sid = unknownRes.sessionId!
    expect(
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === sid)
        ?.geminiDesktopUnknownSend
    ).toBe(true)

    stopGeminiDesktopBridgeGeneration(sid)
    expect(stopGeneration).toHaveBeenCalledWith(sid)

    // 删除会话触发 cancelSessionWait，且迟到 completed 绝不能重新写入幽灵消息
    const countBeforeDiscard = (useCocoCodexShellStore.getState().messagesBySession[sid] ?? [])
      .length
    discardGeminiDesktopBridgeSession(sid)
    expect(cancelSessionWait).toHaveBeenCalledWith(sid)

    handleGeminiDesktopBridgeEvent({
      type: 'completed',
      sessionId: sid,
      requestId: 'req-late',
      replyText: '迟到的幽灵回复',
      anchor: { processInstanceId: '1:1', transcriptFingerprint: 'x', boundAt: 1 }
    })
    expect((useCocoCodexShellStore.getState().messagesBySession[sid] ?? []).length).toBe(
      countBeforeDiscard
    )
  })

  it('收到 session_frozen 事件后立刻冻结旧会话为只读并清理活跃流', () => {
    resetStores()
    const created = useCocoCodexShellStore.getState().recordUserMessage('先发一条')!
    handleGeminiDesktopBridgeEvent({
      type: 'reply_chunk',
      sessionId: created.id,
      requestId: 'req-freeze',
      replyText: '半截回复',
      busy: true
    })
    handleGeminiDesktopBridgeEvent({
      type: 'session_frozen',
      sessionId: created.id,
      reason: '桌面 2 已切换聊天'
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().activeStreamBySession[created.id]
    ).toBeUndefined()
    expect(
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === created.id)
        ?.geminiDesktopFrozenReason
    ).toBe('桌面 2 已切换聊天')
  })

  it('P1#11: 异步发送返回期间切换至会话 B 或删除会话 A 时，绝不写错会话也不复活已删会话', async () => {
    resetStores()
    const sessA = useCocoCodexShellStore.getState().recordUserMessage('A 的首条消息')!
    const sessB = useCocoCodexShellStore.getState().createSession({
      title: '会话 B',
      agentId: 'gemini',
      geminiChannel: 'desktop-bridge'
    })
    let resolveSend!: (val: unknown) => void
    const cancelSpy = vi.fn().mockResolvedValue({ ok: true, cancelledActiveRun: true })
    Object.defineProperty(window, 'api', {
      value: {
        geminiDesktop: {
          getStatus: vi.fn().mockResolvedValue(buildStatusSnapshot()),
          sendMessage: vi.fn().mockImplementation(
            () =>
              new Promise((resolve) => {
                resolveSend = resolve
              })
          ),
          cancelSessionWait: cancelSpy,
          onBridgeEvent: vi.fn().mockReturnValue(() => {})
        }
      },
      configurable: true
    })

    // 1. 发送开始时目标是 sessA，期间用户切换到 sessB
    const sendPromiseA = sendGeminiDesktopBridgePrompt({ session: sessA, text: '发给 A 的续聊' })
    useCocoCodexShellStore.getState().selectSession(sessB.id)
    resolveSend({
      ok: true,
      requestId: 'req-a-2',
      sessionId: sessA.id,
      anchor: { processInstanceId: '10:1', transcriptFingerprint: 'fp-a-2', boundAt: 2 },
      clearDraft: true,
      quota: buildStatusSnapshot().quota
    })
    const resA = await sendPromiseA
    expect(resA.ok).toBe(true)
    expect(resA.sessionId).toBe(sessA.id)
    const msgsA = useCocoCodexShellStore.getState().messagesBySession[sessA.id] ?? []
    const msgsB = useCocoCodexShellStore.getState().messagesBySession[sessB.id] ?? []
    expect(msgsA.some((m) => m.content === '发给 A 的续聊')).toBe(true)
    expect(msgsB).toHaveLength(0)

    // 2. 发送开始时目标是 sessB，期间用户删除了 sessB
    const sendPromiseB = sendGeminiDesktopBridgePrompt({ session: sessB, text: '发给已删 B' })
    discardGeminiDesktopBridgeSession(sessB.id)
    useCocoCodexShellStore.getState().deleteSession(sessB.id)
    resolveSend({
      ok: true,
      requestId: 'req-b-1',
      sessionId: sessB.id,
      anchor: { processInstanceId: '10:1', transcriptFingerprint: 'fp-b-1', boundAt: 3 },
      clearDraft: true,
      quota: buildStatusSnapshot().quota
    })
    const resB = await sendPromiseB
    expect(resB.ok).toBe(false)
    expect(useCocoCodexShellStore.getState().recentSessions.some((s) => s.id === sessB.id)).toBe(
      false
    )
    expect(cancelSpy).toHaveBeenCalledWith(sessB.id)
  })

  it('P1#12 & #13: 离开聊天页切到健康中心期间仍能收齐 completed 终态；stopped 同步新锚点', () => {
    resetStores()
    let bridgeListener: ((ev: unknown) => void) | null = null
    Object.defineProperty(window, 'api', {
      value: {
        geminiDesktop: {
          getStatus: vi.fn().mockResolvedValue(buildStatusSnapshot()),
          onBridgeEvent: vi.fn((cb: (ev: unknown) => void) => {
            bridgeListener = cb
            return () => {
              bridgeListener = null
            }
          })
        }
      },
      configurable: true
    })

    const sess = useCocoCodexShellStore.getState().recordUserMessage('切页防丢终态')!
    useCocoGeminiDesktopBridgeStore.setState({
      activeStreamBySession: {
        [sess.id]: {
          requestId: 'req-nav',
          sessionId: sess.id,
          agentId: 'gemini',
          tokenId: 'desktop-bridge:local',
          modelId: GEMINI_DESKTOP_FIXED_MODEL_LABEL,
          text: '流式前半',
          reasoning: '',
          startedAt: Date.now()
        }
      },
      requestToSession: { 'req-nav': sess.id }
    })

    function ShellRoot({ showChat }: { showChat: boolean }) {
      useGeminiDesktopBridgeLifecycle()
      return showChat ? <ChatLeaf sessionId={sess.id} /> : <div>health-center</div>
    }
    function ChatLeaf({ sessionId }: { sessionId: string }) {
      useCocoGeminiDesktopBridge({ enabled: true, activeSessionId: sessionId })
      return <div>chat-stage</div>
    }

    ensureGeminiDesktopBridgeListener()
    const { rerender } = render(<ShellRoot showChat={true} />)
    // Simulate navigating away from chat stage to Health Center.
    rerender(<ShellRoot showChat={false} />)
    expect(bridgeListener).not.toBeNull()
    bridgeListener!({
      type: 'completed',
      requestId: 'req-nav',
      sessionId: sess.id,
      replyText: '后台完整终态回复',
      anchor: { processInstanceId: '10:1', transcriptFingerprint: 'fp-nav-done', boundAt: 10 }
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().activeStreamBySession[sess.id]
    ).toBeUndefined()
    expect(
      (useCocoCodexShellStore.getState().messagesBySession[sess.id] ?? []).some(
        (m) => m.role === 'assistant' && m.content === '后台完整终态回复'
      )
    ).toBe(true)

    // P1#13: stopped event updates session anchor.
    handleGeminiDesktopBridgeEvent({
      type: 'stopped',
      requestId: 'req-stop',
      sessionId: sess.id,
      replyText: '手动停止后的半截回答',
      anchor: { processInstanceId: '10:1', transcriptFingerprint: 'fp-stop-updated', boundAt: 20 }
    })
    expect(
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === sess.id)
        ?.geminiDesktopAnchor?.transcriptFingerprint
    ).toBe('fp-stop-updated')
  })
})

describe('Wave 2B UI 状态条、7 项体检弹窗与控件隔离', () => {
  it('CocoGeminiDesktopStatusBar 完整覆盖 5 态 + 结果未知告警条', () => {
    const handlers = {
      onOpenRiskModal: vi.fn(),
      onOpenHealthModal: vi.fn(),
      onRecheck: vi.fn(),
      onRevokeConsent: vi.fn(),
      onStopGeneration: vi.fn()
    }

    const { rerender } = render(
      <CocoGeminiDesktopStatusBar
        status={buildStatusSnapshot({ barState: 'ready' })}
        consentAccepted={false}
        checkingHealth={false}
        isStreaming={false}
        cooldownRemainingSec={0}
        elapsedSec={0}
        unknownSendResult={false}
        {...handlers}
      />
    )
    expect(screen.getByTestId('gemini-bridge-bar').getAttribute('data-bar-state')).toBe(
      'unconsented'
    )

    rerender(
      <CocoGeminiDesktopStatusBar
        status={buildStatusSnapshot({ barState: 'ready' })}
        consentAccepted={true}
        checkingHealth={false}
        isStreaming={true}
        cooldownRemainingSec={0}
        elapsedSec={12}
        unknownSendResult={false}
        {...handlers}
      />
    )
    expect(screen.getByTestId('gemini-bridge-bar').textContent).toContain('已用 12s / 180s')
    fireEvent.click(screen.getByText('停止等待'))
    expect(handlers.onStopGeneration).toHaveBeenCalledTimes(1)

    rerender(
      <CocoGeminiDesktopStatusBar
        status={buildStatusSnapshot({ barState: 'ready' })}
        consentAccepted={true}
        checkingHealth={false}
        isStreaming={false}
        cooldownRemainingSec={17}
        elapsedSec={0}
        unknownSendResult={false}
        {...handlers}
      />
    )
    expect(screen.getByTestId('gemini-bridge-bar').textContent).toContain('还剩 17 秒')

    rerender(
      <CocoGeminiDesktopStatusBar
        status={buildStatusSnapshot({
          barState: 'tripped_or_not_ready',
          lastHealth: buildHealthReport(false)
        })}
        consentAccepted={true}
        checkingHealth={false}
        isStreaming={false}
        cooldownRemainingSec={0}
        elapsedSec={0}
        unknownSendResult={true}
        {...handlers}
      />
    )
    expect(screen.queryByTestId('gemini-health-card')).toBeNull()
    expect(screen.getByTestId('gemini-bridge-bar').getAttribute('data-bar-state')).toBe(
      'tripped_or_not_ready'
    )
    fireEvent.click(screen.getByTestId('gemini-bridge-open-health'))
    expect(handlers.onOpenHealthModal).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('gemini-bridge-bar-dismiss'))
    expect(screen.queryByTestId('gemini-bridge-bar')).toBeNull()
    const collapsedPill = screen.getByTestId('gemini-bridge-bar-collapsed')
    expect(collapsedPill.getAttribute('data-bar-state')).toBe('tripped_or_not_ready')
    fireEvent.click(collapsedPill)
    expect(screen.getByTestId('gemini-bridge-bar').getAttribute('data-bar-state')).toBe(
      'tripped_or_not_ready'
    )
    // 收起单一故障后若切换为另一单一故障（故障项 ID 变化），轻状态条应自动重新展开
    fireEvent.click(screen.getByTestId('gemini-bridge-bar-dismiss'))
    expect(screen.queryByTestId('gemini-bridge-bar')).toBeNull()
    const altSingleFailReport = buildHealthReport(false)
    altSingleFailReport.items = altSingleFailReport.items.map((item) =>
      item.id === 'virtual_desktop'
        ? { ...item, status: 'pass' }
        : item.id === 'window_visible'
          ? { ...item, status: 'fail', detail: '窗口已最小化' }
          : item
    )
    rerender(
      <CocoGeminiDesktopStatusBar
        status={buildStatusSnapshot({
          barState: 'tripped_or_not_ready',
          lastHealth: altSingleFailReport
        })}
        consentAccepted={true}
        checkingHealth={false}
        isStreaming={false}
        cooldownRemainingSec={0}
        elapsedSec={0}
        unknownSendResult={true}
        {...handlers}
      />
    )
    expect(screen.getByTestId('gemini-bridge-bar').getAttribute('data-bar-state')).toBe(
      'tripped_or_not_ready'
    )
    expect(screen.getByTestId('gemini-unknown-send-notice').textContent).toContain('严禁自动重发')

    // 残留 quota_exhausted 已归并回 ready，不再展示硬限流拦截条
    rerender(
      <CocoGeminiDesktopStatusBar
        status={buildStatusSnapshot({ barState: 'quota_exhausted' })}
        consentAccepted={true}
        checkingHealth={false}
        isStreaming={false}
        cooldownRemainingSec={0}
        elapsedSec={0}
        unknownSendResult={false}
        {...handlers}
      />
    )
    expect(screen.queryByTestId('gemini-bridge-bar')).toBeNull()
    expect(screen.queryByText(/改用官方 API/)).toBeNull()
  })

  it('CocoGeminiDesktopRiskModal 的 risk 模式未勾选禁用、手动勾选可确认、不自动触发体检；探针抛错优雅降级', async () => {
    const onConfirmRisk = vi.fn()
    const onRunHealthCheck = vi.fn().mockResolvedValue(buildHealthReport(true))
    const detectDesktopInstalled = vi
      .fn()
      .mockResolvedValue({ installed: false, platform: 'win32' })
    render(
      <CocoGeminiDesktopRiskModal
        open={true}
        detectDesktopInstalled={detectDesktopInstalled}
        onRunHealthCheck={onRunHealthCheck}
        onClose={vi.fn()}
        onConfirmRisk={onConfirmRisk}
      />
    )
    await waitFor(() => {
      expect(screen.getByTestId('gemini-desktop-probe-status').textContent).toContain('未检测到')
    })
    // F01: risk confirmation mode must never auto-launch web bridge health probe before web-v1 consent.
    expect(onRunHealthCheck).not.toHaveBeenCalled()
    expect(screen.queryByTestId('gemini-health-recheck')).toBeNull()
    const modalBody = screen.getByTestId('gemini-risk-modal-body')
    const modalFoot = screen.getByTestId('gemini-risk-modal-foot')
    const confirmBtn = screen.getByTestId('gemini-risk-confirm')
    const checkbox = screen.getByTestId('gemini-risk-checkbox')
    expect(modalBody.contains(screen.getByTestId('gemini-health-card'))).toBe(true)
    expect(modalFoot.contains(checkbox)).toBe(true)
    expect(modalFoot.contains(confirmBtn)).toBe(true)
    expect(confirmBtn).toBeInstanceOf(HTMLButtonElement)
    expect(checkbox).toBeInstanceOf(HTMLInputElement)
    if (!(confirmBtn instanceof HTMLButtonElement) || !(checkbox instanceof HTMLInputElement)) {
      throw new Error('Expected confirm button and risk checkbox elements')
    }
    expect(confirmBtn.disabled).toBe(true)
    fireEvent.click(confirmBtn)
    expect(onConfirmRisk).not.toHaveBeenCalled()
    fireEvent.click(checkbox)
    expect(checkbox.checked).toBe(true)
    expect(confirmBtn.disabled).toBe(false)
    fireEvent.click(confirmBtn)
    expect(onConfirmRisk).toHaveBeenCalledTimes(1)

    cleanup()
    render(
      <CocoGeminiDesktopRiskModal
        open={true}
        detectDesktopInstalled={vi.fn().mockRejectedValue(new Error('IPC unavailable'))}
        onClose={vi.fn()}
        onConfirmRisk={vi.fn()}
      />
    )
    await waitFor(() => {
      expect(screen.getByTestId('gemini-desktop-probe-status').textContent).toContain('未检测到')
    })
  })

  it('CocoGeminiDesktopRiskModal 的 health 模式展示 7 项体检、支持重检与撤销授权', async () => {
    const onRunHealthCheck = vi.fn().mockResolvedValue(buildHealthReport(true))
    const onRevokeConsent = vi.fn()
    render(
      <CocoGeminiDesktopRiskModal
        open={true}
        mode="health"
        healthReport={buildHealthReport(false)}
        onRunHealthCheck={onRunHealthCheck}
        onRevokeConsent={onRevokeConsent}
        onClose={vi.fn()}
        onConfirmRisk={vi.fn()}
      />
    )
    await waitFor(() => {
      expect(onRunHealthCheck).toHaveBeenCalledWith({ clearCircuit: false })
      const recheckBtn = screen.getByTestId('gemini-health-recheck')
      expect(recheckBtn).toBeInstanceOf(HTMLButtonElement)
      expect(recheckBtn instanceof HTMLButtonElement && recheckBtn.disabled).toBe(false)
    })
    fireEvent.click(screen.getByTestId('gemini-health-recheck'))
    expect(onRunHealthCheck).toHaveBeenCalledWith({ clearCircuit: true })
    fireEvent.click(screen.getByTestId('gemini-consent-revoke'))
    expect(onRevokeConsent).toHaveBeenCalledTimes(1)
  })

  it('桌面端桥接隐藏不适用控件并展示真实桌面端模型入口，超 8000 字禁用发送按钮', () => {
    const view = resolveCocoComposerGeminiViewState({
      isGeminiAgent: true,
      geminiChannel: 'desktop-bridge',
      isApiAgent: false,
      status: buildStatusSnapshot({ barState: 'ready' }),
      streaming: false,
      cooldownSec: 0
    })
    expect(view.isGeminiDesktopBridge).toBe(true)
    expect(view.isPlainTextOnlyChannel).toBe(true)

    render(
      <div>
        <CocoComposerRightControls
          isWebAgent={false}
          isGeminiDesktopBridge={true}
          desktopBridgeMaxChars={GEMINI_DESKTOP_BRIDGE_MAX_CHARS}
          desktopBridgeSendDisabled={false}
          geminiDesktopDetectedModel="Neon"
          openMenu={null}
          currentModelLabel="gemini-2.5-pro"
          supportsEffort={true}
          thinkingLabel="高"
          effortSettable={true}
          fastModeSupported={true}
          fastModeSettable={true}
          fastModeActive={false}
          onToggleFastMode={vi.fn()}
          draft={'x'.repeat(GEMINI_DESKTOP_BRIDGE_MAX_CHARS + 5)}
          embeddedBridge={null}
          onOpenPopover={vi.fn()}
          onSend={vi.fn()}
        />
      </div>
    )
    expect(screen.getByTestId('gemini-desktop-model-trigger').textContent).toContain('Neon')
    expect(screen.queryByText('gemini-2.5-pro')).toBeNull()
    expect(screen.queryByTitle('选择推理强度')).toBeNull()
    expect(screen.getByTestId('gemini-desktop-char-count').textContent).toContain(
      `${GEMINI_DESKTOP_BRIDGE_MAX_CHARS + 5} / ${GEMINI_DESKTOP_BRIDGE_MAX_CHARS.toLocaleString(getIntlLocale())}`
    )
    const sendBtn = screen.getByLabelText('发送消息')
    expect(sendBtn).toBeInstanceOf(HTMLButtonElement)
    expect(sendBtn instanceof HTMLButtonElement && sendBtn.disabled).toBe(true)
  })
})

describe('Wave 2B 全链路防绕过：定时任务与跨模型评审硬拦截', () => {
  it('定时任务构造器对 desktop-bridge 代理硬抛错拦截', () => {
    const forbiddenAgent: TuiAgent = JSON.parse('"desktop-bridge"')
    expect(() =>
      buildCocoAutomationCreateInput({
        name: '非法桌面桥接巡检',
        prompt: 'ping',
        repoId: 'repo-1',
        workspaceMode: 'new_per_run',
        agentId: forbiddenAgent,
        preset: 'daily',
        time: '09:00',
        enableImmediately: true,
        tosApiKeyConfirmed: true
      })
    ).toThrow('Gemini 桌面端桥接')
  })

  it('跨模型评审构造与自动修补跟随对 desktop-bridge 会话与评审者硬拦截，绝不调用 bridge.send', () => {
    resetStores()
    const bridgeSession = useCocoCodexShellStore.getState().recordUserMessage('bridge msg')!
    expect(
      isGeminiDesktopBridgeReviewBlocked({
        authorAgentId: 'gemini',
        sessionId: bridgeSession.id
      })
    ).toBe(true)

    expect(() =>
      buildCrossModelReviewRequest({
        sessionKey: bridgeSession.id,
        workDir: 'd:\\repo',
        targetMode: 'message',
        payload: null,
        authorAgentId: 'codex',
        reviewerModelId: 'desktop-bridge:local',
        focus: 'code-defects',
        includeGitDiff: false,
        customSnippet: '',
        customAgents: []
      })
    ).toThrow('Gemini 桌面端桥接')

    const sendSpy = vi.fn().mockResolvedValue(true)
    dispatchAutoReviewFollowUp({
      guardMode: 'auto-repair',
      record: {
        reviewId: 'rev-1',
        sessionKey: bridgeSession.id,
        workDir: 'd:\\repo',
        targetMode: 'message',
        authorAgentId: 'gemini',
        reviewerModelId: 'codex',
        reviewerLabel: 'Codex',
        reviewerTransport: 'cli',
        focus: 'code-defects',
        includeGitDiff: false,
        triggeredAutomatically: true,
        sameEngineFallback: false,
        status: 'done',
        verdict: 'changes-requested',
        summary: 'need fix',
        findings: [{ severity: 'P0', title: 'bug', detail: 'bad', suggestion: 'fix' }],
        rawMarkdown: '',
        truncatedSections: [],
        gitDiffIncluded: false,
        workspaceClean: true,
        workspaceMutationWarning: null,
        failureClass: null,
        errorMessage: null,
        startedAt: 1,
        finishedAt: 2,
        durationMs: 1
      },
      bridge: { canSend: true, isWorking: false, send: sendSpy },
      autoRepairRoundsUsedRef: { current: 0 },
      nextTurnIsAutoRepairRef: { current: false },
      onAutoRepairTriggered: vi.fn(),
      isCurrent: () => true
    })
    expect(sendSpy).not.toHaveBeenCalled()
  })

  it('独立 gemini-desktop 代理在底部轻字条展示「连接体检」入口并触发回调，无吵闹旧标签', () => {
    const onOpenHealthModal = vi.fn()
    const { rerender } = render(
      <CocoGeminiDesktopFooterBar
        status={buildStatusSnapshot({ barState: 'ready' })}
        consentAccepted={true}
        onOpenHealthModal={onOpenHealthModal}
      />
    )
    const healthBtn = screen.getByTestId('gemini-desktop-health-entry')
    expect(healthBtn.textContent).toContain('连接体检')
    fireEvent.click(healthBtn)
    expect(onOpenHealthModal).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/仅纯文本/)).toBeNull()

    rerender(
      <CocoGeminiDesktopFooterBar
        status={buildStatusSnapshot({ barState: 'ready' })}
        consentAccepted={true}
      />
    )
    expect(screen.queryByTestId('gemini-desktop-health-entry')).toBeNull()
  })

  it('toPipelineCustomAgentHints 与 resolveSupportedNativeBotAgent 彻底排除 gemini-desktop，禁止混入多代理协作与流水线', () => {
    const desktopEntry = buildBuiltinCocoAgentEntry(GEMINI_DESKTOP_AGENT_ID, 'win32')
    expect(desktopEntry.kind).toBe('desktop')

    const cliCustomEntry = {
      id: 'custom-cli-1',
      name: '私有 CLI',
      kind: 'cli' as const,
      iconKind: 'custom' as const,
      commandOrUrl: 'my-cli',
      builtIn: false,
      defaultModel: '__coco_default__'
    }
    const hints = toPipelineCustomAgentHints([desktopEntry, cliCustomEntry])
    expect(hints.map((h) => h.id)).toEqual(['custom-cli-1'])

    expect(resolveSupportedNativeBotAgent(GEMINI_DESKTOP_AGENT_ID)).toBeNull()
    expect(resolveSupportedNativeBotAgent(desktopEntry)).toBeNull()
    expect(resolveSupportedNativeBotAgent('codex')).toBe('codex')
  })

  it('修复 #1 & #2：真实 sendGeminiDesktopBridgePrompt + handleGeminiDesktopBridgeEvent 首发/续聊顺序与断流保正文防重复', async () => {
    resetStores()
    let callIdx = 0
    Object.defineProperty(window, 'api', {
      value: {
        geminiDesktop: {
          getStatus: vi.fn().mockResolvedValue(buildStatusSnapshot()),
          onBridgeEvent: vi.fn(() => vi.fn()),
          sendMessage: vi.fn(async (req: { sessionId: string; text: string }) => {
            callIdx += 1
            const requestId = `req-live-${callIdx}`
            const sessionId = req.sessionId
            // Simulate deferred next-tick stream + terminal emission AFTER IPC returns ok.
            setTimeout(() => {
              if (callIdx === 1) {
                handleGeminiDesktopBridgeEvent({
                  type: 'completed',
                  sessionId,
                  requestId,
                  replyText: '首发快速回复',
                  anchor: {
                    processInstanceId: 'gemini-web',
                    transcriptFingerprint: 'conv-1',
                    boundAt: 100
                  }
                })
              } else {
                handleGeminiDesktopBridgeEvent({
                  type: 'reply_chunk',
                  sessionId,
                  requestId,
                  replyText: '续聊前半',
                  busy: true
                })
                handleGeminiDesktopBridgeEvent({
                  type: 'completed',
                  sessionId,
                  requestId,
                  replyText: '续聊前半+后半长回复',
                  anchor: {
                    processInstanceId: 'gemini-web',
                    transcriptFingerprint: 'conv-1',
                    boundAt: 200
                  }
                })
              }
            }, 0)
            return {
              ok: true,
              requestId,
              sessionId,
              anchor: {
                processInstanceId: 'gemini-web',
                transcriptFingerprint: 'conv-1',
                boundAt: 90
              },
              clearDraft: true,
              quota: buildStatusSnapshot().quota
            }
          })
        }
      },
      configurable: true
    })

    // #1 First-send + follow-up: strict [user, assistant, user, assistant] order and zero leftover stream.
    const first = await sendGeminiDesktopBridgePrompt({ session: null, text: '首发问题' })
    expect(first.ok).toBe(true)
    const sid = first.sessionId!
    await new Promise((r) => setTimeout(r, 15))
    expect(useCocoGeminiDesktopBridgeStore.getState().activeStreamBySession[sid]).toBeUndefined()
    const createdSession = useCocoCodexShellStore
      .getState()
      .recentSessions.find((s) => s.id === sid)!
    const second = await sendGeminiDesktopBridgePrompt({
      session: createdSession,
      text: '续聊问题'
    })
    expect(second.ok).toBe(true)
    await new Promise((r) => setTimeout(r, 15))
    expect(useCocoGeminiDesktopBridgeStore.getState().activeStreamBySession[sid]).toBeUndefined()
    const msgs = useCocoCodexShellStore.getState().messagesBySession[sid] ?? []
    expect(msgs.map((m) => [m.role, m.content])).toEqual([
      ['user', '首发问题'],
      ['assistant', '首发快速回复'],
      ['user', '续聊问题'],
      ['assistant', '续聊前半+后半长回复']
    ])

    // #2 Disconnect partial text: (a) terminal-only text, (b) terminal longer than stream, (c) no-text unknown.
    const sPartialOnly = useCocoCodexShellStore
      .getState()
      .recordUserMessage('仅终态正文', { sessionId: 'sess-p1', strictSessionTarget: true })!
    useCocoGeminiDesktopBridgeStore.setState({
      activeStreamBySession: {
        [sPartialOnly.id]: {
          requestId: 'req-p1',
          sessionId: sPartialOnly.id,
          agentId: 'gemini',
          tokenId: 'desktop-bridge:local',
          modelId: GEMINI_DESKTOP_FIXED_MODEL_LABEL,
          text: '',
          reasoning: '',
          startedAt: Date.now()
        }
      },
      requestToSession: { 'req-p1': sPartialOnly.id }
    })
    handleGeminiDesktopBridgeEvent({
      type: 'error',
      sessionId: sPartialOnly.id,
      requestId: 'req-p1',
      code: 'stream_idle_timeout',
      message: '断流',
      replyText: '终态携带的半截正文'
    })
    handleGeminiDesktopBridgeEvent({
      type: 'session_frozen',
      sessionId: sPartialOnly.id,
      reason: '断流冻结'
    })
    const p1Assistants = (
      useCocoCodexShellStore.getState().messagesBySession[sPartialOnly.id] ?? []
    ).filter((m) => m.role === 'assistant')
    expect(p1Assistants).toHaveLength(1)
    expect(p1Assistants[0]?.content).toBe('终态携带的半截正文')

    // (b) Terminal longer than cached stream -> keep longer terminal text once, freeze session.
    const sLonger = useCocoCodexShellStore
      .getState()
      .recordUserMessage('终态更长', { sessionId: 'sess-p2', strictSessionTarget: true })!
    useCocoGeminiDesktopBridgeStore.setState({
      activeStreamBySession: {
        [sLonger.id]: {
          requestId: 'req-p2',
          sessionId: sLonger.id,
          agentId: 'gemini',
          tokenId: 'desktop-bridge:local',
          modelId: GEMINI_DESKTOP_FIXED_MODEL_LABEL,
          text: '短缓存',
          reasoning: '',
          startedAt: Date.now()
        }
      },
      requestToSession: { 'req-p2': sLonger.id }
    })
    handleGeminiDesktopBridgeEvent({
      type: 'send_unknown',
      sessionId: sLonger.id,
      requestId: 'req-p2',
      message: '未知结果',
      replyText: '更完整的终态保留正文'
    })
    const p2Assistants = (
      useCocoCodexShellStore.getState().messagesBySession[sLonger.id] ?? []
    ).filter((m) => m.role === 'assistant')
    expect(p2Assistants).toHaveLength(1)
    expect(p2Assistants[0]?.content).toBe('更完整的终态保留正文')
    expect(
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === sLonger.id)
        ?.geminiDesktopUnknownSend
    ).toBe(true)

    // (c) No-text send_unknown -> marks unknownSend and records error notice without fabricated text.
    const sEmpty = useCocoCodexShellStore
      .getState()
      .recordUserMessage('无正文未知结果', { sessionId: 'sess-p3', strictSessionTarget: true })!
    handleGeminiDesktopBridgeEvent({
      type: 'send_unknown',
      sessionId: sEmpty.id,
      requestId: 'req-p3',
      message: '发送结果未知'
    })
    const p3Assistants = (
      useCocoCodexShellStore.getState().messagesBySession[sEmpty.id] ?? []
    ).filter((m) => m.role === 'assistant')
    expect(p3Assistants).toHaveLength(1)
    expect(p3Assistants[0]?.content).toBe('')
    expect(p3Assistants[0]?.error).toBe('发送结果未知')
    expect(
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === sEmpty.id)
        ?.geminiDesktopUnknownSend
    ).toBe(true)
  })
})
