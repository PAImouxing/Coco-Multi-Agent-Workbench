import { useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import { useAppStore } from '@/store/index'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-store'
import {
  collectLinkedVaultKeysForRemoval,
  deleteVaultHistoryIfSupported,
  type SidebarDeleteTargetState
} from './coco-vault-session-actions'
import {
  executeBatchSessionDelete,
  formatBatchDeleteError,
  type SidebarSelectionScope,
  type SidebarSelectionState
} from './coco-sidebar-selection'

export function useCocoSidebarDelete(params: {
  vaultSessions: readonly AiVaultSession[]
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry
  hideVaultSessions: (keys: readonly string[]) => void
  deleteSession: (sessionId: string) => void
  removeVaultSessionById: (vaultId: string) => void
  handleArchiveSessions: (sessions: readonly CocoRecentSession[]) => void
  clearSelection: () => void
  setSelection: React.Dispatch<React.SetStateAction<SidebarSelectionState>>
}) {
  const {
    vaultSessions,
    agentMap,
    fallbackAgent,
    hideVaultSessions,
    deleteSession,
    removeVaultSessionById,
    handleArchiveSessions,
    clearSelection,
    setSelection
  } = params

  const [deleteTarget, setDeleteTarget] = useState<SidebarDeleteTargetState | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)

  const showFeedback = useCallback((message: string): void => {
    setFeedbackNotice(message)
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null
      setFeedbackNotice(null)
    }, 2800)
  }, [])

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [])

  const requestDeleteSessions = (
    sessions: readonly CocoRecentSession[],
    scope: SidebarSelectionScope
  ): void => {
    setDeleteError(null)
    setDeleteTarget({
      scope,
      targets: sessions.map((session) => ({
        session,
        agentName: (agentMap.get(session.agentId) ?? fallbackAgent).name
      }))
    })
  }

  const removeSessionLocallyFromCoco = (session: CocoRecentSession): void => {
    const appState = useAppStore.getState()
    if (session.nativeTabId) {
      appState.closeUnifiedTab(session.nativeTabId, { preserveWorktreeSelection: true })
    }
    if (session.ptyTabId) {
      appState.closeTab(session.ptyTabId)
    }
    const vaultKeys = collectLinkedVaultKeysForRemoval(session, vaultSessions)
    if (vaultKeys.length > 0) {
      hideVaultSessions(vaultKeys)
    }
    if (session.vaultSessionId) {
      removeVaultSessionById(session.vaultSessionId)
    }
    if (session.vaultStructuredSessionId) {
      removeVaultSessionById(session.vaultStructuredSessionId)
    }
    deleteSession(session.id)
  }

  const handleConfirmDelete = async (options?: { deleteDisk?: boolean }): Promise<void> => {
    if (!deleteTarget || deleteTarget.targets.length === 0 || deleting) {
      return
    }
    const targets = deleteTarget.targets.map((item) => item.session)
    const deleteDisk = options?.deleteDisk === true
    const allExternal = targets.every((item) => item.id.startsWith('vault:'))
    setDeleting(true)
    setDeleteError(null)
    const summary = await executeBatchSessionDelete(targets, async (session) => {
      const vaultRes = await deleteVaultHistoryIfSupported(session, { deleteDisk })
      if (!vaultRes.ok) {
        return { ok: false, error: vaultRes.error ?? '删除本机历史失败' }
      }
      removeSessionLocallyFromCoco(session)
      return { ok: true }
    })
    setDeleting(false)
    if (summary.failed.length === 0) {
      clearSelection()
      setDeleteTarget(null)
      const n = summary.succeededIds.length
      showFeedback(
        allExternal && !deleteDisk
          ? n === 1
            ? '已从 Coco 移除该外部历史（原始磁盘文件保留）'
            : `已从 Coco 移除 ${n} 条外部历史（原始磁盘文件保留）`
          : n === 1
            ? '已删除对话'
            : `已删除 ${n} 条对话`
      )
      return
    }
    const failedIds = new Set(summary.failed.map((f) => f.id))
    const remainingTargets = deleteTarget.targets.filter((item) => failedIds.has(item.session.id))
    setDeleteTarget({ ...deleteTarget, targets: remainingTargets })
    setDeleteError(formatBatchDeleteError(summary))
    setSelection((prev) => ({
      ...prev,
      selectedIds: prev.selectedIds.filter((id) => failedIds.has(id))
    }))
  }

  const closeDeleteDialog = (): void => {
    setDeleteTarget(null)
    setDeleteError(null)
  }

  const switchDeleteToArchive = (): void => {
    if (deleteTarget) {
      handleArchiveSessions(deleteTarget.targets.map((item) => item.session))
    }
    closeDeleteDialog()
  }

  const handleForceRemoveFromCoco = (): void => {
    if (!deleteTarget || deleteTarget.targets.length === 0 || deleting) {
      return
    }
    const count = deleteTarget.targets.length
    deleteTarget.targets.forEach((item) => removeSessionLocallyFromCoco(item.session))
    clearSelection()
    closeDeleteDialog()
    showFeedback(
      count === 1
        ? '已从 Coco 移除该外部历史（原始磁盘文件保留）'
        : `已从 Coco 移除 ${count} 条外部历史（原始磁盘文件保留）`
    )
  }

  return {
    deleteTarget,
    deleting,
    deleteError,
    feedbackNotice,
    showFeedback,
    requestDeleteSessions,
    handleConfirmDelete,
    handleForceRemoveFromCoco,
    closeDeleteDialog,
    switchDeleteToArchive
  }
}
