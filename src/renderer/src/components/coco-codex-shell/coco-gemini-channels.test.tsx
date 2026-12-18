// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import {
  COCO_GEMINI_CHANNELS,
  GEMINI_DESKTOP_RISK_CONSENT_VERSION,
  LEGACY_GEMINI_CLI_META,
  buildCocoComposerDraftKey,
  buildLegacyGeminiCliDraftKey,
  findActiveGeminiApiToken,
  getGeminiChannelMeta,
  isOfficialGoogleGeminiToken,
  normalizeCocoGeminiChannel,
  resolveGeminiRecordMessageMeta,
  resolveGeminiSessionApiToken,
  resolveGeminiSessionIsolation,
  resolveLegacyGeminiDraft,
  sanitizeGeminiDesktopBridgeConsent
} from './coco-gemini-channels'
import { resolveInitialShellSliceFromPersisted } from './coco-codex-shell-persistence'
import { checkGeminiPreSendGuard, tryDispatchGeminiChannelPrompt } from './use-coco-composer-gemini'
import { rehydrateSessionDraftsFromStorage, useSessionDrafts } from './coco-composer-session'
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

describe('coco-gemini-channels Wave 2A 通道重构、老配置只读迁移与隔离模型', () => {
  it('干净 Windows 默认落入官方 API，可选列表彻底移除 CLI，但保留旧 cli/desktop-bridge 枚举识别', () => {
    expect(COCO_GEMINI_CHANNELS.map((item) => item.id)).toEqual(['api', 'desktop-bridge'])

    expect(normalizeCocoGeminiChannel(undefined)).toBe('api')
    expect(normalizeCocoGeminiChannel(null)).toBe('api')
    expect(normalizeCocoGeminiChannel('unknown')).toBe('api')
    expect(normalizeCocoGeminiChannel('api')).toBe('api')
    // 老配置显式保留 cli 与 desktop-bridge，绝不静默改成付费 api
    expect(normalizeCocoGeminiChannel('cli')).toBe('cli')
    expect(normalizeCocoGeminiChannel('desktop-bridge')).toBe('desktop-bridge')

    expect(getGeminiChannelMeta('api').shortLabel).toBe('官方 API 直连')
    expect(getGeminiChannelMeta('cli')).toEqual(LEGACY_GEMINI_CLI_META)

    // 持久化初始化：干净 Windows -> api；老配置 cli -> 保持 cli 进入只读迁移引导
    expect(resolveInitialShellSliceFromPersisted({}).geminiChannel).toBe('api')
    expect(resolveInitialShellSliceFromPersisted({ geminiChannel: 'cli' }).geminiChannel).toBe(
      'cli'
    )
    expect(
      resolveInitialShellSliceFromPersisted({ geminiChannel: 'desktop-bridge' }).geminiChannel
    ).toBe('desktop-bridge')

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
    expect(findActiveGeminiApiToken([openaiToken, compatGemini, googleProxy])).toBeNull()
  })

  it('会话隔离不变量：已下线 CLI 配置/历史只读、无来源只读、Wave 2B 桌面端锁定、官方 API 正常放行', () => {
    // 非 gemini 代理不触发隔离
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'codex',
        activeChannel: 'cli',
        activeSession: { id: 's-codex', agentId: 'codex' },
        messageCount: 3
      })
    ).toBeNull()

    // 老配置停留在已下线 cli 通道时，即便空白会话也强制进入只读迁移引导（绝不静默切付费 API）
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'cli',
        activeSession: null,
        messageCount: 0
      })
    ).toEqual({
      readonly: true,
      reason: 'cli-channel-removed',
      activeChannel: 'cli'
    })

    // 当前在 api 通道但打开旧 CLI 历史会话，强制标为 cli-channel-removed 只读保留
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
        activeSession: { id: 's-cli', agentId: 'gemini', geminiChannel: 'cli' },
        messageCount: 2
      })
    ).toEqual({
      readonly: true,
      reason: 'cli-channel-removed',
      activeChannel: 'api',
      sessionChannel: 'cli'
    })

    // 桌面端桥接在 Wave 2B 前始终只读锁定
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
        activeChannel: 'api',
        activeSession: { id: 's-legacy', agentId: 'gemini', nativeTabId: 'tab-1' },
        messageCount: 0
      })
    ).toEqual({
      readonly: true,
      reason: 'legacy-unknown-channel',
      activeChannel: 'api'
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

    // 已有历史但缺少账号绑定、原令牌被删/禁用时进入只读态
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

    // 官方 API 空白新会话默认开放输入框，不锁定
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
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

    // 禁用或删除原令牌 A，原会话立刻变只读并全链路拒发
    useCocoApiTokensStore.getState().setTokens([{ ...tokenA, enabled: false }, tokenB])
    expect(
      resolveGeminiSessionApiToken({
        activeSession: sessionA!,
        apiTokens: [{ ...tokenA, enabled: false }, tokenB],
        messageCount: 1
      })
    ).toBeNull()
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
          badgeText: 'API',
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
        onSwitchToApi={vi.fn()}
        onOpenRiskModal={vi.fn()}
        onOpenApiTokenSettings={vi.fn()}
      />
    )
    expect(screen.getByTestId('gemini-readonly-bar').textContent).toContain('跨账号')
  })

  it('P1-6：旧 CLI 草稿键与 API 草稿键严格隔离，buildLegacyGeminiCliDraftKey 可精确读取旧草稿只读保留', () => {
    expect(
      buildCocoComposerDraftKey({ worktreeId: 'wt-1', sessionId: null, agentId: 'codex' })
    ).toBe(JSON.stringify(['wt-1', null, 'codex']))

    const cliKey = buildLegacyGeminiCliDraftKey({ worktreeId: 'wt-1', sessionId: null })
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
      [cliKey]: { text: '旧版 Gemini CLI 未发草稿', files: [] }
    })
    expect(useSessionDrafts.getState()[apiKeyA]?.text ?? '').toBe('')
    expect(useSessionDrafts.getState()[cliKey]?.text).toBe('旧版 Gemini CLI 未发草稿')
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

