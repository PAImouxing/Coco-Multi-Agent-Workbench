// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

const invokeMock = vi.hoisted(() => vi.fn())
const onMock = vi.hoisted(() => vi.fn())
const removeListenerMock = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({
  ipcRenderer: {
    invoke: invokeMock,
    on: onMock,
    removeListener: removeListenerMock
  }
}))

function createMockStatus() {
  return {
    platform: 'win32',
    consent: { accepted: true, version: 'wave2b-v1.2.31', acceptedAt: 1 },
    quota: {
      hourlyUsed: 0,
      hourlyLimit: 15,
      dailyUsed: 0,
      dailyLimit: 40,
      cooldownRemainingMs: 0,
      inFlight: false
    },
    circuit: { tripped: false },
    lastHealth: null,
    barState: 'ready',
    unknownSendSessionIds: [],
    frozenSessions: {}
  }
}

function makeTrustedEvent(type: 'click' | 'keydown', props: Record<string, unknown>): Event {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'isTrusted', { value: true, configurable: true })
  for (const [k, v] of Object.entries(props)) {
    Object.defineProperty(event, k, { value: v, configurable: true })
  }
  return event
}

describe('P0#4 预加载人工手势令牌防绕过与原子消费测试', () => {
  afterEach(() => {
    invokeMock.mockReset()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it('拒绝普通按键、停止按钮、持久 userActivation 及并发重放，仅放行一次可信发送手势', async () => {
    const handlers: Record<string, (ev: Event) => void> = {}
    const origAdd = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, opts) => {
      if ((type === 'click' || type === 'keydown') && typeof listener === 'function') {
        handlers[type] = listener
      }
      return origAdd(type, listener, opts)
    })

    Object.defineProperty(navigator, 'userActivation', {
      value: { isActive: true, hasBeenActive: true },
      configurable: true
    })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })

    invokeMock.mockImplementation(async (channel: string) => {
      if (channel === 'geminiDesktop:getStatus') {
        return createMockStatus()
      }
      if (channel === 'geminiDesktop:issueHumanGestureToken') {
        return { ok: true, token: 'tok-once', expiresAt: Date.now() + 10_000 }
      }
      if (channel === 'geminiDesktop:sendMessage') {
        return {
          ok: true,
          requestId: 'req-1',
          sessionId: 's-1',
          anchor: { processInstanceId: '1:1', transcriptFingerprint: 'fp', boundAt: 1 },
          clearDraft: true,
          quota: createMockStatus().quota
        }
      }
      return null
    })

    const { geminiDesktopApi } = await import('./gemini-desktop-bridge')

    // 1. 仅 navigator.userActivation.isActive=true 绝不能签发令牌
    const ambientRes = await geminiDesktopApi.sendMessage({ sessionId: 's-1', text: 'ambient' })
    expect(ambientRes.ok).toBe(false)
    if (!ambientRes.ok) {
      expect(ambientRes.code).toBe('gesture_token_invalid')
    }

    // 2. 普通字母按键或非发送文本框的 Enter 均不得授权
    const otherInput = document.createElement('input')
    handlers.keydown(makeTrustedEvent('keydown', { key: 'a', target: otherInput }))
    handlers.keydown(makeTrustedEvent('keydown', { key: 'Enter', target: otherInput }))
    const plainKeyRes = await geminiDesktopApi.sendMessage({ sessionId: 's-1', text: 'plain key' })
    expect(plainKeyRes.ok).toBe(false)

    // 3. 点击停止按钮（coco-v2-send-btn-stop）与仅有 aria-label="发送消息" 的普通按钮均不得授权
    const stopBtn = document.createElement('button')
    stopBtn.className = 'coco-v2-send-btn coco-v2-send-btn-stop'
    handlers.click(makeTrustedEvent('click', { target: stopBtn }))
    const stopClickRes = await geminiDesktopApi.sendMessage({ sessionId: 's-1', text: 'stop btn' })
    expect(stopClickRes.ok).toBe(false)

    const fakeLabeledBtn = document.createElement('button')
    fakeLabeledBtn.setAttribute('aria-label', '发送消息')
    handlers.click(makeTrustedEvent('click', { target: fakeLabeledBtn }))
    const fakeLabelRes = await geminiDesktopApi.sendMessage({ sessionId: 's-1', text: 'fake btn' })
    expect(fakeLabelRes.ok).toBe(false)
    expect(
      invokeMock.mock.calls.filter(([ch]) => ch === 'geminiDesktop:issueHumanGestureToken')
    ).toHaveLength(0)

    // 4. 一次可信发送按钮点击并发触发两次 sendMessage：同步原子消费，仅放行 1 次
    const sendBtn = document.createElement('button')
    sendBtn.className = 'coco-v2-send-btn'
    sendBtn.setAttribute('aria-label', '发送消息')
    handlers.click(makeTrustedEvent('click', { target: sendBtn }))

    const [first, second] = await Promise.all([
      geminiDesktopApi.sendMessage({ sessionId: 's-1', text: 'first call' }),
      geminiDesktopApi.sendMessage({ sessionId: 's-2', text: 'second call' })
    ])
    expect(first.ok).toBe(true)
    expect(second.ok).toBe(false)
    if (!second.ok) {
      expect(second.code).toBe('gesture_token_invalid')
    }
    const issueCalls = invokeMock.mock.calls.filter(
      ([ch]) => ch === 'geminiDesktop:issueHumanGestureToken'
    )
    expect(issueCalls).toHaveLength(1)

    // 5. 隐藏窗口下即使有可信回车也拒绝
    const textarea = document.createElement('textarea')
    textarea.className = 'coco-v2-composer-textarea'
    handlers.keydown(makeTrustedEvent('keydown', { key: 'Enter', target: textarea }))
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    const hiddenRes = await geminiDesktopApi.sendMessage({ sessionId: 's-1', text: 'hidden' })
    expect(hiddenRes.ok).toBe(false)
  })

  it('clickCardAction 仅放行可见窗口内真实点击镜面卡片按钮，且拦截持久授权词与并发重放', async () => {
    const handlers: Record<string, (ev: Event) => void> = {}
    const origAdd = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, opts) => {
      if ((type === 'click' || type === 'keydown') && typeof listener === 'function') {
        handlers[type] = listener
      }
      return origAdd(type, listener, opts)
    })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    invokeMock.mockResolvedValue({ ok: true, foregroundUnchanged: true })

    const { geminiDesktopApi } = await import('./gemini-desktop-bridge')

    // 无真实卡片按钮点击必拒
    const unclicked = await geminiDesktopApi.clickCardAction({
      expectedProcessInstanceId: '1:1',
      expectedCardFingerprint: 'fp-card',
      buttonName: 'Start research'
    })
    expect(unclicked.ok).toBe(false)
    expect(invokeMock).not.toHaveBeenCalled()

    // 真实点击卡片按钮但名称为 Always allow 仍必拒
    const cardBtn = document.createElement('button')
    cardBtn.className = 'coco-v2-gemini-card-action-btn'
    handlers.click(makeTrustedEvent('click', { target: cardBtn }))
    const forbidden = await geminiDesktopApi.clickCardAction({
      expectedProcessInstanceId: '1:1',
      expectedCardFingerprint: 'fp-card',
      buttonName: 'Always allow'
    })
    expect(forbidden.ok).toBe(false)
    expect(invokeMock).not.toHaveBeenCalled()

    // 真实点击一次卡片按钮并发两次仅放行一次
    handlers.click(makeTrustedEvent('click', { target: cardBtn }))
    const [okRes, replayRes] = await Promise.all([
      geminiDesktopApi.clickCardAction({
        expectedProcessInstanceId: '1:1',
        expectedCardFingerprint: 'fp-card',
        buttonName: 'Start research'
      }),
      geminiDesktopApi.clickCardAction({
        expectedProcessInstanceId: '1:1',
        expectedCardFingerprint: 'fp-card',
        buttonName: 'Start research'
      })
    ])
    expect(okRes.ok).toBe(true)
    expect(replayRes.ok).toBe(false)
    expect(invokeMock).toHaveBeenCalledTimes(1)
  })

  it('暴露官方用量与恢复检查 4 个新方法并透传 sendMessage 附件路径', async () => {
    const handlers: Record<string, (ev: Event) => void> = {}
    const origAdd = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, opts) => {
      if ((type === 'click' || type === 'keydown') && typeof listener === 'function') {
        handlers[type] = listener
      }
      return origAdd(type, listener, opts)
    })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })

    invokeMock.mockImplementation(async (channel: string) => {
      if (channel === 'geminiDesktop:issueHumanGestureToken') {
        return { ok: true, token: 'tok-attach', expiresAt: Date.now() + 10_000 }
      }
      if (channel === 'geminiDesktop:sendMessage') {
        return {
          ok: true,
          requestId: 'req-att',
          sessionId: 's-att',
          anchor: { processInstanceId: 'gemini-web', transcriptFingerprint: 's-att', boundAt: 1 },
          clearDraft: true,
          quota: createMockStatus().quota
        }
      }
      if (channel === 'geminiDesktop:getOfficialUsage') {
        return { status: 'ok', usedPercent: 12 }
      }
      if (channel === 'geminiDesktop:openUsagePopover') {
        return { status: 'ok', usedPercent: 12 }
      }
      if (channel === 'geminiDesktop:refreshOfficialUsage') {
        return { ok: true, snapshot: { status: 'ok', usedPercent: 15 } }
      }
      if (channel === 'geminiDesktop:checkRecovery') {
        return { ok: true, status: 'ready', autoHidden: true }
      }
      return null
    })

    const { geminiDesktopApi } = await import('./gemini-desktop-bridge')
    const sendBtn = document.createElement('button')
    sendBtn.className = 'coco-v2-send-btn'
    handlers.click(makeTrustedEvent('click', { target: sendBtn }))

    await geminiDesktopApi.sendMessage({
      sessionId: 's-att',
      text: 'check image',
      attachments: ['C:\\tmp\\img.png']
    })
    expect(invokeMock).toHaveBeenCalledWith(
      'geminiDesktop:sendMessage',
      expect.objectContaining({
        sessionId: 's-att',
        text: 'check image',
        gestureToken: 'tok-attach',
        attachments: ['C:\\tmp\\img.png']
      })
    )

    expect(await geminiDesktopApi.getOfficialUsage()).toEqual({ status: 'ok', usedPercent: 12 })
    expect(await geminiDesktopApi.openUsagePopover()).toEqual({ status: 'ok', usedPercent: 12 })
    expect(await geminiDesktopApi.refreshOfficialUsage()).toEqual({
      ok: true,
      snapshot: { status: 'ok', usedPercent: 15 }
    })
    expect(await geminiDesktopApi.checkRecovery()).toEqual({
      ok: true,
      status: 'ready',
      autoHidden: true
    })
  })
})
