import React, { Suspense, useCallback, useMemo, useRef } from 'react'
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
import type {
  NativeChatCrossModelReviewPayload,
  NativeChatEmbeddedBridge
} from '@/components/native-chat/native-chat-view-types'

const NativeChatView = lazy(() => import('@/components/native-chat/NativeChatView'))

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

export function findLatestStructuredTabInWorktree(
  state: ReturnType<typeof useAppStore.getState>,
  worktreeId: string
): StructuredSessionTabMatch | null {
  const tabs = state.unifiedTabsByWorktree[worktreeId] ?? []
  const activeGroupId = state.activeGroupIdByWorktree[worktreeId]
  const activeGroup = (state.groupsByWorktree[worktreeId] ?? []).find((g) => g.id === activeGroupId)
  const activeMatch = tabs.find(
    (t) => t.id === activeGroup?.activeTabId && isStructuredTab(t) && Boolean(t.agentSessionAgent)
  )
  if (activeMatch) {
    return activeMatch as StructuredSessionTabMatch
  }
  const latest = tabs.toReversed().find((t) => isStructuredTab(t) && Boolean(t.agentSessionAgent))
  return latest ? (latest as StructuredSessionTabMatch) : null
}

export function dispatchEmbeddedPrompt(args: {
  bridge: NativeChatEmbeddedBridge
  fullPrompt: string
  rawDraft: string
  onClearComposer: () => void
  onRestoreDraft: (raw: string) => void
  onBlocked: (reason: string) => void
  onAfterAccepted: () => void
}): void {
  const {
    bridge,
    fullPrompt,
    rawDraft,
    onClearComposer,
    onRestoreDraft,
    onBlocked,
    onAfterAccepted
  } = args
  const blockedMsg = bridge.sendBlockedReason || '当前会话暂不可发送，请先处理上方提示后重试'
  const result = bridge.send(fullPrompt)
  if (result instanceof Promise) {
    onClearComposer()
    void result.then((ok) => {
      if (!ok) {
        onRestoreDraft(rawDraft)
        onBlocked(blockedMsg)
      } else {
        onAfterAccepted()
      }
    })
    return
  }
  if (!result) {
    onBlocked(blockedMsg)
    return
  }
  onClearComposer()
  onAfterAccepted()
}

export function CocoEmbeddedNativeChat(props: {
  nativeTabId: string
  onBridgeChange: (bridge: NativeChatEmbeddedBridge | null) => void
  onCrossModelReviewMessage?: (payload: NativeChatCrossModelReviewPayload) => void
  onAssistantTurnCompleted?: (payload: NativeChatCrossModelReviewPayload) => void
}): React.JSX.Element | null {
  const { nativeTabId, onBridgeChange, onCrossModelReviewMessage, onAssistantTurnCompleted } = props
  const unifiedTabsByWorktree = useAppStore((s) => s.unifiedTabsByWorktree)
  const tab = useMemo(
    () => findStructuredTabById(unifiedTabsByWorktree, nativeTabId),
    [unifiedTabsByWorktree, nativeTabId]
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
  const handleBridgeChange = useCallback(
    (bridge: NativeChatEmbeddedBridge | null) => {
      latestBridgeRef.current = bridge
      onBridgeChange(bridge)
    },
    [onBridgeChange]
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
      onAssistantTurnCompleted
    }),
    [handleBridgeChange, onCrossModelReviewMessage, onAssistantTurnCompleted]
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
                  <Suspense fallback={null}>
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
                </NativeChatCrossModelReviewContext.Provider>
              </NativeChatComposerEditorOwner>
            </NativeChatHostOutageOwner>
          </NativeChatPaneLifetime>
        </NativeChatViewTabContext>
      </RecoverableRenderErrorBoundary>
    </div>
  )
}
