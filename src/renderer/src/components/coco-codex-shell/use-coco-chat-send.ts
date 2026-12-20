import { useRef, useLayoutEffect } from 'react'
import { toast } from 'sonner'
import {
  getCachedAgentModelCatalog,
  getCachedAgentModelUnavailable,
  isAgentModelCatalogLoading
} from '@/components/team-preset/useTeamAgentModelCatalog'
import { useAppStore } from '@/store/index'
import { checkChatBinding, useSessionDraft } from './coco-composer-session'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import {
  DEFAULT_MODEL_SENTINEL,
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { isApiSessionStreaming } from './use-coco-api-direct-chat'
import {
  formatPromptWithAttachments,
  resolveTuiAgentForCocoEntry
} from './coco-native-chat-launcher'
import { resolveCocoPromptDispatchMode } from './coco-agent-capability-routing'
import {
  readConfirmedLiveModelId,
  resolveEffectiveSessionModelId,
  validateSelectedModelForSend
} from './coco-send-model-guard'
import { findStructuredTabById } from './CocoEmbeddedNativeChat'
import {
  checkGeminiPreSendGuard,
  resolveSendApiToken,
  triggerCrossReviewBaseline
} from './use-coco-composer-gemini'
import { executeGeminiDesktopBridgeSend } from './coco-composer-gemini-dispatch'
import { reportStructuredAgentSendClicked } from '@/lib/agent-session/structured-agent-timing-client'

export {
  resolveEffectiveSessionModelId,
  validateSelectedModelForSend,
  type SendModelValidationResult
} from './coco-send-model-guard'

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
  const dispatchMode = resolveCocoPromptDispatchMode(currentAgent)
  const openModal = useAppStore((s) => s.openModal)
  const sessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const recordUserMessage = useCocoCodexShellStore((s) => s.recordUserMessage)
  const latestBridge = useRef(embeddedBridge)
  const sendSeqRef = useRef(0)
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
    const geminiGuard = checkGeminiPreSendGuard({
      agentId: currentAgent.id,
      agentKind: currentAgent.kind,
      sessionId
    })
    if (geminiGuard.blocked) {
      return
    }
    if (geminiGuard.isGeminiDesktopBridge) {
      await executeGeminiDesktopBridgeSend({ sessionId, text: clean, begin, finish })
      return
    }
    const { geminiApiToken, isGeminiApi } = geminiGuard
    const effectiveDispatchMode = isGeminiApi ? 'api-direct' : dispatchMode
    const isApiDirect = effectiveDispatchMode === 'api-direct'
    if (isApiDirect && isApiSessionStreaming(sessionId)) {
      toast.info('当前回复正在生成中，请先停止或等待完成')
      return
    }
    if (!isApiDirect && (!worktreeId || !props.workDir)) {
      openModal('add-repo')
      return
    }
    const validate = () => {
      const store = useCocoCodexShellStore.getState()
      const app = useAppStore.getState()
      if (
        store.activeSessionId !== sessionId ||
        store.activeAgentId !== currentAgent.id ||
        (!isApiDirect && app.activeWorktreeId !== worktreeId) ||
        store.activeSection !== 'chat'
      ) {
        return '对话已变化，未发送'
      }
      const session = store.recentSessions.find((item) => item.id === sessionId)
      if (isApiDirect) {
        if (sessionId && (!session || session.agentId !== currentAgent.id)) {
          return '对话已变化，未发送'
        }
        return null
      }
      const tab = findStructuredTabById(
        worktreeId ? { [worktreeId]: app.unifiedTabsByWorktree[worktreeId] } : {},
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

    const shellSnapshot = useCocoCodexShellStore.getState()
    const activeSessionSnapshot = shellSnapshot.recentSessions.find((item) => item.id === sessionId)
    const lockedModelId = resolveEffectiveSessionModelId({
      agentId: currentAgent.id,
      activeSession: activeSessionSnapshot,
      selectedModelByAgent: shellSnapshot.selectedModelByAgent,
      liveOptionSnapshot: latestBridge.current?.optionSnapshot
    })
    // Why: only backfill legacy sessions lacking `modelId` from confirmed (reported/applied) live reports, never default/dispatched/global fallback.
    const confirmedLiveModel = readConfirmedLiveModelId(latestBridge.current?.optionSnapshot)
    if (activeSessionSnapshot && !activeSessionSnapshot.modelId && confirmedLiveModel) {
      shellSnapshot.setSessionModel(activeSessionSnapshot.id, confirmedLiveModel, {
        syncAgentDefault: false
      })
    }
    const apiToken = resolveSendApiToken(isApiDirect, currentAgent, geminiApiToken)
    const tuiKey = !isApiDirect ? currentTuiAgent : null
    const cachedCatalog = tuiKey ? getCachedAgentModelCatalog(tuiKey, worktreeId) : undefined
    const catalogLoading = tuiKey ? isAgentModelCatalogLoading(tuiKey, worktreeId) : false
    const cachedUnavailable = tuiKey
      ? (getCachedAgentModelUnavailable(tuiKey, worktreeId) ?? cachedCatalog?.unavailable ?? null)
      : null
    const modelCheck = validateSelectedModelForSend({
      agentName: currentAgent.name,
      dispatchMode: effectiveDispatchMode,
      selectedModelId: lockedModelId,
      catalog: cachedCatalog,
      catalogLoading,
      catalogUnavailable: cachedUnavailable,
      liveOptionSnapshot: isApiDirect ? undefined : latestBridge.current?.optionSnapshot,
      apiToken,
      sessionEndpointFingerprint: activeSessionSnapshot?.apiEndpointFingerprint,
      sessionHasHistory: Boolean(
        activeSessionSnapshot &&
        (shellSnapshot.messagesBySession[activeSessionSnapshot.id]?.length ?? 0) > 0
      ),
      hasActiveBridge: Boolean(!isApiDirect && embeddedBridge && sessionId)
    })
    if (!modelCheck.ok) {
      toast.error(modelCheck.reason)
      return
    }

    if (!begin()) {
      return
    }
    let accepted = false
    const deliver = async () => {
      const seq = ++sendSeqRef.current
      if (!isApiDirect) {
        reportStructuredAgentSendClicked({
          agent: currentTuiAgent ?? currentAgent.id,
          sessionId: activeSessionSnapshot?.nativeTabId ?? sessionId
        })
      }
      const fullPrompt = isApiDirect ? clean : formatPromptWithAttachments(clean, attachedFiles)
      const guardMode = useCocoCodexShellStore.getState().crossReviewGuardMode
      const initialBaseline = guardMode === 'manual' ? 'skipped' : 'pending'
      let targetSessionId: string | null = null
      if (!isApiDirect && embeddedBridge && sessionId) {
        if (modelCheck.syncModelId) {
          const synced = await latestBridge.current?.setOption('model', modelCheck.syncModelId)
          if (!synced) {
            toast.error(`未能锁定所选模型“${modelCheck.syncModelId}”，已取消发送并保留草稿`)
            return
          }
          if (validate()) {
            toast.info('对话已变化，未发送')
            return
          }
          if (modelCheck.verifyAfterSync) {
            // Allow one microtask for bridge snapshot propagation after setOption resolves.
            await Promise.resolve()
            const postSync = validateSelectedModelForSend({
              agentName: currentAgent.name,
              dispatchMode,
              selectedModelId: modelCheck.syncModelId,
              catalog: cachedCatalog,
              catalogLoading: false,
              catalogUnavailable: cachedUnavailable,
              liveOptionSnapshot: latestBridge.current?.optionSnapshot,
              hasActiveBridge: true,
              phase: 'post-sync'
            })
            if (!postSync.ok || postSync.syncModelId) {
              toast.error(
                !postSync.ok
                  ? postSync.reason
                  : `未能确认当前会话已锁定模型“${modelCheck.syncModelId}”，已取消发送并保留草稿`
              )
              return
            }
          }
        }
        if (
          !latestBridge.current?.canSend ||
          latestBridge.current.isWorking ||
          !(await latestBridge.current.send(fullPrompt))
        ) {
          toast.info(embeddedBridge.sendBlockedReason || '未送达，已保留草稿')
          return
        }
        accepted = true
        targetSessionId = sessionId
        if (!validate()) {
          onUserMessageSent(sessionId, initialBaseline, fullPrompt)
        }
      } else {
        const session = recordUserMessage(
          fullPrompt,
          isApiDirect ? undefined : { worktreeId, branch: branchName }
        )
        if (!session) {
          return
        }
        if (isApiDirect && apiToken) {
          const boundModel =
            lockedModelId && lockedModelId !== DEFAULT_MODEL_SENTINEL
              ? lockedModelId
              : apiToken.defaultModel.trim() || apiToken.models[0]?.trim() || ''
          if (boundModel && session.modelId !== boundModel) {
            useCocoCodexShellStore
              .getState()
              .setSessionModel(session.id, boundModel, { syncAgentDefault: false })
          }
        }
        targetSessionId = session.id
        if (!isApiDirect) {
          onUserMessageSent(session.id, initialBaseline, fullPrompt)
        }
        onExecuteAgentPrompt(currentAgent, fullPrompt, session)
        accepted = true
      }
      // 仅开启跨模型复核护栏（smart-guard / auto-repair）且非纯文本 API 直连时在后台异步采集 Git 基线
      if (!isApiDirect && guardMode !== 'manual' && targetSessionId) {
        triggerCrossReviewBaseline({
          workDir: props.workDir,
          capturedSessionId: targetSessionId,
          agentId: currentAgent.id,
          worktreeId,
          fullPrompt,
          isCurrentSeq: () => sendSeqRef.current === seq,
          onUserMessageSent
        })
      }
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
