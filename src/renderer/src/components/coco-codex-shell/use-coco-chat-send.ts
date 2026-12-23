import { useRef, useLayoutEffect } from 'react'
import { toast } from 'sonner'
import {
  getCachedAgentModelCatalog,
  getCachedAgentModelUnavailable,
  isAgentModelCatalogLoading
} from '@/components/team-preset/useTeamAgentModelCatalog'
import { useAppStore } from '@/store/index'
import { useSessionDraft, useSessionDrafts } from './coco-composer-session'
import type { CocoChatSendProps } from './coco-composer-gemini-view'
import {
  DEFAULT_MODEL_SENTINEL,
  useCocoCodexShellStore,
  type CocoAgentEntry
} from './coco-codex-shell-store'
import type { CocoAttachedFile } from './coco-codex-shell-types'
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
import {
  syncEmbeddedBridgeModelBeforeSend,
  validateCocoChatSendState
} from './coco-chat-send-validation'
import {
  checkGeminiPreSendGuard,
  resolveSendApiToken,
  triggerCrossReviewBaseline
} from './use-coco-composer-gemini'
import { executeGeminiDesktopBridgeSend } from './coco-composer-gemini-dispatch'
import {
  clearGeminiDesktopDraftAttachments,
  resolveGeminiDesktopDraftPayload
} from './coco-gemini-text-context'
import { reportStructuredAgentSendClicked } from '@/lib/agent-session/structured-agent-timing-client'

export {
  resolveEffectiveSessionModelId,
  validateSelectedModelForSend,
  type SendModelValidationResult
} from './coco-send-model-guard'

export function createSendDraftRestorer(
  draftKey: string,
  sessionId: string,
  originalDraft: string,
  originalFiles: CocoAttachedFile[]
): () => void {
  return () => {
    let targetKey = draftKey
    if (useCocoCodexShellStore.getState().activeSessionId === sessionId) {
      try {
        const parsed: unknown = JSON.parse(draftKey)
        if (Array.isArray(parsed) && parsed.length >= 2 && parsed[1] === null) {
          targetKey = JSON.stringify([parsed[0], sessionId, ...parsed.slice(2)])
        }
      } catch {
        // Non-JSON draft keys fall back verbatim.
      }
    }
    useSessionDrafts.setState((state) => {
      const latest = state[targetKey]
      // Preserve any new text or attachments the user typed after the initial send.
      if (latest && (latest.text.length > 0 || latest.files.length > 0)) {
        return state
      }
      return { [targetKey]: { text: originalDraft, files: originalFiles, pending: false } }
    })
  }
}

export function useCocoChatSend(
  props: CocoChatSendProps,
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
    if (currentAgent.kind === 'web') {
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
      const text = resolveGeminiDesktopDraftPayload(draftKey, draft)
      if (!text) {
        return
      }
      await executeGeminiDesktopBridgeSend({
        sessionId,
        text,
        begin,
        finish: (clearDraft) => {
          finish(clearDraft)
          if (clearDraft) {
            clearGeminiDesktopDraftAttachments(draftKey)
          }
        }
      })
      return
    }
    if (!clean) {
      return
    }
    const effectiveDispatchMode = geminiGuard.isGeminiApi ? 'api-direct' : dispatchMode
    const isApiDirect = effectiveDispatchMode === 'api-direct'
    if (isApiDirect && isApiSessionStreaming(sessionId)) {
      toast.info('当前回复正在生成中，请先停止或等待完成')
      return
    }
    if (!isApiDirect && (!worktreeId || !props.workDir)) {
      openModal('add-repo')
      return
    }
    const validate = () =>
      validateCocoChatSendState({
        sessionId,
        agentId: currentAgent.id,
        worktreeId,
        isApiDirect,
        currentTuiAgent,
        embeddedBridge,
        latestBridge: latestBridge.current
      })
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
    const confirmedLiveModel = readConfirmedLiveModelId(latestBridge.current?.optionSnapshot)
    if (activeSessionSnapshot && !activeSessionSnapshot.modelId && confirmedLiveModel) {
      shellSnapshot.setSessionModel(activeSessionSnapshot.id, confirmedLiveModel, {
        syncAgentDefault: false
      })
    }
    const apiToken = resolveSendApiToken(isApiDirect, currentAgent, geminiGuard.geminiApiToken)
    const tuiKey = !isApiDirect ? currentTuiAgent : null
    const cachedCatalog = tuiKey ? getCachedAgentModelCatalog(tuiKey, worktreeId) : undefined
    const cachedUnavailable = tuiKey
      ? (getCachedAgentModelUnavailable(tuiKey, worktreeId) ?? cachedCatalog?.unavailable ?? null)
      : null
    const modelCheck = validateSelectedModelForSend({
      agentName: currentAgent.name,
      dispatchMode: effectiveDispatchMode,
      selectedModelId: lockedModelId,
      catalog: cachedCatalog,
      catalogLoading: tuiKey ? isAgentModelCatalogLoading(tuiKey, worktreeId) : false,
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
    const originalDraft = draft
    const originalFiles = attachedFiles
    let accepted = false
    try {
      const seq = ++sendSeqRef.current
      if (!isApiDirect) {
        reportStructuredAgentSendClicked({
          agent: currentTuiAgent ?? currentAgent.id,
          // Why: pass only the live structured session id; new chats leave it unset so the backend claims the pending click.
          sessionId: activeSessionSnapshot?.nativeTabId ?? undefined
        })
      }
      const fullPrompt = isApiDirect ? clean : formatPromptWithAttachments(clean, attachedFiles)
      const guardMode = useCocoCodexShellStore.getState().crossReviewGuardMode
      const initialBaseline = guardMode === 'manual' ? 'skipped' : 'pending'
      let targetSessionId: string | null = null
      if (!isApiDirect && embeddedBridge && sessionId) {
        if (modelCheck.syncModelId) {
          const syncedOk = await syncEmbeddedBridgeModelBeforeSend({
            syncModelId: modelCheck.syncModelId,
            verifyAfterSync: modelCheck.verifyAfterSync,
            agentName: currentAgent.name,
            dispatchMode,
            cachedCatalog,
            cachedUnavailable,
            latestBridgeRef: latestBridge,
            validate
          })
          if (!syncedOk) {
            return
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
        const onRestoreDraft = createSendDraftRestorer(
          draftKey,
          session.id,
          originalDraft,
          originalFiles
        )
        accepted =
          onExecuteAgentPrompt(currentAgent, fullPrompt, session, { onRestoreDraft }) !== false
        if (!accepted) {
          onRestoreDraft()
        }
      }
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
    } catch {
      toast.error('未能确认送达，请核对会话后重试')
    } finally {
      finish(accepted)
    }
  }
  return handleSend
}
