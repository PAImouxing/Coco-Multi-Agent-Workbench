import { toast } from 'sonner'
import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import { useAppStore } from '@/store/index'
import { dispatchApiDirectSessionPrompt } from './coco-api-direct-dispatch'
import { buildGeminiCliSetupCommand } from './coco-native-chat-launcher'
import { dispatchRawPtyCommandWhenReady } from './coco-pty-dispatch'
import { useCocoApiTokensStore } from './coco-api-tokens-client'
import { resolveGeminiSessionApiToken, resolveGeminiSessionIsolation } from './coco-gemini-channels'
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
  if (agent.id !== 'gemini') {
    return false
  }
  const shellState = useCocoCodexShellStore.getState()
  const geminiChannel = shellState.geminiChannel
  if (geminiChannel === 'cli') {
    toast.info('Gemini CLI 通道已下线，请显式切换为官方 API 直连或改用 Antigravity 后新建对话')
    return true
  }
  if (geminiChannel === 'desktop-bridge') {
    toast.info('Gemini 桌面端桥接将在第二波专题（Wave 2B）解锁，当前暂不开放发送')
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
  sessionId: string | null
}):
  | { blocked: true }
  | { blocked: false; geminiApiToken: CustomApiTokenSummary | null; isGeminiApi: boolean } {
  const preSendShell = useCocoCodexShellStore.getState()
  if (params.agentId !== 'gemini') {
    return { blocked: false, geminiApiToken: null, isGeminiApi: false }
  }
  const activeGeminiChannel = preSendShell.geminiChannel
  if (activeGeminiChannel === 'cli') {
    toast.info('Gemini CLI 通道已下线，请显式切换为官方 API 直连或改用 Antigravity 后新建对话')
    return { blocked: true }
  }
  if (activeGeminiChannel === 'desktop-bridge') {
    toast.info('Gemini 桌面端桥接将在第二波专题（Wave 2B）解锁，当前暂不开放发送')
    return { blocked: true }
  }
  const preSendSession =
    preSendShell.recentSessions.find((item) => item.id === params.sessionId) ?? null
  const apiTokens = useCocoApiTokensStore.getState().tokens
  const messageCount = preSendSession
    ? (preSendShell.messagesBySession[preSendSession.id]?.length ?? 0)
    : 0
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
