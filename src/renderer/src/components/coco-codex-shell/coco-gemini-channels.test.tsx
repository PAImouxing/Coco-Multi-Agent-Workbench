// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import type { GeminiDesktopStatusSnapshot } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { GEMINI_DESKTOP_AGENT_ID, LEGACY_GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'
import {
  COCO_GEMINI_CHANNELS,
  GEMINI_DESKTOP_RISK_CONSENT_VERSION,
  LEGACY_GEMINI_CLI_META,
  buildCocoComposerDraftKey,
  buildLegacyGeminiCliDraftKey,
  findActiveGeminiApiToken,
  getGeminiChannelMeta,
  isOfficialGoogleGeminiToken,
  migrateLegacyGeminiPersistedState,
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
  CocoGeminiDesktopStatusBar,
  CocoGeminiSlowAndErrorBar
} from './CocoGeminiChannelControls'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { buildApiAgentId, useCocoApiTokensStore } from './coco-api-tokens-client'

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
    ).toEqual({ accepted: false, version: GEMINI_DESKTOP_RISK_CONSENT_VERSION })
    expect(
      sanitizeGeminiDesktopBridgeConsent({ accepted: true, acceptedAt: 1730000000000 })
    ).toEqual({ accepted: false, version: GEMINI_DESKTOP_RISK_CONSENT_VERSION })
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

    // 桌面端桥接未授权时只读拦截，授权后解锁
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'desktop-bridge',
        activeSession: null,
        messageCount: 0,
        desktopBridgeConsentAccepted: false
      })
    ).toEqual({
      readonly: true,
      reason: 'desktop-bridge-consent-required',
      activeChannel: 'desktop-bridge'
    })
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'desktop-bridge',
        activeSession: null,
        messageCount: 0,
        desktopBridgeConsentAccepted: true
      })
    ).toBeNull()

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

describe('CocoGeminiSlowAndErrorBar 官方 API 引导与真实报错直显（无跨渠道导流）', () => {
  it('直显真实报错文本且不丢失原始原因，仅提供本渠道 API 配置入口，不展示跨渠道按钮', () => {
    const onOpenApiTokenSettings = vi.fn()
    const rawError = '403 PERMISSION_DENIED: API key not valid for requested model'

    render(
      <CocoGeminiSlowAndErrorBar
        channel="api"
        errorText={rawError}
        hasGeminiApiToken={true}
        onOpenApiTokenSettings={onOpenApiTokenSettings}
      />
    )

    const errorBar = screen.getByTestId('gemini-error-notice')
    expect(errorBar.textContent).toContain(rawError)

    fireEvent.click(screen.getByText('检查 API 配置'))
    expect(onOpenApiTokenSettings).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('切到 Antigravity')).toBeNull()
    expect(screen.queryByText('桌面端桥接')).toBeNull()
  })

  it('官方 API 通道未配置令牌时仅展示本渠道配置提示与按钮（绝不锁输入框，不跨渠道导流）', () => {
    const onOpenApiTokenSettings = vi.fn()

    render(
      <CocoGeminiSlowAndErrorBar
        channel="api"
        errorText={null}
        hasGeminiApiToken={false}
        onOpenApiTokenSettings={onOpenApiTokenSettings}
      />
    )

    const noticeText = screen.getByTestId('gemini-api-missing-notice').textContent ?? ''
    expect(noticeText).toContain('官方 API 直连已就绪')
    expect(noticeText).not.toContain('Antigravity')
    fireEvent.click(screen.getByText('配置 API 令牌'))
    expect(onOpenApiTokenSettings).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('改用 Antigravity')).toBeNull()
    expect(screen.queryByText('切换到桌面端桥接')).toBeNull()
  })
})