describe('CocoGeminiSlowAndErrorBar 官方 API 引导与真实报错直显', () => {
  it('直显真实报错文本且不丢失原始原因，并支持一键切 Antigravity 与了解桌面端桥接', () => {
    const onSwitchToApi = vi.fn()
    const onSwitchToAntigravity = vi.fn()
    const onOpenDesktopRiskModal = vi.fn()
    const rawError = '403 PERMISSION_DENIED: API key not valid for requested model'

    render(
      <CocoGeminiSlowAndErrorBar
        channel="api"
        errorText={rawError}
        hasGeminiApiToken={true}
        onSwitchToApi={onSwitchToApi}
        onSwitchToAntigravity={onSwitchToAntigravity}
        onOpenDesktopRiskModal={onOpenDesktopRiskModal}
      />
    )

    const errorBar = screen.getByTestId('gemini-error-notice')
    expect(errorBar.textContent).toContain(rawError)

    fireEvent.click(screen.getByText('检查 API 配置'))
    fireEvent.click(screen.getByText('切到 Antigravity'))
    fireEvent.click(screen.getByText('了解桌面端桥接'))

    expect(onSwitchToApi).toHaveBeenCalledTimes(1)
    expect(onSwitchToAntigravity).toHaveBeenCalledTimes(1)
    expect(onOpenDesktopRiskModal).toHaveBeenCalledTimes(1)
  })

  it('官方 API 通道未配置令牌时展示极简配置提示与 Antigravity / 桌面端规划入口（绝不锁输入框）', () => {
    const onSwitchToApi = vi.fn()
    const onSwitchToAntigravity = vi.fn()
    const onOpenDesktopRiskModal = vi.fn()

    render(
      <CocoGeminiSlowAndErrorBar
        channel="api"
        errorText={null}
        hasGeminiApiToken={false}
        onSwitchToApi={onSwitchToApi}
        onSwitchToAntigravity={onSwitchToAntigravity}
        onOpenDesktopRiskModal={onOpenDesktopRiskModal}
      />
    )

    expect(screen.getByTestId('gemini-api-missing-notice').textContent).toContain(
      '官方 API 直连已就绪'
    )
    fireEvent.click(screen.getByText('配置 API 令牌'))
    fireEvent.click(screen.getByText('改用 Antigravity'))
    fireEvent.click(screen.getByText('桌面端桥接（第二波）'))
    expect(onSwitchToApi).toHaveBeenCalledTimes(1)
    expect(onSwitchToAntigravity).toHaveBeenCalledTimes(1)
    expect(onOpenDesktopRiskModal).toHaveBeenCalledTimes(1)
  })
})

