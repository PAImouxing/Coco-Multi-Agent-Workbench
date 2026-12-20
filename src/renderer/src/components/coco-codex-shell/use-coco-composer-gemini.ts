import { useCallback, useEffect, useMemo } from 'react'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { useAppStore } from '@/store/index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  buildApiAgentId,
  parseApiTokenIdFromAgentId,
  useCocoApiTokensStore
} from './coco-api-tokens-client'
import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import {
  buildCocoComposerDraftKey,
  findActiveGeminiApiToken,
  isGeminiDesktopAgentId,
  resolveGeminiComposerAccountRef,
  resolveGeminiSessionApiToken
} from './coco-gemini-channels'
import {
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import {
  buildGeminiApiAgentEntry,
  checkGeminiPreSendGuard,
  setupGeminiCliInWorktree,
  tryDispatchGeminiChannelPrompt
} from './coco-composer-gemini-dispatch'

export {
  buildGeminiApiAgentEntry,
  checkGeminiPreSendGuard,
  setupGeminiCliInWorktree,
  tryDispatchGeminiChannelPrompt
}

export function useCocoEffectiveModelAgent(
  currentAgent: CocoAgentEntry,
  activeSession: CocoRecentSession | null
) {
  const geminiChannel = useCocoCodexShellStore((s) => s.geminiChannel)
  const activeSessionMessageCount = useCocoCodexShellStore((s) =>
    activeSession ? (s.messagesBySession[activeSession.id]?.length ?? 0) : 0
  )
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)
  const isGeminiApiChannel = currentAgent.id === 'gemini' && geminiChannel === 'api'
  const geminiApiToken = useMemo(
    () =>
      isGeminiApiChannel
        ? resolveGeminiSessionApiToken({
            activeSession,
            apiTokens,
            messageCount: activeSessionMessageCount
          })
        : null,
    [activeSession, activeSessionMessageCount, apiTokens, isGeminiApiChannel]
  )
  const effectiveAgentForModel = useMemo<CocoAgentEntry>(
    () =>
      isGeminiApiChannel ? buildGeminiApiAgentEntry(currentAgent, geminiApiToken) : currentAgent,
    [currentAgent, geminiApiToken, isGeminiApiChannel]
  )
  return { apiTokens, isGeminiApiChannel, effectiveAgentForModel }
}

export function resolveSendApiToken(
  isApiDirect: boolean,
  currentAgent: CocoAgentEntry,
  geminiApiToken: CustomApiTokenSummary | null
): CustomApiTokenSummary | null {
  if (!isApiDirect) {
    return null
  }
  if (geminiApiToken) {
    return geminiApiToken
  }
  const tokenId = currentAgent.apiTokenId ?? parseApiTokenIdFromAgentId(currentAgent.id)
  if (!tokenId) {
    return null
  }
  return useCocoApiTokensStore.getState().tokens.find((item) => item.id === tokenId) ?? null
}

export function triggerCrossReviewBaseline(params: {
  workDir: string
  capturedSessionId: string
  agentId: string
  worktreeId?: string
  fullPrompt: string
  isCurrentSeq: () => boolean
  onUserMessageSent: (sessionKey: string, baselineId: string, prompt: string) => void
}): void {
  if (!params.workDir || !window.api.pipelines?.beginReviewTurn) {
    return
  }
  void window.api.pipelines
    .beginReviewTurn(params.workDir)
    .then((resolvedBaseline) => {
      if (!resolvedBaseline || !params.isCurrentSeq()) {
        return
      }
      const store = useCocoCodexShellStore.getState()
      const app = useAppStore.getState()
      if (
        store.activeSessionId === params.capturedSessionId &&
        store.activeAgentId === params.agentId &&
        app.activeWorktreeId === params.worktreeId
      ) {
        params.onUserMessageSent(params.capturedSessionId, resolvedBaseline, params.fullPrompt)
      }
    })
    .catch(() => {})
}

export function useCocoComposerAllWorktrees() {
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  return useMemo(
    () =>
      repos.flatMap((repo) =>
        (worktreesByRepo[repo.id] ?? []).map((wt) => ({
          id: wt.id,
          displayName: wt.displayName || repo.displayName,
          branch: wt.branch || 'main'
        }))
      ),
    [repos, worktreesByRepo]
  )
}

