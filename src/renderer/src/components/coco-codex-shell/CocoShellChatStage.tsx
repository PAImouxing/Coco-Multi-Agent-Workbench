import React, { useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { CocoChatMessagesList } from './CocoChatMessagesList'
import { CocoCodexComposer } from './CocoCodexComposer'
import { CocoEmbeddedNativeChat, type findStructuredTabById } from './CocoEmbeddedNativeChat'
import {
  CocoApiSessionReadonlyBar,
  CocoNoAgentWelcome,
  CocoRemovedAgentNoticeBar,
  resolveApiSessionReadonlyReason,
  restoreBuiltinAgentsToSidebar
} from './CocoEmptyAgentStage'
import { useCocoApiTokensStore } from './coco-api-tokens-client'
import { CocoFirstRun, type useFirstRun } from './CocoFirstRun'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import {
  GEMINI_DESKTOP_RISK_CONSENT_VERSION,
  buildCocoComposerDraftKey,
  resolveGeminiComposerAccountRef,
  resolveGeminiSessionApiToken,
  resolveGeminiSessionIsolation,
  resolveLegacyGeminiDraft
} from './coco-gemini-channels'
import { useSessionDrafts } from './coco-composer-session'
import {
  CocoGeminiChannelReadonlyBar,
  CocoGeminiDesktopRiskModal
} from './CocoGeminiChannelControls'
import type { CocoAgentEntry, CocoChatMessage, CocoRecentSession } from './coco-codex-shell-types'
import type { CocoActiveApiStream } from './use-coco-api-direct-chat'
import type { useCocoCrossModelReview } from './use-coco-cross-model-review'
import type { useCocoShellExecution } from './use-coco-shell-execution'

export function CocoShellChatStage(props: {
  activeWorktreeId: string | null
  activeSessionId: string | null
  activeAgentId: string
  activeSession: CocoRecentSession | null
  currentAgent: CocoAgentEntry | null
  sessionAgent: CocoAgentEntry | null
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  currentMessages: readonly CocoChatMessage[]
  activeApiStream?: CocoActiveApiStream | null
  onStopApiStream?: () => void
  matchedRawVault: AiVaultSession | null
  isWelcomeEmpty: boolean
  setup: ReturnType<typeof useFirstRun>
  liveNativeTab: ReturnType<typeof findStructuredTabById>
  activeBridge: NativeChatEmbeddedBridge | null
  activeContext: { projectName: string; branchName: string; workDir: string }
  execution: ReturnType<typeof useCocoShellExecution>
  crossReview: ReturnType<typeof useCocoCrossModelReview>
  onBridgeChange: (bridge: NativeChatEmbeddedBridge | null) => void
  onTurnEnded: () => void
  onOpenDetectModal: () => void
  onOpenApiTokenSettings: () => void
}): React.JSX.Element {
  const {
    activeWorktreeId,
    activeSessionId,
    activeAgentId,
    activeSession,
    currentAgent,
    sessionAgent,
    agentMap,
    currentMessages,
    activeApiStream = null,
    onStopApiStream,
    matchedRawVault,
    isWelcomeEmpty,
    setup,
    liveNativeTab,
    activeBridge,
    activeContext,
    execution,
    crossReview,
    onBridgeChange,
    onTurnEnded,
    onOpenDetectModal,
    onOpenApiTokenSettings
  } = props

  const apiTokens = useCocoApiTokensStore((s) => s.tokens)
  const geminiChannel = useCocoCodexShellStore((s) => s.geminiChannel)
  const geminiDesktopBridgeConsent = useCocoCodexShellStore((s) => s.geminiDesktopBridgeConsent)
  const setGeminiChannel = useCocoCodexShellStore((s) => s.setGeminiChannel)
  const setGeminiDesktopBridgeConsent = useCocoCodexShellStore(
    (s) => s.setGeminiDesktopBridgeConsent
  )
  const createSession = useCocoCodexShellStore((s) => s.createSession)
  const addBuiltinAgents = useCocoCodexShellStore((s) => s.addBuiltinAgents)
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const [geminiRiskModalOpen, setGeminiRiskModalOpen] = useState(false)

  const apiReadonlyState = resolveApiSessionReadonlyReason({
    currentAgent,
    activeSession,
    messageCount: currentMessages.length,
    apiTokens
  })
  const geminiIsolation = resolveGeminiSessionIsolation({
    currentAgentId: currentAgent?.id,
    activeChannel: geminiChannel,
    activeSession,
    messageCount: currentMessages.length,
    apiTokens
  })
  const activeGeminiApiToken = useMemo(
    () =>
      currentAgent?.id === 'gemini' && geminiChannel === 'api'
        ? resolveGeminiSessionApiToken({
            activeSession,
            apiTokens,
            messageCount: currentMessages.length
          })
        : null,
    [activeSession, apiTokens, currentAgent?.id, currentMessages.length, geminiChannel]
  )
  const composerMountKey = buildCocoComposerDraftKey({
    worktreeId: activeWorktreeId ?? undefined,
    sessionId: activeSessionId,
    agentId: activeAgentId,
    geminiChannel,
    geminiAccountRef:
      currentAgent?.id === 'gemini'
        ? resolveGeminiComposerAccountRef({
            geminiChannel,
            activeSession,
            apiToken: activeGeminiApiToken
          })
        : undefined
  })
  const latestGeminiError = useMemo(() => {
    if (currentAgent?.id !== 'gemini') {
      return null
    }
    for (let index = currentMessages.length - 1; index >= 0; index -= 1) {
      const msg = currentMessages[index]
      if (msg?.role === 'assistant' && msg.error?.trim()) {
        return msg.error.trim()
      }
      if (msg?.role === 'user') {
        break
      }
    }
    return null
  }, [currentAgent?.id, currentMessages])
  const allSessionDrafts = useSessionDrafts()
  const legacyGeminiDraft = useMemo(
    () =>
      resolveLegacyGeminiDraft({
        isolation: geminiIsolation,
        activeSession,
        worktreeId: activeWorktreeId ?? undefined,
        sessionId: activeSessionId,
        drafts: allSessionDrafts
      }),
    [activeSession, activeSessionId, activeWorktreeId, allSessionDrafts, geminiIsolation]
  )
  const handleSwitchGeminiToAntigravity = (): void => {
    addBuiltinAgents(['antigravity'], { activateFirst: true })
    setActiveAgentId('antigravity')
  }
  const handleCopyLegacyDraft = (): void => {
    if (!legacyGeminiDraft || legacyGeminiDraft.text.length === 0) {
      return
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(legacyGeminiDraft.text)
        .then(() => {
          toast.success('已复制未发草稿')
        })
        .catch(() => {
          toast.info('复制失败，请手动选中上方只读草稿复制')
        })
    }
  }
  const shouldShowFirstRun = Boolean(
    currentAgent &&
    currentAgent.id !== 'gemini' &&
    setup &&
    isWelcomeEmpty &&
    (!activeSession || activeSession.agentId === activeAgentId)
  )

  return (
    <div className="coco-v2-chat-stage">
      {!currentAgent && !activeSession ? (
        <CocoNoAgentWelcome
          onOpenDetectModal={onOpenDetectModal}
          onOpenApiTokenSettings={onOpenApiTokenSettings}
        />
      ) : shouldShowFirstRun && currentAgent && setup ? (
        <CocoFirstRun
          setup={setup}
          agent={currentAgent}
          onWeb={() => execution.handleOpenPreview(undefined, true)}
        />
      ) : (
        <>
          {liveNativeTab ? (
            <CocoEmbeddedNativeChat
              key={liveNativeTab.id}
              nativeTabId={liveNativeTab.id}
              onBridgeChange={onBridgeChange}
              onCrossModelReviewMessage={crossReview.openForMessage}
              onAssistantTurnCompleted={crossReview.handleAssistantTurnCompleted}
              onTurnEnded={onTurnEnded}
            />
          ) : (
            <CocoChatMessagesList
              messages={currentMessages}
              streamingMessage={activeApiStream}
              agentMap={agentMap}
              fallbackAgent={currentAgent ?? sessionAgent}
              canResumeVaultChat={Boolean(matchedRawVault && currentAgent)}
              resumingVault={execution.resumingVault}
              onResumeVaultChat={execution.handleResumeVaultChat}
              onOpenGeminiWeb={execution.handleOpenGeminiWeb}
            />
          )}
          {currentAgent && activeSession && apiReadonlyState ? (
            <CocoApiSessionReadonlyBar
              session={activeSession}
              currentAgent={currentAgent}
              currentFingerprint={apiReadonlyState.currentFingerprint}
              reason={apiReadonlyState.reason}
            />
          ) : currentAgent && geminiIsolation ? (
            <CocoGeminiChannelReadonlyBar
              isolation={geminiIsolation}
              legacyDraft={legacyGeminiDraft}
              onCreateNewSession={() => {
                createSession({
                  worktreeId: activeWorktreeId ?? undefined,
                  branch: activeContext.branchName || undefined
                })
              }}
              onSwitchToApi={() => setGeminiChannel('api')}
              onSwitchToAntigravity={handleSwitchGeminiToAntigravity}
              onOpenRiskModal={() => setGeminiRiskModalOpen(true)}
              onOpenApiTokenSettings={onOpenApiTokenSettings}
              onCopyLegacyDraft={handleCopyLegacyDraft}
            />
          ) : currentAgent ? (
            <CocoCodexComposer
              key={composerMountKey}
              currentAgent={currentAgent}
              workDir={activeContext.workDir}
              projectName={activeContext.projectName}
              branchName={activeContext.branchName}
              worktreeId={activeWorktreeId ?? undefined}
              embeddedBridge={activeBridge}
              isApiStreaming={Boolean(activeApiStream)}
              geminiErrorText={latestGeminiError}
              onOpenGeminiDesktopRiskModal={() => setGeminiRiskModalOpen(true)}
              onStopApiStream={onStopApiStream}
              onOpenTerminal={() => execution.handleOpenTerminal(true)}
              onOpenDiff={execution.handleToggleDiff}
              onOpenPreview={() => execution.handleOpenPreview(undefined, true)}
              onUserMessageSent={crossReview.handleUserTurnSent}
              onExecuteAgentPrompt={execution.handleExecuteAgentPrompt}
            />
          ) : sessionAgent ? (
            <CocoRemovedAgentNoticeBar
              sessionAgent={sessionAgent}
              onOpenDetectModal={onOpenDetectModal}
              onRestoreBuiltinAgent={(agent) => {
                void restoreBuiltinAgentsToSidebar([agent.id], { activateFirst: true }).then(
                  (res) => {
                    if (res.ok) {
                      toast.success(`已将「${agent.name}」加回侧边栏`)
                    }
                  }
                )
              }}
            />
          ) : null}
        </>
      )}
      <CocoGeminiDesktopRiskModal
        open={geminiRiskModalOpen}
        initialChecked={geminiDesktopBridgeConsent.accepted}
        onClose={() => setGeminiRiskModalOpen(false)}
        onConfirmRisk={() => {
          setGeminiDesktopBridgeConsent({
            accepted: true,
            acceptedAt: Date.now(),
            version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
          })
          setGeminiChannel('desktop-bridge')
          setGeminiRiskModalOpen(false)
        }}
      />
    </div>
  )
}
