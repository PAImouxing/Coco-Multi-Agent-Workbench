// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import {
  COCO_GEMINI_CHANNELS,
  GEMINI_CLI_SLOW_RESPONSE_MS,
  GEMINI_DESKTOP_RISK_CONSENT_VERSION,
  buildCocoComposerDraftKey,
  diagnoseGeminiCliErrorText,
  findActiveGeminiApiToken,
  getGeminiChannelMeta,
  isOfficialGoogleGeminiToken,
  normalizeCocoGeminiChannel,
  resolveGeminiRecordMessageMeta,
  resolveGeminiSessionApiToken,
  resolveGeminiSessionIsolation,
  sanitizeGeminiDesktopBridgeConsent
} from './coco-gemini-channels'
import { checkGeminiPreSendGuard, tryDispatchGeminiChannelPrompt } from './use-coco-composer-gemini'
import { useSessionDrafts } from './coco-composer-session'
import {
  CocoGeminiChannelReadonlyBar,
  CocoGeminiChannelSwitcher,
  CocoGeminiDesktopRiskModal,
  CocoGeminiSlowAndErrorBar
} from './CocoGeminiChannelControls'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { useCocoApiTokensStore } from './coco-api-tokens-client'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function buildToken(overrides: Partial<CustomApiTokenSummary> = {}): CustomApiTokenSummary {
  return {
    id: 'tok-1',
    name: 'Google Gemini 官方',
    provider: 'google',
    baseUrl: 'https://generativelanguage.googleapis.com',
    maskedApiKey: 'AIza****1234',
    defaultModel: 'gemini-2.5-pro',
    models: ['gemini-2.5-pro'],
    enabled: true,
    updatedAt: 1000,
    ...overrides
  }
}