export function useCocoPendingDraftSync(
  draftKey: string,
  draft: string,
  setDraft: (text: string) => void
): void {
  const pending = useCocoCodexShellStore((s) => s.pendingComposerDraft)
  useEffect(() => {
    const store = useCocoCodexShellStore.getState()
    if (!pending || pending.key !== draftKey || store.pendingComposerDraft !== pending) {
      return
    }
    store.consumePendingComposerDraft(pending.id)
    setDraft(draft ? `${draft}\n\n${pending.text}` : pending.text)
  }, [draft, draftKey, pending, setDraft])
}

export function useCocoComposerGeminiState(params: {
  currentAgent: CocoAgentEntry
  activeSession?: CocoRecentSession | null
  worktreeId?: string
  sessionId?: string | null
  embeddedBridge: NativeChatEmbeddedBridge | null
  geminiErrorText?: string | null
}) {
  const {
    currentAgent,
    activeSession = null,
    worktreeId,
    sessionId = null,
    geminiErrorText
  } = params
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const geminiChannel = useCocoCodexShellStore((s) => s.geminiChannel)
  const geminiDesktopBridgeConsent = useCocoCodexShellStore((s) => s.geminiDesktopBridgeConsent)
  const setGeminiChannel = useCocoCodexShellStore((s) => s.setGeminiChannel)
  const openAddAgentModal = useCocoCodexShellStore((s) => s.openAddAgentModal)
  const addBuiltinAgents = useCocoCodexShellStore((s) => s.addBuiltinAgents)
  const addApiTokenAgent = useCocoCodexShellStore((s) => s.addApiTokenAgent)
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const sessionMessageCount = useCocoCodexShellStore((s) =>
    activeSession ? (s.messagesBySession[activeSession.id]?.length ?? 0) : 0
  )
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)

  const isGeminiAgent = currentAgent.id === 'gemini'
  const isGeminiDesktopAgent =
    isGeminiDesktopAgentId(currentAgent.id) || currentAgent.kind === 'desktop'
  const activeGeminiApiToken = useMemo(
    () =>
      isGeminiAgent
        ? resolveGeminiSessionApiToken({
            activeSession,
            apiTokens,
            messageCount: sessionMessageCount
          })
        : null,
    [activeSession, apiTokens, isGeminiAgent, sessionMessageCount]
  )
  const geminiAccountRef = useMemo(
    () =>
      isGeminiAgent
        ? resolveGeminiComposerAccountRef({
            geminiChannel,
            activeSession,
            apiToken: activeGeminiApiToken
          })
        : undefined,
    [activeGeminiApiToken, activeSession, geminiChannel, isGeminiAgent]
  )
  const draftKey = buildCocoComposerDraftKey({
    worktreeId,
    sessionId,
    agentId: activeAgentId,
    geminiChannel,
    geminiAccountRef
  })
  const isApiAgent = currentAgent.kind === 'api' || (isGeminiAgent && geminiChannel === 'api')
  const resolvedGeminiErrorText =
    isGeminiAgent && geminiChannel === 'api' ? geminiErrorText || null : null

  const handleSwitchGeminiToApi = useCallback(() => {
    const officialToken = activeGeminiApiToken ?? findActiveGeminiApiToken(apiTokens)
    if (officialToken) {
      const apiAgentId = buildApiAgentId(officialToken.id)
      addApiTokenAgent(officialToken.id, {
        activate: true,
        defaultModel: officialToken.defaultModel
      })
      setActiveAgentId(apiAgentId)
      return
    }
    openAddAgentModal('api')
  }, [activeGeminiApiToken, addApiTokenAgent, apiTokens, openAddAgentModal, setActiveAgentId])

  const handleSwitchGeminiToAntigravity = useCallback(() => {
    addBuiltinAgents(['antigravity'], { activateFirst: true })
    setActiveAgentId('antigravity')
  }, [addBuiltinAgents, setActiveAgentId])

  return {
    geminiChannel,
    geminiDesktopBridgeConsent,
    setGeminiChannel,
    isGeminiAgent,
    isGeminiDesktopAgent,
    activeGeminiApiToken,
    geminiAccountRef,
    draftKey,
    isApiAgent,
    geminiErrorText: resolvedGeminiErrorText,
    geminiCliErrorText: resolvedGeminiErrorText,
    handleSwitchGeminiToApi,
    handleSwitchGeminiToAntigravity
  }
}
