import { toast } from 'sonner'
import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import { useAppStore } from '@/store/index'
import { dispatchApiDirectSessionPrompt } from './coco-api-direct-dispatch'
import { buildGeminiCliSetupCommand } from './coco-native-chat-launcher'
import { dispatchRawPtyCommandWhenReady } from './coco-pty-dispatch'
import { useCocoApiTokensStore } from './coco-api-tokens-client'
import {
  isGeminiDesktopAgentId,
  resolveGeminiSessionApiToken,
  resolveGeminiSessionIsolation
} from './coco-gemini-channels'
import {
  isAnyGeminiDesktopBridgeStreaming,
  sendGeminiDesktopBridgePrompt
} from './use-coco-gemini-desktop-bridge'
import {
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'

export function buildGeminiApiAgentEntry(
  agent: CocoAgentEntry,
  token: CustomApiTokenSummary | null
): CocoAgentEntry {
  return {
    ...agent,
    kind: 'api',
    apiTokenId: token?.id,
    apiProvider: token?.provider,
    apiModels: token?.models ?? [],
    defaultModel: token?.defaultModel || token?.models[0] || agent.defaultModel
  }
}

export function setupGeminiCliInWorktree(params: {
  worktreeId: string
  setActiveView: (view: 'terminal') => void
  createTab: (worktreeId: string) => { id: string }
  setActiveDrawer: (drawer: 'terminal') => void
}): void {
  params.setActiveView('terminal')
  const tab = params.createTab(params.worktreeId)
  useAppStore.getState().setActiveTab(tab.id)
  dispatchRawPtyCommandWhenReady({
    worktreeId: params.worktreeId,
    tabId: tab.id,
    command: buildGeminiCliSetupCommand()
  })
  params.setActiveDrawer('terminal')
}

export function tryDispatchGeminiChannelPrompt(params: {
  agent: CocoAgentEntry
  prompt: string
  session: CocoRecentSession | null
  onClearDrawer: () => void
}): boolean {
  const { agent, prompt, session, onClearDrawer } = params
  const isDesktopAgent = isGeminiDesktopAgentId(agent.id) || agent.kind === 'desktop'
  if (agent.id !== 'gemini' && !isDesktopAgent) {
    return false
  }
  const shellState = useCocoCodexShellStore.getState()
  const geminiChannel = shellState.geminiChannel
  if (!isDesktopAgent && geminiChannel === 'cli') {
    toast.info(
      'Gemini CLI 通道已下线，历史与草稿已只读保留，请在侧边栏选择已添加的独立代理新建对话'
    )
    return true
  }
  if (isDesktopAgent || geminiChannel === 'desktop-bridge') {
    const messageCount = session ? (shellState.messagesBySession[session.id]?.length ?? 0) : 0
    const isolation = resolveGeminiSessionIsolation({
      currentAgentId: agent.id,
      activeChannel: 'desktop-bridge',
      activeSession: session,
      messageCount,
      desktopBridgeConsentAccepted: shellState.geminiDesktopBridgeConsent.accepted
    })
    if (isolation) {
      toast.info(
        isolation.reason === 'desktop-bridge-consent-required'
          ? '请先阅读并确认 Gemini 桌面端桥接风险说明后再发送'
          : isolation.reason === 'desktop-bridge-session-frozen'
            ? '当前桌面端桥接会话已防串台冻结为只读，请新建独立桥接会话'
            : '当前会话处于跨通道或旧记录只读隔离态，请新建独立会话后再发送'
      )
      return true
    }
    if (isAnyGeminiDesktopBridgeStreaming()) {
      toast.info('桌面端桥接全应用单飞运行中，请等待当前回复完成或先点击停止')
      return true
    }
    onClearDrawer()
    void sendGeminiDesktopBridgePrompt({ session, text: prompt })
    return true
  }
  if (geminiChannel === 'api') {
    const apiTokens = useCocoApiTokensStore.getState().tokens
    const messageCount = session ? (shellState.messagesBySession[session.id]?.length ?? 0) : 0
    const isolation = resolveGeminiSessionIsolation({
      currentAgentId: agent.id,
      activeChannel: geminiChannel,
      activeSession: session,
      messageCount,
      apiTokens
    })
    if (isolation) {
      toast.info(
        isolation.reason === 'cli-channel-removed'
          ? '此会话来自已下线的 Gemini CLI 通道，已保持只读以防误扣费，请确认后新建官方 API 对话'
          : isolation.reason === 'account-mismatch-or-unavailable'
            ? '该会话绑定的官方 API 令牌已失效或变化，已保持只读，请新建会话'
            : '当前会话处于跨通道或旧记录只读隔离态，请新建独立会话后再发送'
      )
      return true
    }
    const geminiToken = resolveGeminiSessionApiToken({
      activeSession: session,
      apiTokens,
      messageCount
    })
    if (!geminiToken) {
      toast.info('尚未配置 Google Gemini 官方 API 令牌，请先完成配置')
      shellState.openAddAgentModal('api')
      return true
    }
    dispatchApiDirectSessionPrompt(
      buildGeminiApiAgentEntry(agent, geminiToken),
      prompt,
      session,
      onClearDrawer
    )
    return true
  }
  return false
}

export function checkGeminiPreSendGuard(params: {
  agentId: string
  agentKind?: CocoAgentEntry['kind']
  sessionId: string | null
}):
  | { blocked: true }
  | {
      blocked: false
      geminiApiToken: CustomApiTokenSummary | null
      isGeminiApi: boolean
      isGeminiDesktopBridge?: boolean
    } {
  const preSendShell = useCocoCodexShellStore.getState()
  const isDesktopAgent = isGeminiDesktopAgentId(params.agentId) || params.agentKind === 'desktop'
  if (params.agentId !== 'gemini' && !isDesktopAgent) {
    return { blocked: false, geminiApiToken: null, isGeminiApi: false }
  }
  const activeGeminiChannel = isDesktopAgent ? 'desktop-bridge' : preSendShell.geminiChannel
  if (!isDesktopAgent && activeGeminiChannel === 'cli') {
    toast.info(
      'Gemini CLI 通道已下线，历史与草稿已只读保留，请在侧边栏选择已添加的独立代理新建对话'
    )
    return { blocked: true }
  }
  const preSendSession =
    preSendShell.recentSessions.find((item) => item.id === params.sessionId) ?? null
  const messageCount = preSendSession
    ? (preSendShell.messagesBySession[preSendSession.id]?.length ?? 0)
    : 0
  if (isDesktopAgent || activeGeminiChannel === 'desktop-bridge') {
    const isolation = resolveGeminiSessionIsolation({
      currentAgentId: params.agentId,
      activeChannel: 'desktop-bridge',
      activeSession: preSendSession,
      messageCount,
      desktopBridgeConsentAccepted: preSendShell.geminiDesktopBridgeConsent.accepted
    })
    if (isolation) {
      toast.info(
        isolation.reason === 'desktop-bridge-consent-required'
          ? '请先阅读并确认 Gemini 桌面端桥接风险说明后再发送'
          : isolation.reason === 'desktop-bridge-session-frozen'
            ? '检测到桌面 2 已切换对话或重启，本会话已冻结为只读，请新建独立桥接会话'
            : '当前会话处于跨通道或旧记录只读隔离态，请新建独立会话后再发送'
      )
      return { blocked: true }
    }
    if (isAnyGeminiDesktopBridgeStreaming()) {
      toast.info('桌面端桥接全应用单飞运行中，请等待当前回复完成或先点击停止')
      return { blocked: true }
    }
    return {
      blocked: false,
      geminiApiToken: null,
      isGeminiApi: false,
      isGeminiDesktopBridge: true
    }
  }
  const apiTokens = useCocoApiTokensStore.getState().tokens
  const isolation = resolveGeminiSessionIsolation({
    currentAgentId: params.agentId,
    activeChannel: activeGeminiChannel,
    activeSession: preSendSession,
    messageCount,
    apiTokens
  })
  if (isolation) {
    toast.info(
      isolation.reason === 'cli-channel-removed'
        ? '此会话来自已下线的 Gemini CLI 通道，已保持只读以防误扣费，请确认后新建官方 API 对话'
        : isolation.reason === 'account-mismatch-or-unavailable'
          ? '该会话绑定的官方 API 令牌已失效或变化，已保持只读以防跨账号混发，请新建会话'
          : '当前会话处于跨通道或旧记录只读隔离态，请新建独立会话后再发送'
    )
    return { blocked: true }
  }
  const geminiApiToken = resolveGeminiSessionApiToken({
    activeSession: preSendSession,
    apiTokens,
    messageCount
  })
  if (!geminiApiToken) {
    toast.info('尚未配置 Google Gemini 官方 API 令牌，请先完成配置（不会静默回退到第三方或命令行）')
    preSendShell.openAddAgentModal('api')
    return { blocked: true }
  }
  return {
    blocked: false,
    geminiApiToken,
    isGeminiApi: true
  }
}

export async function executeGeminiDesktopBridgeSend(params: {
  sessionId: string | null
  text: string
  begin: () => boolean
  finish: (clearDraft: boolean) => void
}): Promise<void> {
  const store = useCocoCodexShellStore.getState()
  const session = store.recentSessions.find((item) => item.id === params.sessionId) ?? null
  if (!params.begin()) {
    return
  }
  let clearDraft = false
  try {
    const res = await sendGeminiDesktopBridgePrompt({ session, text: params.text })
    clearDraft = res.clearDraft
  } catch {
    toast.error('桌面端桥接发送失败，已保留当前草稿')
  }
  params.finish(clearDraft)
}