describe('CocoGeminiChannelSwitcher 与 CocoGeminiChannelReadonlyBar 交互守卫', () => {
  it('通道下拉仅含官方 API 与桌面端桥接两项（彻底移除 CLI），未同意风险先弹风险说明', () => {
    const onSelectChannel = vi.fn()
    const onRequestDesktopRiskModal = vi.fn()

    const { rerender } = render(
      <CocoGeminiChannelSwitcher
        channel="api"
        consentAccepted={false}
        onSelectChannel={onSelectChannel}
        onRequestDesktopRiskModal={onRequestDesktopRiskModal}
      />
    )

    fireEvent.click(screen.getByTestId('gemini-channel-trigger'))
    expect(screen.getByTestId('gemini-channel-popover')).toBeTruthy()
    expect(screen.queryByTestId('gemini-channel-option-cli')).toBeNull()
    expect(screen.getByTestId('gemini-channel-option-api')).toBeTruthy()
    fireEvent.click(screen.getByTestId('gemini-channel-option-desktop-bridge'))

    expect(onRequestDesktopRiskModal).toHaveBeenCalledTimes(1)
    expect(onSelectChannel).not.toHaveBeenCalled()

    rerender(
      <CocoGeminiChannelSwitcher
        channel="api"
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
    const onSwitchToApi = vi.fn()
    const onSwitchToAntigravity = vi.fn()
    render(
      <CocoGeminiChannelReadonlyBar
        isolation={isolation!}
        onCreateNewSession={vi.fn()}
        onSwitchToApi={onSwitchToApi}
        onSwitchToAntigravity={onSwitchToAntigravity}
        onOpenRiskModal={onOpenRiskModal}
      />
    )

    expect(screen.getByTestId('gemini-readonly-bar').textContent).toContain('Wave 2B')
    expect(screen.queryByText('切回官方命令行')).toBeNull()
    fireEvent.click(screen.getByText('查看风险说明'))
    fireEvent.click(screen.getByText('改用官方 API 直连'))
    fireEvent.click(screen.getByText('改用 Antigravity'))

    expect(onOpenRiskModal).toHaveBeenCalledTimes(1)
    expect(onSwitchToApi).toHaveBeenCalledTimes(1)
    expect(onSwitchToAntigravity).toHaveBeenCalledTimes(1)
  })

  it('旧 CLI 会话只读条完整展示未发草稿、提供复制与新开官方 API 对话且无切回 CLI 按钮', () => {
    const onSwitchToApi = vi.fn()
    const onSwitchToAntigravity = vi.fn()
    const onCopyLegacyDraft = vi.fn()

    render(
      <CocoGeminiChannelReadonlyBar
        isolation={{
          readonly: true,
          reason: 'cli-channel-removed',
          activeChannel: 'cli',
          sessionChannel: 'cli'
        }}
        legacyDraftText="请帮我继续核对安装包排除项"
        onCreateNewSession={vi.fn()}
        onSwitchToApi={onSwitchToApi}
        onSwitchToAntigravity={onSwitchToAntigravity}
        onOpenRiskModal={vi.fn()}
        onCopyLegacyDraft={onCopyLegacyDraft}
      />
    )

    expect(screen.getByTestId('gemini-readonly-bar').textContent).toContain('绝不静默切付费 API')
    expect(screen.getByTestId('gemini-legacy-draft').textContent).toContain(
      '请帮我继续核对安装包排除项'
    )
    expect(screen.queryByText('切回官方命令行')).toBeNull()

    fireEvent.click(screen.getByText('用官方 API 新建对话'))
    fireEvent.click(screen.getByText('复制未发草稿'))
    fireEvent.click(screen.getByText('改用 Antigravity'))

    expect(onSwitchToApi).toHaveBeenCalledTimes(1)
    expect(onCopyLegacyDraft).toHaveBeenCalledTimes(1)
    expect(onSwitchToAntigravity).toHaveBeenCalledTimes(1)
  })
})

describe('useCocoCodexShellStore Gemini 老配置只读迁移与防静默回退不变量', () => {
  it('老配置 cli 与旧 CLI 历史全链路拒写、setGeminiChannel 拒绝切回 cli、显式切 api 后新开独立会话', () => {
    const store = useCocoCodexShellStore
    useCocoApiTokensStore.getState().setTokens([buildToken({ id: 'tok-gemini-1' })])

    const legacyCliSessionId = 'legacy-cli-session'
    store.setState({
      activeAgentId: 'gemini',
      addedBuiltinAgentIds: ['gemini'],
      geminiChannel: 'cli',
      geminiDesktopBridgeConsent: {
        accepted: false,
        version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
      },
      recentSessions: [
        {
          id: legacyCliSessionId,
          title: '旧命令行历史',
          agentId: 'gemini',
          geminiChannel: 'cli',
          geminiAccountRef: 'cli:local',
          updatedAt: Date.now()
        }
      ],
      messagesBySession: {
        [legacyCliSessionId]: [
          {
            id: 'm-cli-1',
            role: 'user',
            content: 'old cli prompt',
            agentId: 'gemini',
            model: '__cli_default__',
            createdAt: Date.now()
          }
        ]
      },
      activeSessionId: legacyCliSessionId
    })

    // 1. 老配置停在 cli 时全链路拒发（即使已有官方 API 令牌也绝不静默切付费 API）
    expect(store.getState().recordUserMessage('must not auto switch to paid api')).toBeNull()
    expect(checkGeminiPreSendGuard({ agentId: 'gemini', sessionId: legacyCliSessionId })).toEqual({
      blocked: true
    })
    expect(
      tryDispatchGeminiChannelPrompt({
        agent: {
          id: 'gemini',
          name: 'Gemini',
          kind: 'cli',
          iconKind: 'gemini',
          badgeText: 'API',
          commandOrUrl: 'gemini',
          description: '',
          builtIn: true,
          defaultModel: '__cli_default__'
        },
        prompt: 'must not dispatch cli',
        session: store.getState().recentSessions[0],
        onClearDrawer: vi.fn()
      })
    ).toBe(true)

    // 2. 用户显式确认切到官方 API，自动清空当前旧会话开启独立新会话
    store.getState().setGeminiChannel('api')
    expect(store.getState().geminiChannel).toBe('api')
    expect(store.getState().activeSessionId).toBeNull()

    // 3. 尝试切回已下线的 cli 通道会被忽略
    store.getState().setGeminiChannel('cli')
    expect(store.getState().geminiChannel).toBe('api')

    // 4. 在 api 通道重新选中旧 CLI 会话时依然严格只读拒写
    store.setState({ activeSessionId: legacyCliSessionId })
    expect(store.getState().recordUserMessage('should be blocked on legacy cli')).toBeNull()

    // 5. 在 API 通道新开会话成功并记录 api:tok-gemini-1
    store.setState({ activeSessionId: null })
    const apiSession = store.getState().recordUserMessage('hello api')
    expect(apiSession?.geminiChannel).toBe('api')
    expect(apiSession?.geminiAccountRef).toBe('api:tok-gemini-1')
    expect(apiSession?.apiEndpointFingerprint).toBeTruthy()

    // 6. 无来源老记录保持只读拒写
    const legacyUnknownId = 'legacy-gemini-session'
    store.setState((s) => ({
      recentSessions: [
        {
          id: legacyUnknownId,
          title: '老记录',
          agentId: 'gemini',
          updatedAt: Date.now()
        },
        ...s.recentSessions
      ],
      messagesBySession: {
        ...s.messagesBySession,
        [legacyUnknownId]: [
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
      activeSessionId: legacyUnknownId
    }))
    expect(store.getState().recordUserMessage('should block legacy')).toBeNull()

    // 7. 桌面端桥接通道在 Wave 2B 前始终拒绝写入
    store.getState().setGeminiDesktopBridgeConsent({
      accepted: true,
      acceptedAt: Date.now(),
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    })
    expect(store.getState().geminiDesktopBridgeConsent.accepted).toBe(true)
    store.getState().setGeminiChannel('desktop-bridge')
    expect(store.getState().activeSessionId).toBeNull()
    expect(store.getState().recordUserMessage('should block wave2b bridge')).toBeNull()
  })

  it('#9 回归：旧 cli/desktop-bridge 空会话（0消息）一律只读禁写，草稿跨重启完整保留原文空白与附件', () => {
    const store = useCocoCodexShellStore
    const token = buildToken({ id: 'tok-gemini-empty' })
    useCocoApiTokensStore.getState().setTokens([token])

    const emptyCliSession = {
      id: 'empty-cli-session',
      title: '旧空 CLI 会话',
      agentId: 'gemini',
      worktreeId: 'wt-legacy',
      geminiChannel: 'cli' as const,
      geminiAccountRef: 'cli:local',
      updatedAt: Date.now()
    }
    const emptyBridgeSession = {
      id: 'empty-bridge-session',
      title: '旧空桌面桥接会话',
      agentId: 'gemini',
      worktreeId: 'wt-legacy',
      geminiChannel: 'desktop-bridge' as const,
      geminiAccountRef: 'desktop-bridge:local',
      updatedAt: Date.now()
    }

    // 1. 即使消息数为 0、无 nativeTabId/vaultSessionId，CLI 与 desktop-bridge 空会话在 API 通道下均严格只读且不解析 API 令牌
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
        activeSession: emptyCliSession,
        messageCount: 0,
        apiTokens: [token]
      })
    ).toEqual({
      readonly: true,
      reason: 'cli-channel-removed',
      activeChannel: 'api',
      sessionChannel: 'cli'
    })
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
        activeSession: emptyBridgeSession,
        messageCount: 0,
        apiTokens: [token]
      })
    ).toEqual({
      readonly: true,
      reason: 'channel-mismatch',
      activeChannel: 'api',
      sessionChannel: 'desktop-bridge'
    })
    expect(
      resolveGeminiSessionApiToken({
        activeSession: emptyCliSession,
        apiTokens: [token],
        messageCount: 0
      })
    ).toBeNull()
    expect(
      resolveGeminiSessionApiToken({
        activeSession: emptyBridgeSession,
        apiTokens: [token],
        messageCount: 0
      })
    ).toBeNull()

    // 2. Store 写守卫同样阻止写入旧空会话，保证原 0 消息记录不被污染
    store.setState({
      activeAgentId: 'gemini',
      addedBuiltinAgentIds: ['gemini'],
      geminiChannel: 'api',
      recentSessions: [emptyCliSession, emptyBridgeSession],
      messagesBySession: {},
      activeSessionId: emptyCliSession.id
    })
    expect(store.getState().recordUserMessage('must not pollute empty cli')).toBeNull()
    expect(store.getState().messagesBySession[emptyCliSession.id]).toBeUndefined()
    expect(checkGeminiPreSendGuard({ agentId: 'gemini', sessionId: emptyCliSession.id })).toEqual({
      blocked: true
    })

    store.setState({ activeSessionId: emptyBridgeSession.id })
    expect(store.getState().recordUserMessage('must not pollute empty bridge')).toBeNull()
    expect(store.getState().messagesBySession[emptyBridgeSession.id]).toBeUndefined()
    expect(
      checkGeminiPreSendGuard({ agentId: 'gemini', sessionId: emptyBridgeSession.id })
    ).toEqual({
      blocked: true
    })

    // 3. 桌面桥接与 CLI 草稿含首尾空白与附件，经持久化重启恢复后完整保留，且按通道/账号/项目/会话精准命中
    const rawBridgeText = '  \n  保留首尾缩进与换行的桌面桥接草稿  \n'
    const bridgeAttachment = {
      name: 'design-spec.pdf',
      path: 'D:\\docs\\design-spec.pdf',
      hasAbsolutePath: true
    }
    const bridgeDraftKey = buildCocoComposerDraftKey({
      worktreeId: 'wt-legacy',
      sessionId: emptyBridgeSession.id,
      agentId: 'gemini',
      geminiChannel: 'desktop-bridge',
      geminiAccountRef: 'desktop-bridge:local'
    })
    useSessionDrafts.setState({
      [bridgeDraftKey]: { text: rawBridgeText, files: [bridgeAttachment] }
    })

    const persistedSnapshot = localStorage.getItem('coco-composer-drafts-v1')
    expect(persistedSnapshot).toContain('design-spec.pdf')

    // 模拟跨版本重启：恢复重启前快照并仅通过 rehydrate 重新载入内存
    useSessionDrafts.setState({}, true)
    localStorage.setItem('coco-composer-drafts-v1', persistedSnapshot!)
    rehydrateSessionDraftsFromStorage()

    const isolation = resolveGeminiSessionIsolation({
      currentAgentId: 'gemini',
      activeChannel: 'api',
      activeSession: emptyBridgeSession,
      messageCount: 0,
      apiTokens: [token]
    })
    const recovered = resolveLegacyGeminiDraft({
      isolation,
      activeSession: emptyBridgeSession,
      worktreeId: 'wt-other',
      sessionId: emptyBridgeSession.id,
      drafts: useSessionDrafts.getState()
    })
    expect(recovered).toEqual({
      text: rawBridgeText,
      files: [bridgeAttachment],
      channel: 'desktop-bridge',
      accountRef: 'desktop-bridge:local'
    })

    // 渲染只读条：原文含首尾空白与附件名完整可见，复制不丢首尾空白
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    })
    render(
      <CocoGeminiChannelReadonlyBar
        isolation={isolation!}
        legacyDraft={recovered}
        onCreateNewSession={vi.fn()}
        onSwitchToApi={vi.fn()}
        onOpenRiskModal={vi.fn()}
      />
    )
    expect(screen.getByTestId('gemini-legacy-draft-text').textContent).toBe(rawBridgeText)
    expect(screen.getByTestId('gemini-legacy-draft-files').textContent).toContain('design-spec.pdf')
    fireEvent.click(screen.getByText('复制未发草稿'))
    expect(writeText).toHaveBeenCalledWith(rawBridgeText)
  })
})
