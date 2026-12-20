import React, { Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { isStructuredTab } from '../../../../shared/agent-session/view/structured-agent-session-tab'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import { useAppStore } from '@/store/index'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { NativeChatViewTabContext } from '@/components/native-chat/pane/ownership/native-chat-view-memory'
import { NativeChatPaneLifetime } from '@/components/native-chat/pane/ownership/native-chat-pane-lifetime'
import { NativeChatHostOutageOwner } from '@/components/native-chat/host-access/native-chat-host-outage-owner'
import { NativeChatComposerEditorOwner } from '@/components/native-chat/composer/editor/native-chat-composer-editor-owner'
import { NativeChatCrossModelReviewContext } from '@/components/native-chat/messages/actions/native-chat-cross-review-context'
import {
  EMPTY_DISPATCHED_EFFORT_MAP,
  NativeChatDispatchedEffortContext,
  type NativeChatDispatchedEffortMap
} from '@/components/native-chat/messages/actions/native-chat-dispatched-effort-context'
import type {
  NativeChatCrossModelReviewPayload,
  NativeChatEmbeddedBridge
} from '@/components/native-chat/native-chat-view-types'

const loadNativeChatView = () => import('@/components/native-chat/NativeChatView')
const NativeChatView = lazy(loadNativeChatView)

export function preloadNativeChatView(): void {
  void loadNativeChatView().catch(() => {})
}

export type StructuredSessionTabMatch = Tab & {
  agentSessionAgent: AgentType
}

export function findStructuredTabById(
  unifiedTabsByWorktree: Readonly<Record<string, readonly Tab[] | undefined>>,
  tabId: string | null | undefined
): StructuredSessionTabMatch | null {
  if (!tabId) {
    return null
  }
  for (const tabs of Object.values(unifiedTabsByWorktree)) {
    if (!tabs) {
      continue
    }
    for (const tab of tabs) {
      if (tab.id === tabId && isStructuredTab(tab) && Boolean(tab.agentSessionAgent)) {
        return tab as StructuredSessionTabMatch
      }
    }
  }
  return null
}

export function CocoEmbeddedNativeChat(props: {
  nativeTabId: string
  onBridgeChange: (bridge: NativeChatEmbeddedBridge | null) => void
  onCrossModelReviewMessage?: (payload: NativeChatCrossModelReviewPayload) => void
  onAssistantTurnCompleted?: (payload: NativeChatCrossModelReviewPayload) => void
  onTurnEnded?: () => void
}): React.JSX.Element | null {
  const {
    nativeTabId,
    onBridgeChange,
    onCrossModelReviewMessage,
    onAssistantTurnCompleted,
    onTurnEnded
  } = props
  const tab = useAppStore((state) =>
    findStructuredTabById(state.unifiedTabsByWorktree, nativeTabId)
  )
  const owner = useAppStore((state) => (tab ? structuredAgentSessionOwnerForTab(state, tab) : null))
  const target = useMemo(() => (owner ? structuredAgentSessionTargetForHost(owner) : null), [owner])

  const conversationKey = owner && tab ? `${owner}:${tab.entityId}` : ''
  const viewTab = useMemo(
    () =>
      tab && conversationKey
        ? { tabId: tab.id, worktreeId: tab.worktreeId, conversation: conversationKey }
        : null,
    [tab, conversationKey]
  )

  const latestBridgeRef = useRef<NativeChatEmbeddedBridge | null>(null)
  const [codexDispatchedEffortByMessageId, setCodexDispatchedEffortByMessageId] =
    useState<NativeChatDispatchedEffortMap>(EMPTY_DISPATCHED_EFFORT_MAP)
  const handleBridgeChange = useCallback(
    (bridge: NativeChatEmbeddedBridge | null) => {
      latestBridgeRef.current = bridge
      const nextMap =
        tab?.agentSessionAgent === 'codex' && bridge?.dispatchedEffortByMessageId
          ? bridge.dispatchedEffortByMessageId
          : EMPTY_DISPATCHED_EFFORT_MAP
      setCodexDispatchedEffortByMessageId((prev) => (prev === nextMap ? prev : nextMap))
      onBridgeChange(bridge)
    },
    [onBridgeChange, tab?.agentSessionAgent]
  )
  const handleCrossModelReviewRow = useCallback(
    (payload: { messageId: string; assistantMarkdown: string; authorModel?: string }) => {
      if (!onCrossModelReviewMessage) {
        return
      }
      onCrossModelReviewMessage({
        messageId: payload.messageId,
        assistantMarkdown: payload.assistantMarkdown,
        userPrompt: latestBridgeRef.current?.getPrecedingUserPrompt?.(payload.messageId) ?? null,
        authorModel: payload.authorModel
      })
    },
    [onCrossModelReviewMessage]
  )

  const embeddedHost = useMemo(
    () => ({
      hidePaneHeader: true,
      hideComposer: true,
      onBridgeChange: handleBridgeChange,
      onCrossModelReviewMessage,
      onAssistantTurnCompleted,
      onTurnEnded
    }),
    [handleBridgeChange, onCrossModelReviewMessage, onAssistantTurnCompleted, onTurnEnded]
  )

  if (!tab || !target || !viewTab) {
    return null
  }

  return (
    <div className="coco-v2-inline-native-chat" data-coco-inline-native-chat="true">
      <RecoverableRenderErrorBoundary
        boundaryId="coco-v2.inline-native-chat"
        surface="terminal-workbench"
        resetKey={tab.id}
        title="对话视图加载异常"
        description="可重试恢复当前原生会话消息流。"
      >
        <NativeChatViewTabContext value={viewTab}>
          <NativeChatPaneLifetime isVisible={true} conversationKey={conversationKey}>
            <NativeChatHostOutageOwner target={target}>
              <NativeChatComposerEditorOwner>
                <NativeChatCrossModelReviewContext.Provider
                  value={onCrossModelReviewMessage ? handleCrossModelReviewRow : null}
                >
                  <NativeChatDispatchedEffortContext.Provider
                    value={
                      tab.agentSessionAgent === 'codex'
                        ? codexDispatchedEffortByMessageId
                        : EMPTY_DISPATCHED_EFFORT_MAP
                    }
                  >
                    <Suspense
                      fallback={
                        <div
                          className="coco-v2-inline-native-loading flex flex-1 items-center justify-center text-sm text-muted-foreground"
                          role="status"
                          aria-live="polite"
                        >
                          正在连接对话…
                        </div>
                      }
                    >
                      <NativeChatView
                        mode="structured"
                        tabId={tab.id}
                        sessionId={tab.entityId}
                        agent={tab.agentSessionAgent}
                        isVisible={true}
                        isFocusedGroup={true}
                        target={target}
                        embeddedHost={embeddedHost}
                      />
                    </Suspense>
                  </NativeChatDispatchedEffortContext.Provider>
                </NativeChatCrossModelReviewContext.Provider>
              </NativeChatComposerEditorOwner>
            </NativeChatHostOutageOwner>
          </NativeChatPaneLifetime>
        </NativeChatViewTabContext>
      </RecoverableRenderErrorBoundary>
    </div>
  )
}