describe('CocoGeminiChannelReadonlyBar 与 CocoGeminiDesktopStatusBar 交互守卫', () => {
  it('桌面端桥接未授权只读条仅展示本渠道风险启用入口，无跨渠道导流按钮或文案', () => {
    const isolation = resolveGeminiSessionIsolation({
      currentAgentId: 'gemini',
      activeChannel: 'desktop-bridge',
      activeSession: null,
      messageCount: 0,
      desktopBridgeConsentAccepted: false
    })
    expect(isolation?.reason).toBe('desktop-bridge-consent-required')

    const onOpenRiskModal = vi.fn()
    render(
      <CocoGeminiChannelReadonlyBar
        isolation={isolation!}
        onCreateNewSession={vi.fn()}
        onOpenRiskModal={onOpenRiskModal}
      />
    )

    const barText = screen.getByTestId('gemini-readonly-bar').textContent ?? ''
    expect(barText).toContain('风险知情确认')
    expect(barText).not.toContain(GEMINI_DESKTOP_RISK_CONSENT_VERSION)
    expect(barText).not.toContain('官方 API')
    expect(screen.queryByText('切回官方命令行')).toBeNull()
    expect(screen.queryByText('改用官方 API 直连')).toBeNull()
    expect(screen.queryByText('改用 Antigravity')).toBeNull()
    fireEvent.click(screen.getByText('查看风险并启用'))

    expect(onOpenRiskModal).toHaveBeenCalledTimes(1)
  })

  it('旧 CLI 会话只读条完整展示未发草稿、提供复制与管理代理入口且无跨渠道强切按钮', () => {
    const onOpenAddAgent = vi.fn()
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
        onOpenRiskModal={vi.fn()}
        onOpenAddAgent={onOpenAddAgent}
        onCopyLegacyDraft={onCopyLegacyDraft}
      />
    )

    expect(screen.getByTestId('gemini-readonly-bar').textContent).toContain('绝不静默切换其他渠道')
    expect(screen.getByTestId('gemini-legacy-draft').textContent).toContain(
      '请帮我继续核对安装包排除项'
    )
    expect(screen.queryByText('切回官方命令行')).toBeNull()
    expect(screen.queryByText('用官方 API 新建对话')).toBeNull()
    expect(screen.queryByText('改用 Antigravity')).toBeNull()

    fireEvent.click(screen.getByText('管理代理'))
    fireEvent.click(screen.getByText('复制未发草稿'))

    expect(onOpenAddAgent).toHaveBeenCalledTimes(1)
    expect(onCopyLegacyDraft).toHaveBeenCalledTimes(1)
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

    // 7. 桌面端桥接：未授权拒写、授权解锁、冻结与撤销后立刻恢复拒写
    store.getState().setGeminiDesktopBridgeConsent({
      accepted: false,
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    })
    store.setState({ geminiChannel: 'desktop-bridge', activeSessionId: null })
    expect(store.getState().recordUserMessage('should block unconsented bridge')).toBeNull()
    store.getState().setGeminiDesktopBridgeConsent({
      accepted: true,
      acceptedAt: Date.now(),
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    })
    expect(store.getState().geminiDesktopBridgeConsent.accepted).toBe(true)
    store.getState().setGeminiChannel('desktop-bridge')
    expect(store.getState().activeSessionId).toBeNull()
    const bridgeSession = store.getState().recordUserMessage('hello wave2b bridge')
    expect(bridgeSession?.geminiChannel).toBe('desktop-bridge')
    expect(bridgeSession?.geminiAccountRef).toBe('desktop-bridge:local')
    store.getState().freezeSessionGeminiDesktop(bridgeSession!.id, '窗口已切换对话')
    expect(store.getState().recordUserMessage('should block frozen bridge')).toBeNull()
    store.getState().setGeminiDesktopBridgeConsent({
      accepted: false,
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    })
    store.setState({ activeSessionId: null })
    expect(store.getState().recordUserMessage('should block after revoke')).toBeNull()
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
        onOpenRiskModal={vi.fn()}
      />
    )
    expect(screen.getByTestId('gemini-legacy-draft-text').textContent).toBe(rawBridgeText)
    expect(screen.getByTestId('gemini-legacy-draft-files').textContent).toContain('design-spec.pdf')
    fireEvent.click(screen.getByText('复制未发草稿'))
    expect(writeText).toHaveBeenCalledWith(rawBridgeText)
  })

  it('Stage 1 拆分迁移：三类老会话无损归属且幂等，缺失令牌与旧 CLI 严格保留只读不静默切付费 API', () => {
    const legacyPersisted = {
      activeAgentId: 'gemini',
      activeSessionId: 's-desktop',
      addedBuiltinAgentIds: ['codex', 'gemini'],
      addedApiTokenIds: [],
      geminiChannel: 'desktop-bridge' as const,
      geminiDesktopBridgeConsent: {
        accepted: true,
        acceptedAt: 1730000000000,
        version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
      },
      recentSessions: [
        {
          id: 's-desktop',
          title: '桌面桥接老会话',
          agentId: 'gemini',
          geminiChannel: 'desktop-bridge' as const,
          geminiAccountRef: 'desktop-bridge:local',
          updatedAt: 300
        },
        {
          id: 's-api-bound',
          title: '官方 API 老会话',
          agentId: 'gemini',
          geminiChannel: 'api' as const,
          geminiAccountRef: 'api:tok-official',
          updatedAt: 200
        },
        {
          id: 's-api-missing-ref',
          title: '无令牌绑定 API 老会话',
          agentId: 'gemini',
          geminiChannel: 'api' as const,
          geminiAccountRef: 'api:none',
          updatedAt: 150
        },
        {
          id: 's-cli',
          title: '旧 CLI 老会话',
          agentId: 'gemini',
          geminiChannel: 'cli' as const,
          geminiAccountRef: 'cli:local',
          updatedAt: 100
        }
      ],
      messagesBySession: {
        's-desktop': [
          {
            id: 'm-1',
            role: 'user' as const,
            content: 'hello desktop',
            agentId: 'gemini',
            model: '__coco_default__',
            createdAt: 1
          }
        ],
        's-api-bound': [
          {
            id: 'm-2',
            role: 'user' as const,
            content: 'hello api',
            agentId: 'gemini',
            model: 'gemini-2.5-pro',
            createdAt: 2
          }
        ],
        's-cli': [
          {
            id: 'm-3',
            role: 'user' as const,
            content: 'hello cli',
            agentId: 'gemini',
            model: '__coco_default__',
            createdAt: 3
          }
        ]
      }
    }

    const migratedOnce = migrateLegacyGeminiPersistedState(legacyPersisted)
    const migratedTwice = migrateLegacyGeminiPersistedState(migratedOnce)
    // 幂等性：重复迁移结果完全一致
    expect(migratedTwice).toEqual(migratedOnce)

    const byId = new Map((migratedOnce.recentSessions ?? []).map((s) => [s.id, s]))
    // 1. desktop-bridge 历史会话迁移归属 gemini-desktop（不静默改付费 API）
    expect(byId.get('s-desktop')?.agentId).toBe(GEMINI_DESKTOP_AGENT_ID)
    expect(migratedOnce.messagesBySession?.['s-desktop']?.[0]?.agentId).toBe(
      GEMINI_DESKTOP_AGENT_ID
    )
    expect(migratedOnce.activeAgentId).toBe(GEMINI_DESKTOP_AGENT_ID)
    expect(migratedOnce.addedBuiltinAgentIds).toEqual(['codex', GEMINI_DESKTOP_AGENT_ID])

    // 2. api 历史会话带有效令牌引用时关联标准 API 代理；缺失令牌引用时保持只读不换号
    expect(byId.get('s-api-bound')?.agentId).toBe(buildApiAgentId('tok-official'))
    expect(migratedOnce.messagesBySession?.['s-api-bound']?.[0]?.agentId).toBe(
      buildApiAgentId('tok-official')
    )
    expect(migratedOnce.addedApiTokenIds).toEqual(['tok-official'])
    expect(byId.get('s-api-missing-ref')?.agentId).toBe('gemini')
    expect(
      resolveGeminiSessionIsolation({
        currentAgentId: 'gemini',
        activeChannel: 'api',
        activeSession: byId.get('s-api-missing-ref') ?? null,
        messageCount: 1,
        apiTokens: [buildToken({ id: 'tok-other' })]
      })
    ).toEqual({
      readonly: true,
      reason: 'account-mismatch-or-unavailable',
      activeChannel: 'api',
      sessionChannel: 'api'
    })

    // 3. cli 历史会话保持只读保留，绝不自动切换付费 API 或 gemini-desktop
    expect(byId.get('s-cli')?.agentId).toBe('gemini')
    expect(migratedOnce.messagesBySession?.['s-cli']?.[0]?.agentId).toBe('gemini')
    const cliSlice = resolveInitialShellSliceFromPersisted({
      activeAgentId: 'gemini',
      addedBuiltinAgentIds: ['gemini'],
      geminiChannel: 'cli',
      recentSessions: [
        {
          id: 's-cli-only',
          title: '旧 CLI',
          agentId: 'gemini',
          geminiChannel: 'cli',
          updatedAt: 100
        }
      ]
    })
    expect(cliSlice.geminiChannel).toBe('cli')
    expect(cliSlice.recentSessions[0]?.agentId).toBe('gemini')
    expect(cliSlice.activeAgentId).toBe('gemini')
  })

  it('CocoGeminiDesktopStatusBar 已授权就绪态返回 null（零顶部常驻绿条），仅异常/未授权/冷却/耗尽时渲染', () => {
    const baseStatus: GeminiDesktopStatusSnapshot = {
      platform: 'win32',
      consent: {
        accepted: true,
        version: GEMINI_DESKTOP_RISK_CONSENT_VERSION,
        acceptedAt: 1730000000000
      },
      quota: {
        dailyUsed: 2,
        dailyLimit: 60,
        hourlyUsed: 1,
        hourlyLimit: 12,
        cooldownRemainingMs: 0,
        inFlight: false
      },
      circuit: { tripped: false },
      lastHealth: null,
      barState: 'ready',
      unknownSendSessionIds: []
    }
    const baseHandlers = {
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

    // 1. 已授权 + 正常就绪态 -> 返回 null（无顶部常驻绿条）
    const { container, rerender } = render(
      <CocoGeminiDesktopStatusBar status={baseStatus} consentAccepted={true} {...baseHandlers} />
    )
    expect(container.firstChild).toBeNull()
    expect(screen.queryByTestId('gemini-desktop-status-stack')).toBeNull()

    // 2. 未授权 -> 渲染 unconsented 提示条
    rerender(
      <CocoGeminiDesktopStatusBar status={baseStatus} consentAccepted={false} {...baseHandlers} />
    )
    expect(screen.getByTestId('gemini-bridge-bar').getAttribute('data-bar-state')).toBe(
      'unconsented'
    )

    // 3. 冷却中 -> 渲染 busy_or_cooldown 提示条
    rerender(
      <CocoGeminiDesktopStatusBar
        status={baseStatus}
        consentAccepted={true}
        {...baseHandlers}
        cooldownRemainingSec={15}
      />
    )
    expect(screen.getByTestId('gemini-bridge-bar').getAttribute('data-bar-state')).toBe(
      'busy_or_cooldown'
    )

    // 4. 熔断/异常 -> 渲染 tripped_or_not_ready 提示条
    rerender(
      <CocoGeminiDesktopStatusBar
        status={{
          ...baseStatus,
          barState: 'tripped_or_not_ready',
          circuit: {
            tripped: true,
            message: '桌面 2 未找到窗口',
            trippedAt: Date.now()
          }
        }}
        consentAccepted={true}
        {...baseHandlers}
      />
    )
    expect(screen.getByTestId('gemini-bridge-bar').getAttribute('data-bar-state')).toBe(
      'tripped_or_not_ready'
    )

    // 5. 残留 quota_exhausted 归并回 ready -> 返回 null（不再渲染旧硬限流拦截条）
    rerender(
      <CocoGeminiDesktopStatusBar
        status={{ ...baseStatus, barState: 'quota_exhausted' }}
        consentAccepted={true}
        {...baseHandlers}
      />
    )
    expect(screen.queryByTestId('gemini-bridge-bar')).toBeNull()
  })

  it('R1 P1#5: 旧 5 元组草稿迁移后消费旧键落盘、发送清空重启不复活，且冲突旧稿隔离可读回', () => {
    const legacyDesktopKey = buildCocoComposerDraftKey({
      worktreeId: 'wt-r1-p5',
      sessionId: 'sess-r1-p5',
      agentId: 'gemini',
      geminiChannel: 'desktop-bridge',
      geminiAccountRef: 'desktop-bridge:local'
    })
    const newDesktopKey = JSON.stringify(['wt-r1-p5', 'sess-r1-p5', GEMINI_DESKTOP_AGENT_ID])

    // 1. 旧键迁入新键并立即消费落盘；清空新键后跨重启绝不复活
    localStorage.setItem(
      'coco-composer-drafts-v1',
      JSON.stringify({ [legacyDesktopKey]: { text: '旧草稿待发', files: [] } })
    )
    rehydrateSessionDraftsFromStorage()
    expect(useSessionDrafts.getState()[newDesktopKey]?.text).toBe('旧草稿待发')
    expect(useSessionDrafts.getState()[legacyDesktopKey]).toBeUndefined()
    expect(localStorage.getItem('coco-composer-drafts-v1')).not.toContain('"desktop-bridge"')

    // 模拟发送清空新键草稿后重启
    useSessionDrafts.setState({ [newDesktopKey]: { text: '', files: [] } })
    useSessionDrafts.setState({}, true)
    rehydrateSessionDraftsFromStorage()
    expect(useSessionDrafts.getState()[newDesktopKey]).toBeUndefined()
    expect(useSessionDrafts.getState()[legacyDesktopKey]).toBeUndefined()

    // 2. 若新旧键同时存在不同非空草稿，保留新稿并将旧稿隔离到 legacy-conflict 键供回读
    localStorage.setItem(
      'coco-composer-drafts-v1',
      JSON.stringify({
        [newDesktopKey]: { text: '新草稿内容', files: [] },
        [legacyDesktopKey]: { text: '冲突旧草稿', files: [] }
      })
    )
    rehydrateSessionDraftsFromStorage()
    const stateAfterConflict = useSessionDrafts.getState()
    expect(stateAfterConflict[newDesktopKey]?.text).toBe('新草稿内容')
    expect(stateAfterConflict[legacyDesktopKey]).toBeUndefined()
    const conflictDraft = resolveLegacyGeminiDraft({
      isolation: {
        readonly: true,
        reason: 'channel-mismatch',
        activeChannel: 'api',
        sessionChannel: 'desktop-bridge'
      },
      activeSession: {
        id: 'sess-r1-p5',
        agentId: 'gemini',
        worktreeId: 'wt-r1-p5',
        geminiChannel: 'desktop-bridge',
        geminiAccountRef: 'desktop-bridge:local'
      },
      worktreeId: 'wt-r1-p5',
      sessionId: 'sess-r1-p5',
      drafts: stateAfterConflict
    })
    expect(conflictDraft?.text).toBe('冲突旧草稿')

    // 3. 5B-03：旧 3 元组（gemini-desktop）与新 3 元组（gemini-web）同时存在不同内容（含附件与首尾空白）时，
    // 保留新稿、原样找回冲突旧稿，且清空新稿并再次重启后仍可从存储恢复冲突旧稿
    const legacy3TupleKey = JSON.stringify(['wt-3t', 'sess-3t', LEGACY_GEMINI_DESKTOP_AGENT_ID])
    const new3TupleKey = JSON.stringify(['wt-3t', 'sess-3t', GEMINI_DESKTOP_AGENT_ID])
    const legacyAttachment = {
      name: 'notes.md',
      path: 'D:/repo/notes.md',
      hasAbsolutePath: true
    }
    const newAttachment = {
      name: 'current.md',
      path: 'D:/repo/current.md',
      hasAbsolutePath: true
    }
    useSessionDrafts.setState({}, true)
    localStorage.setItem(
      'coco-composer-drafts-v1',
      JSON.stringify({
        [new3TupleKey]: { text: '  新网页端草稿  ', files: [newAttachment] },
        [legacy3TupleKey]: { text: '  旧三元组冲突草稿\n', files: [legacyAttachment] }
      })
    )
    rehydrateSessionDraftsFromStorage()
    const stateAfter3TupleConflict = useSessionDrafts.getState()
    expect(stateAfter3TupleConflict[new3TupleKey]).toEqual({
      text: '  新网页端草稿  ',
      files: [newAttachment]
    })
    expect(stateAfter3TupleConflict[legacy3TupleKey]).toBeUndefined()

    const resolve3TupleConflict = (drafts: ReturnType<typeof useSessionDrafts.getState>) =>
      resolveLegacyGeminiDraft({
        isolation: {
          readonly: true,
          reason: 'channel-mismatch',
          activeChannel: 'api',
          sessionChannel: 'desktop-bridge'
        },
        activeSession: {
          id: 'sess-3t',
          agentId: 'gemini',
          worktreeId: 'wt-3t',
          geminiChannel: 'desktop-bridge',
          geminiAccountRef: 'desktop-bridge:local'
        },
        worktreeId: 'wt-3t',
        sessionId: 'sess-3t',
        drafts
      })

    const recovered3Tuple = resolve3TupleConflict(stateAfter3TupleConflict)
    expect(recovered3Tuple?.text).toBe('  旧三元组冲突草稿\n')
    expect(recovered3Tuple?.files).toEqual([legacyAttachment])

    // 清空新稿并再次重启后，冲突旧稿仍可从持久化存储恢复
    useSessionDrafts.setState({ [new3TupleKey]: { text: '', files: [] } })
    const persistedAfterClear = localStorage.getItem('coco-composer-drafts-v1')!
    useSessionDrafts.setState({}, true)
    localStorage.setItem('coco-composer-drafts-v1', persistedAfterClear)
    rehydrateSessionDraftsFromStorage()
    const restartedState = useSessionDrafts.getState()
    expect(restartedState[new3TupleKey]).toBeUndefined()
    const recoveredAfterRestart = resolve3TupleConflict(restartedState)
    expect(recoveredAfterRestart?.text).toBe('  旧三元组冲突草稿\n')
    expect(recoveredAfterRestart?.files).toEqual([legacyAttachment])
  })
})