describe('coco-gemini-channels 三通道隔离模型与诊断纯函数', () => {
  it('规范化通道与风险同意持久化默认值符合干净 Windows 兜底', () => {
    expect(COCO_GEMINI_CHANNELS.map((item) => item.id)).toEqual(['cli', 'api', 'desktop-bridge'])
    expect(GEMINI_CLI_SLOW_RESPONSE_MS).toBe(3000)

    expect(normalizeCocoGeminiChannel('cli')).toBe('cli')
    expect(normalizeCocoGeminiChannel('api')).toBe('api')
    expect(normalizeCocoGeminiChannel('desktop-bridge')).toBe('desktop-bridge')
    expect(normalizeCocoGeminiChannel('unknown')).toBe('cli')
    expect(normalizeCocoGeminiChannel(null)).toBe('cli')

    expect(getGeminiChannelMeta('api').shortLabel).toBe('官方 API 直连')

    expect(sanitizeGeminiDesktopBridgeConsent(null)).toEqual({
      accepted: false,
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    })
    expect(
      sanitizeGeminiDesktopBridgeConsent({
        accepted: true,
        acceptedAt: 1730000000000,
        version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
      })
    ).toEqual({
      accepted: true,
      acceptedAt: 1730000000000,
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    })
    expect(
      sanitizeGeminiDesktopBridgeConsent({
        accepted: true,
        acceptedAt: 1730000000000,
        version: 'v1.0.0-old'
      })
    ).toEqual({
      accepted: false,
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    })
  })

  it('findActiveGeminiApiToken 仅允许启用且指向官方地址的 Google 令牌，绝不静默回退第三方代理', () => {
    expect(findActiveGeminiApiToken([])).toBeNull()
    expect(findActiveGeminiApiToken([buildToken({ enabled: false })])).toBeNull()

    const openaiToken = buildToken({
      id: 'tok-openai',
      name: 'OpenAI',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      updatedAt: 5000
    })
    const compatGemini = buildToken({
      id: 'tok-compat-gemini',
      name: 'My Gemini Proxy',
      provider: 'openai-compatible',
      baseUrl: 'https://proxy.example.com/gemini',
      updatedAt: 3000
    })
    const googleProxy = buildToken({
      id: 'tok-google-proxy',
      name: 'Third-party Google Proxy',
      provider: 'google',
      baseUrl: 'https://proxy.example.com/v1beta',
      updatedAt: 4000
    })
    const googleOfficial = buildToken({
      id: 'tok-google',
      provider: 'google',
      baseUrl: 'https://generativelanguage.googleapis.com',
      updatedAt: 2000
    })
    const googleOfficialDefaultUrl = buildToken({
      id: 'tok-google-empty-url',
      provider: 'google',
      baseUrl: '',
      updatedAt: 1500
    })

    expect(isOfficialGoogleGeminiToken(googleOfficial)).toBe(true)
    expect(isOfficialGoogleGeminiToken(googleOfficialDefaultUrl)).toBe(true)
    expect(isOfficialGoogleGeminiToken(googleProxy)).toBe(false)
    expect(isOfficialGoogleGeminiToken(compatGemini)).toBe(false)
    expect(
      findActiveGeminiApiToken([openaiToken, compatGemini, googleProxy, googleOfficial])?.id
    ).toBe('tok-google')
    // 原测试误把第三方兼容接口兜底当预期；按 P0-1 需求官方通道绝不静默转发第三方
    expect(findActiveGeminiApiToken([openaiToken, compatGemini, googleProxy])).toBeNull()
  })

  it('三通道会话隔离不变量：旧无来源只读、跨通道阻断、第一波桌面端始终锁定、同通道与空白新会话放行', () => {
    // 非 gemini 代理不触发隔离
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'codex',
        activeChannel: 'desktop-bridge',
        activeSession: { id: 's-codex', agentId: 'codex' },
        messageCount: 3
      })
    ).toBeNull()

    // 第一波桌面端桥接无论是否已有会话，均始终只读锁定
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'desktop-bridge',
        activeSession: null,
        messageCount: 0
      })
    ).toEqual({
      readonly: true,
      reason: 'desktop-bridge-wave2-locked',
      activeChannel: 'desktop-bridge'
    })

    // 无来源标识的旧历史记录保持只读，绝不静默转发
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'cli',
        activeSession: { id: 's-legacy', agentId: 'gemini', nativeTabId: 'tab-1' },
        messageCount: 0
      })
    ).toEqual({
      readonly: true,
      reason: 'legacy-unknown-channel',
      activeChannel: 'cli'
    })

    // 跨通道历史严格阻断
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
        activeSession: { id: 's-cli', agentId: 'gemini', geminiChannel: 'cli' },
        messageCount: 2
      })
    ).toEqual({
      readonly: true,
      reason: 'channel-mismatch',
      activeChannel: 'api',
      sessionChannel: 'cli'
    })

    // 同通道且绑定有效官方令牌的历史允许继续发送
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
        activeSession: {
          id: 's-api',
          agentId: 'gemini',
          geminiChannel: 'api',
          geminiAccountRef: 'api:tok-1'
        },
        messageCount: 5,
        apiTokens: [buildToken({ id: 'tok-1' })]
      })
    ).toBeNull()

    // 已有历史但缺少账号绑定、原令牌被删/禁用时进入只读态，禁止跨账号发送
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
        activeSession: { id: 's-api-no-ref', agentId: 'gemini', geminiChannel: 'api' },
        messageCount: 2,
        apiTokens: [buildToken({ id: 'tok-1' })]
      })
    ).toEqual({
      readonly: true,
      reason: 'account-mismatch-or-unavailable',
      activeChannel: 'api',
      sessionChannel: 'api'
    })

    // 空白新会话允许发送
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'cli',
        activeSession: { id: 's-empty', agentId: 'gemini' },
        messageCount: 0
      })
    ).toBeNull()
  })

  it('P0-2：令牌 A 建会话后新增更新的同地址令牌 B，继续原会话仍严格绑定 A；删/禁 A 后变只读拒发', () => {
    const tokenA = buildToken({ id: 'tok-A', updatedAt: 1000 })
    const tokenB = buildToken({ id: 'tok-B', updatedAt: 9999 })
    const store = useCocoCodexShellStore
    useCocoApiTokensStore.getState().setTokens([tokenA])
    store.setState({
      activeAgentId: 'gemini',
      addedBuiltinAgentIds: ['gemini'],
      geminiChannel: 'api',
      recentSessions: [],
      messagesBySession: {},
      activeSessionId: null
    })

    const sessionA = store.getState().recordUserMessage('first message on A')
    expect(sessionA?.geminiAccountRef).toBe('api:tok-A')

    // 新增更新时间更晚的同官方地址令牌 B
    useCocoApiTokensStore.getState().setTokens([tokenA, tokenB])
    expect(
      resolveGeminiSessionApiToken({
        activeSession: sessionA!,
        apiTokens: [tokenA, tokenB],
        messageCount: 1
      })?.id
    ).toBe('tok-A')

    const metaOnContinue = resolveGeminiRecordMessageMeta({
      agentId: 'gemini',
      geminiChannel: 'api',
      activeSession: sessionA!,
      existingHistoryCount: 1,
      apiTokens: [tokenA, tokenB]
    })
    expect(metaOnContinue.blocked).toBe(false)
    if (!metaOnContinue.blocked) {
      expect(metaOnContinue.geminiApiToken?.id).toBe('tok-A')
      expect(metaOnContinue.geminiAccountRef).toBe('api:tok-A')
    }

    const guardBeforeDelete = checkGeminiPreSendGuard({
      agentId: 'gemini',
      sessionId: sessionA!.id
    })
    expect(guardBeforeDelete.blocked).toBe(false)
    if (!guardBeforeDelete.blocked) {
      expect(guardBeforeDelete.geminiApiToken?.id).toBe('tok-A')
    }

    // 禁用或删除原令牌 A（仅剩更新的令牌 B），原会话立刻变只读并全链路拒发
    useCocoApiTokensStore.getState().setTokens([{ ...tokenA, enabled: false }, tokenB])
    expect(
      resolveGeminiSessionApiToken({
        activeSession: sessionA!,
        apiTokens: [{ ...tokenA, enabled: false }, tokenB],
        messageCount: 1
      })
    ).toBeNull()
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
        activeSession: sessionA!,
        messageCount: 1,
        apiTokens: [tokenB]
      })
    ).toEqual({
      readonly: true,
      reason: 'account-mismatch-or-unavailable',
      activeChannel: 'api',
      sessionChannel: 'api'
    })
    expect(checkGeminiPreSendGuard({ agentId: 'gemini', sessionId: sessionA!.id })).toEqual({
      blocked: true
    })
    expect(store.getState().recordUserMessage('must not leak A history to B')).toBeNull()
    expect(
      tryDispatchGeminiChannelPrompt({
        agent: {
          id: 'gemini',
          name: 'Gemini',
          kind: 'cli',
          iconKind: 'gemini',
          badgeText: 'CLI',
          commandOrUrl: 'gemini',
          description: '',
          builtIn: true,
          defaultModel: '__cli_default__'
        },
        prompt: 'must not dispatch',
        session: sessionA!,
        onClearDrawer: vi.fn()
      })
    ).toBe(true)

    render(
      <CocoGeminiChannelReadonlyBar
        isolation={{
          readonly: true,
          reason: 'account-mismatch-or-unavailable',
          activeChannel: 'api',
          sessionChannel: 'api'
        }}
        onCreateNewSession={vi.fn()}
        onSwitchToCli={vi.fn()}
        onSwitchToApi={vi.fn()}
        onOpenRiskModal={vi.fn()}
        onOpenApiTokenSettings={vi.fn()}
      />
    )
    expect(screen.getByTestId('gemini-readonly-bar').textContent).toContain('跨账号')
  })

  it('P1-6：Gemini 草稿存储键纳入通道与账号引用，切通道开启独立空白草稿并保留原通道草稿', () => {
    // 非 gemini 保持原有 3 元组向后兼容
    expect(
      buildCocoComposerDraftKey({ worktreeId: 'wt-1', sessionId: null, agentId: 'codex' })
    ).toBe(JSON.stringify(['wt-1', null, 'codex']))

    const cliKey = buildCocoComposerDraftKey({
      worktreeId: 'wt-1',
      sessionId: null,
      agentId: 'gemini',
      geminiChannel: 'cli',
      geminiAccountRef: 'cli:local'
    })
    const apiKeyA = buildCocoComposerDraftKey({
      worktreeId: 'wt-1',
      sessionId: null,
      agentId: 'gemini',
      geminiChannel: 'api',
      geminiAccountRef: 'api:tok-A'
    })
    const apiKeyB = buildCocoComposerDraftKey({
      worktreeId: 'wt-1',
      sessionId: null,
      agentId: 'gemini',
      geminiChannel: 'api',
      geminiAccountRef: 'api:tok-B'
    })

    expect(cliKey).not.toBe(apiKeyA)
    expect(apiKeyA).not.toBe(apiKeyB)

    useSessionDrafts.setState({
      [cliKey]: { text: '准备发给本地 CLI 的敏感指令', files: [] }
    })
    // 切换到官方 API 空白页后，读取到的草稿必须为空，不会串出 CLI 草稿
    expect(useSessionDrafts.getState()[apiKeyA]?.text ?? '').toBe('')
    // 切回 CLI 通道后，原草稿完整保留
    expect(useSessionDrafts.getState()[cliKey]?.text).toBe('准备发给本地 CLI 的敏感指令')
  })

  it('diagnoseGeminiCliErrorText 分类识别并完整透传原始报错原因', () => {
    expect(diagnoseGeminiCliErrorText('')).toBeNull()
    expect(diagnoseGeminiCliErrorText(null)).toBeNull()

    const regionErr = diagnoseGeminiCliErrorText(
      '403 PERMISSION_DENIED: Code Assist is not available in your region'
    )
    expect(regionErr?.summary).toContain('账号或地区受限')
    expect(regionErr?.summary).toContain('403 PERMISSION_DENIED')
    expect(regionErr?.suggestApiSwitch).toBe(true)
    expect(regionErr?.suggestAntigravitySwitch).toBe(true)

    const authErr = diagnoseGeminiCliErrorText('401 Unauthorized: API key not valid')
    expect(authErr?.summary).toContain('鉴权失败或缺少密钥')
    expect(authErr?.summary).toContain('API key not valid')

    const netErr = diagnoseGeminiCliErrorText('fetch failed: connect ECONNREFUSED 127.0.0.1:7890')
    expect(netErr?.summary).toContain('网络或代理连接失败')
    expect(netErr?.summary).toContain('ECONNREFUSED 127.0.0.1:7890')

    const otherErr = diagnoseGeminiCliErrorText('Unexpected exit code 137')
    expect(otherErr?.summary).toContain('Unexpected exit code 137')
    expect(otherErr?.suggestApiSwitch).toBe(true)
    expect(otherErr?.suggestAntigravitySwitch).toBe(true)
  })
})

