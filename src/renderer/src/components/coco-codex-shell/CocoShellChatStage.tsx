import React from 'react'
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
  const apiReadonlyState = resolveApiSessionReadonlyReason({
    currentAgent,
    activeSession,
    messageCount: currentMessages.length,
    apiTokens
  })

  return (
    <div className="coco-v2-chat-stage">
      {!currentAgent && !activeSession ? (
        <CocoNoAgentWelcome
          onOpenDetectModal={onOpenDetectModal}
          onOpenApiTokenSettings={onOpenApiTokenSettings}
        />
      ) : currentAgent &&
        setup &&
        isWelcomeEmpty &&
        (!activeSession || activeSession.agentId === activeAgentId) ? (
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
              onSetupGeminiCli={execution.handleSetupGeminiCli}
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
          ) : currentAgent ? (
            <CocoCodexComposer
              key={JSON.stringify([activeWorktreeId, activeSessionId, activeAgentId])}
              currentAgent={currentAgent}
              workDir={activeContext.workDir}
              projectName={activeContext.projectName}
              branchName={activeContext.branchName}
              worktreeId={activeWorktreeId ?? undefined}
              embeddedBridge={activeBridge}
              isApiStreaming={Boolean(activeApiStream)}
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
    </div>
  )
}
