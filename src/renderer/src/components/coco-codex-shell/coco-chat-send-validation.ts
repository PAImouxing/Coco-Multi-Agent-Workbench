import type { MutableRefObject } from 'react'
import { toast } from 'sonner'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { useAppStore } from '@/store/index'
import { checkChatBinding } from './coco-composer-session'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { findStructuredTabById } from './CocoEmbeddedNativeChat'
import { validateSelectedModelForSend } from './coco-send-model-guard'

type ValidateSendModelParams = Parameters<typeof validateSelectedModelForSend>[0]

export function validateCocoChatSendState(params: {
  sessionId: string | null
  agentId: string
  worktreeId?: string
  isApiDirect: boolean
  currentTuiAgent: string | null
  embeddedBridge?: NativeChatEmbeddedBridge | null
  latestBridge: NativeChatEmbeddedBridge | null | undefined
}): string | null {
  const store = useCocoCodexShellStore.getState()
  const app = useAppStore.getState()
  if (
    store.activeSessionId !== params.sessionId ||
    store.activeAgentId !== params.agentId ||
    (!params.isApiDirect && app.activeWorktreeId !== params.worktreeId) ||
    store.activeSection !== 'chat'
  ) {
    return '对话已变化，未发送'
  }
  const session = store.recentSessions.find((item) => item.id === params.sessionId)
  if (params.isApiDirect) {
    return params.sessionId && (!session || session.agentId !== params.agentId)
      ? '对话已变化，未发送'
      : null
  }
  const tab = findStructuredTabById(
    params.worktreeId ? { [params.worktreeId]: app.unifiedTabsByWorktree[params.worktreeId] } : {},
    session?.nativeTabId
  )
  if (
    params.embeddedBridge &&
    (!tab ||
      tab.entityId !== params.embeddedBridge.sessionId ||
      params.latestBridge?.sessionId !== params.embeddedBridge.sessionId)
  ) {
    return '原会话已变化'
  }
  return checkChatBinding({
    session,
    sessionId: params.sessionId,
    agentId: params.agentId,
    worktreeId: params.worktreeId,
    tabAgent: tab?.agentSessionAgent,
    expectedAgent: params.currentTuiAgent,
    bridgeTab: params.embeddedBridge?.tabId,
    web: false
  })
}

export async function syncEmbeddedBridgeModelBeforeSend(params: {
  syncModelId: string
  verifyAfterSync?: boolean
  agentName: string
  dispatchMode: ValidateSendModelParams['dispatchMode']
  cachedCatalog?: ValidateSendModelParams['catalog']
  cachedUnavailable: ValidateSendModelParams['catalogUnavailable']
  latestBridgeRef: MutableRefObject<NativeChatEmbeddedBridge | null | undefined>
  validate: () => string | null
}): Promise<boolean> {
  const synced = await params.latestBridgeRef.current?.setOption('model', params.syncModelId)
  if (!synced) {
    toast.error(`未能锁定所选模型“${params.syncModelId}”，已取消发送并保留草稿`)
    return false
  }
  if (params.validate()) {
    toast.info('对话已变化，未发送')
    return false
  }
  if (params.verifyAfterSync) {
    await Promise.resolve()
    const postSync = validateSelectedModelForSend({
      agentName: params.agentName,
      dispatchMode: params.dispatchMode,
      selectedModelId: params.syncModelId,
      catalog: params.cachedCatalog,
      catalogLoading: false,
      catalogUnavailable: params.cachedUnavailable,
      liveOptionSnapshot: params.latestBridgeRef.current?.optionSnapshot,
      hasActiveBridge: true,
      phase: 'post-sync'
    })
    if (!postSync.ok || postSync.syncModelId) {
      toast.error(
        !postSync.ok
          ? postSync.reason
          : `未能确认当前会话已锁定模型“${params.syncModelId}”，已取消发送并保留草稿`
      )
      return false
    }
  }
  return true
}