describe('CocoGeminiDesktopRiskModal 强风险确认弹窗', () => {
  it('未勾选复选框时确认按钮禁用，手动勾选后可确认并触发 onConfirmRisk', async () => {
    const onConfirmRisk = vi.fn()
    const onClose = vi.fn()
    const detectDesktopInstalled = vi.fn().mockResolvedValue({
      installed: false,
      platform: 'win32'
    })

    render(
      <CocoGeminiDesktopRiskModal
        open={true}
        detectDesktopInstalled={detectDesktopInstalled}
        onClose={onClose}
        onConfirmRisk={onConfirmRisk}
      />
    )

    await waitFor(() => {
      expect(screen.getByTestId('gemini-desktop-probe-status').textContent).toContain('未检测到')
    })

    const confirmBtn = screen.getByTestId('gemini-risk-confirm')
    const checkbox = screen.getByTestId('gemini-risk-checkbox')
    if (!(confirmBtn instanceof HTMLButtonElement) || !(checkbox instanceof HTMLInputElement)) {
      throw new Error('Expected button and checkbox controls')
    }

    expect(confirmBtn.disabled).toBe(true)
    fireEvent.click(confirmBtn)
    expect(onConfirmRisk).not.toHaveBeenCalled()

    fireEvent.click(checkbox)
    expect(checkbox.checked).toBe(true)
    expect(confirmBtn.disabled).toBe(false)

    fireEvent.click(confirmBtn)
    expect(onConfirmRisk).toHaveBeenCalledTimes(1)
  })

  it('干净 Windows 下 detectDesktopInstalled 抛错时安全降级显示未检测到且不崩溃', async () => {
    const detectDesktopInstalled = vi.fn().mockRejectedValue(new Error('IPC unavailable'))

    render(
      <CocoGeminiDesktopRiskModal
        open={true}
        detectDesktopInstalled={detectDesktopInstalled}
        onClose={vi.fn()}
        onConfirmRisk={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(screen.getByTestId('gemini-desktop-probe-status').textContent).toContain('未检测到')
    })
  })
})

