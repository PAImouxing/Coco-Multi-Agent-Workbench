import { useRef, useLayoutEffect } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { checkChatBinding, useSessionDraft } from './coco-composer-session'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import {
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import {
  formatPromptWithAttachments,
  resolveTuiAgentForCocoEntry
} from './coco-native-chat-launcher'
import { findStructuredTabById } from './CocoEmbeddedNativeChat'
export function useCocoChatSend(
  props: {
    projectName: string
    branchName: string
    worktreeId?: string
    embeddedBridge?: NativeChatEmbeddedBridge | null
    onOpenTerminal: () => void
    onOpenDiff: () => void
    onOpenPreview: () => void
    onUserMessageSent: (sessionKey: string, baselineId: string, prompt: string) => void
    workDir: string
    onExecuteAgentPrompt: (
      agent: CocoAgentEntry,
      prompt: string,
      session: CocoRecentSession | null
    ) => void
  },
  currentAgent: CocoAgentEntry,
  draftKey: string
) {
  const { worktreeId, branchName, embeddedBridge, onUserMessageSent, onExecuteAgentPrompt } = props
  const { draft, attachedFiles, begin, finish } = useSessionDraft(draftKey)
  const currentTuiAgent = resolveTuiAgentForCocoEntry(currentAgent)
  const openModal = useAppStore((s) => s.openModal)
  const sessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const recordUserMessage = useCocoCodexShellStore((s) => s.recordUserMessage)
  const latestBridge = useRef(embeddedBridge)
  useLayoutEffect(() => {
    latestBridge.current = embeddedBridge
    return () => {
      latestBridge.current = null
    }
  }, [embeddedBridge])
  const handleSend = async (): Promise<void> => {
    const clean = draft.trim()
    if (!clean || currentAgent.kind === 'web') {
      return
    }
    if (!worktreeId || !props.workDir) {
      openModal('add-repo')
      return
    }
    const validate = () => {
      const store = useCocoCodexShellStore.getState()
      const app = useAppStore.getState()
      if (
        store.activeSessionId !== sessionId ||
        store.activeAgentId !== currentAgent.id ||
        app.activeWorktreeId !== worktreeId ||
        store.activeSection !== 'chat'
      ) {
        return '对话已变化，未发送'
      }
      const session = store.recentSessions.find((item) => item.id === sessionId)
      const tab = findStructuredTabById(
        { [worktreeId]: app.unifiedTabsByWorktree[worktreeId] },
        session?.nativeTabId
      )
      if (
        embeddedBridge &&
        (!tab ||
          tab.entityId !== embeddedBridge.sessionId ||
          latestBridge.current?.sessionId !== embeddedBridge.sessionId)
      ) {
        return '原会话已变化'
      }
      return checkChatBinding({
        session,
        sessionId,
        agentId: currentAgent.id,
        worktreeId,
        tabAgent: tab?.agentSessionAgent,
        expectedAgent: currentTuiAgent,
        bridgeTab: embeddedBridge?.tabId,
        web: false
      })
    }
    const blocked = validate()
    if (blocked) {
      toast.info(blocked)
      return
    }
    if (!begin()) {
      return
    }
    let accepted = false
    const deliver = async () => {
      const fullPrompt = formatPromptWithAttachments(clean, attachedFiles)
      const baseline = (await window.api.pipelines?.beginReviewTurn(props.workDir)) ?? 'missing'
      const changed = validate()
      if (changed) {
        toast.info(changed)
        return
      }
      if (embeddedBridge && sessionId) {
        if (
          !latestBridge.current?.canSend ||
          latestBridge.current.isWorking ||
          !(await latestBridge.current.send(fullPrompt))
        ) {
          toast.info(embeddedBridge.sendBlockedReason || '未送达，已保留草稿')
          return
        }
        accepted = true
        if (!validate()) {
          onUserMessageSent(sessionId, baseline, fullPrompt)
        }
      } else {
        const session = recordUserMessage(fullPrompt, { worktreeId, branch: branchName })
        if (!session) {
          return
        }
        onUserMessageSent(session.id, baseline, fullPrompt)
        onExecuteAgentPrompt(currentAgent, fullPrompt, session)
        accepted = true
      }
      void fetchRateLimits()
    }
    try {
      await deliver()
    } catch {
      toast.error('未能确认送达，请核对会话后重试')
    }
    finish(accepted)
  }
  return handleSend
}