describe('CocoGeminiSlowAndErrorBar 3 秒慢响应提示与真实报错直显', () => {
  it('2999ms 不显示慢响应提示，3000ms 显示且不中断请求，并提供双切换回调', () => {
    vi.useFakeTimers()
    const onSwitchToApi = vi.fn()
    const onSwitchToAntigravity = vi.fn()
    const onOpenDesktopRiskModal = vi.fn()

    render(
      <CocoGeminiSlowAndErrorBar
        channel="cli"
        isWorking={true}
        errorText={null}
        hasGeminiApiToken={false}
        onSwitchToApi={onSwitchToApi}
        onSwitchToAntigravity={onSwitchToAntigravity}
        onOpenDesktopRiskModal={onOpenDesktopRiskModal}
      />
    )

    act(() => {
      vi.advanceTimersByTime(2999)
    })
    expect(screen.queryByTestId('gemini-slow-notice')).toBeNull()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    const slowBar = screen.getByTestId('gemini-slow-notice')
    expect(slowBar.textContent).toContain('3 秒')
    expect(slowBar.textContent).toContain('不会自动中断')

    fireEvent.click(screen.getByText('切到官方 API'))
    fireEvent.click(screen.getByText('切到 Antigravity'))
    expect(onSwitchToApi).toHaveBeenCalledTimes(1)
    expect(onSwitchToAntigravity).toHaveBeenCalledTimes(1)
  })

  it('直显真实报错文本且不丢失原始原因，并支持一键切换与了解桌面端桥接', () => {
    const onSwitchToApi = vi.fn()
    const onSwitchToAntigravity = vi.fn()
    const onOpenDesktopRiskModal = vi.fn()
    const rawError = '403 PERMISSION_DENIED: region unsupported for personal account'

    render(
      <CocoGeminiSlowAndErrorBar
        channel="cli"
        isWorking={false}
        errorText={rawError}
        hasGeminiApiToken={false}
        onSwitchToApi={onSwitchToApi}
        onSwitchToAntigravity={onSwitchToAntigravity}
        onOpenDesktopRiskModal={onOpenDesktopRiskModal}
      />
    )

    const errorBar = screen.getByTestId('gemini-error-notice')
    expect(errorBar.textContent).toContain(rawError)

    fireEvent.click(screen.getByText('切到官方 API'))
    fireEvent.click(screen.getByText('切到 Antigravity'))
    fireEvent.click(screen.getByText('了解桌面端桥接'))

    expect(onSwitchToApi).toHaveBeenCalledTimes(1)
    expect(onSwitchToAntigravity).toHaveBeenCalledTimes(1)
    expect(onOpenDesktopRiskModal).toHaveBeenCalledTimes(1)
  })

  it('官方 API 通道未配置令牌时展示极简配置提示', () => {
    const onSwitchToApi = vi.fn()

    render(
      <CocoGeminiSlowAndErrorBar
        channel="api"
        isWorking={false}
        errorText={null}
        hasGeminiApiToken={false}
        onSwitchToApi={onSwitchToApi}
        onSwitchToAntigravity={vi.fn()}
        onOpenDesktopRiskModal={vi.fn()}
      />
    )

    expect(screen.getByTestId('gemini-api-missing-notice').textContent).toContain(
      '尚未配置 Google Gemini API 令牌'
    )
    fireEvent.click(screen.getByText('配置 API 令牌'))
    expect(onSwitchToApi).toHaveBeenCalledTimes(1)
  })
})

describe('CocoGeminiChannelSwitcher 与 CocoGeminiChannelReadonlyBar 交互守卫', () => {
  it('未同意风险时点击桌面端桥接触发风险弹窗而非直接切换；同意后可选中但第一波仍由隔离守卫锁定', () => {
    const onSelectChannel = vi.fn()
    const onRequestDesktopRiskModal = vi.fn()

    const { rerender } = render(
      <CocoGeminiChannelSwitcher
        channel="cli"
        consentAccepted={false}
        onSelectChannel={onSelectChannel}
        onRequestDesktopRiskModal={onRequestDesktopRiskModal}
      />
    )

    fireEvent.click(screen.getByTestId('gemini-channel-trigger'))
    expect(screen.getByTestId('gemini-channel-popover')).toBeTruthy()
    fireEvent.click(screen.getByTestId('gemini-channel-option-desktop-bridge'))

    expect(onRequestDesktopRiskModal).toHaveBeenCalledTimes(1)
    expect(onSelectChannel).not.toHaveBeenCalled()

    // 同意风险后可选中桌面端桥接，但隔离守卫仍锁定第一波发送
    rerender(
      <CocoGeminiChannelSwitcher
        channel="cli"
        consentAccepted={true}
        onSelectChannel={onSelectChannel}
        onRequestDesktopRiskModal={onRequestDesktopRiskModal}
      />
    )

    fireEvent.click(screen.getByTestId('gemini-channel-trigger'))
    fireEvent.click(screen.getByTestId('gemini-channel-option-desktop-bridge'))
    expect(onSelectChannel).toHaveBeenCalledWith('desktop-bridge')

    const isolation = resolveGeminiSessionIsolation({
      currentAgentId: 'gemini',
      activeChannel: 'desktop-bridge',
      activeSession: null,
      messageCount: 0
    })
    expect(isolation?.reason).toBe('desktop-bridge-wave2-locked')

    const onOpenRiskModal = vi.fn()
    const onSwitchToCli = vi.fn()
    const onSwitchToApi = vi.fn()
    render(
      <CocoGeminiChannelReadonlyBar
        isolation={isolation!}
        onCreateNewSession={vi.fn()}
        onSwitchToCli={onSwitchToCli}
        onSwitchToApi={onSwitchToApi}
        onOpenRiskModal={onOpenRiskModal}
      />
    )

    expect(screen.getByTestId('gemini-readonly-bar').textContent).toContain('第二波')
    fireEvent.click(screen.getByText('查看风险说明'))
    fireEvent.click(screen.getByText('切回官方命令行'))
    fireEvent.click(screen.getByText('切到官方 API'))

    expect(onOpenRiskModal).toHaveBeenCalledTimes(1)
    expect(onSwitchToCli).toHaveBeenCalledTimes(1)
    expect(onSwitchToApi).toHaveBeenCalledTimes(1)
  })
})

describe('useCocoCodexShellStore Gemini 三通道隔离接线不变量', () => {
  it('切换通道自动清空当前会话、首条消息记录来源与账号引用、旧记录/跨通道/桌面端均拒绝写入', () => {
    const store = useCocoCodexShellStore
    useCocoApiTokensStore.getState().setTokens([buildToken({ id: 'tok-gemini-1' })])
    store.setState({
      activeAgentId: 'gemini',
      addedBuiltinAgentIds: ['gemini'],
      geminiChannel: 'cli',
      geminiDesktopBridgeConsent: {
        accepted: false,
        version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
      },
      recentSessions: [],
      messagesBySession: {},
      activeSessionId: null
    })

    // 1. CLI 通道发消息记录 geminiChannel='cli' 与 cli:local
    const cliSession = store.getState().recordUserMessage('hello cli', { worktreeId: 'wt-1' })
    expect(cliSession?.geminiChannel).toBe('cli')
    expect(cliSession?.geminiAccountRef).toBe('cli:local')
    expect(store.getState().activeSessionId).toBe(cliSession?.id)

    // 2. 切到 API 通道自动重置 activeSessionId（新开独立会话，不混用历史）
    store.getState().setGeminiChannel('api')
    expect(store.getState().geminiChannel).toBe('api')
    expect(store.getState().activeSessionId).toBeNull()

    // 3. 重新选中旧 CLI 会话时，在 API 通道下严格拒写
    store.setState({ activeSessionId: cliSession!.id })
    expect(store.getState().recordUserMessage('should be blocked')).toBeNull()

    // 4. 在 API 通道新开会话成功并记录 api:tok-gemini-1
    store.setState({ activeSessionId: null })
    const apiSession = store.getState().recordUserMessage('hello api')
    expect(apiSession?.geminiChannel).toBe('api')
    expect(apiSession?.geminiAccountRef).toBe('api:tok-gemini-1')
    expect(apiSession?.apiEndpointFingerprint).toBeTruthy()

    // 5. 无来源老记录保持只读拒写
    const legacyId = 'legacy-gemini-session'
    store.setState((s) => ({
      recentSessions: [
        {
          id: legacyId,
          title: '老记录',
          agentId: 'gemini',
          updatedAt: Date.now()
        },
        ...s.recentSessions
      ],
      messagesBySession: {
        ...s.messagesBySession,
        [legacyId]: [
          {
            id: 'm-1',
            role: 'user',
            content: 'old prompt',
            agentId: 'gemini',
            model: '__cli_default__',
            createdAt: Date.now()
          }
        ]
      },
      activeSessionId: legacyId
    }))
    expect(store.getState().recordUserMessage('should block legacy')).toBeNull()

    // 6. 桌面端桥接通道在第一波始终拒绝写入
    store.getState().setGeminiDesktopBridgeConsent({
      accepted: true,
      acceptedAt: Date.now(),
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    })
    expect(store.getState().geminiDesktopBridgeConsent.accepted).toBe(true)
    store.getState().setGeminiChannel('desktop-bridge')
    expect(store.getState().activeSessionId).toBeNull()
    expect(store.getState().recordUserMessage('should block wave1 bridge')).toBeNull()
  })
})
