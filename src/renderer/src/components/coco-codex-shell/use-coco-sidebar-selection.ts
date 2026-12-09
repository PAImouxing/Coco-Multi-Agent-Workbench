import { useEffect, useMemo, useState } from 'react'
import type React from 'react'
import { useAppStore } from '@/store/index'
import type { CocoRecentSession } from './coco-codex-shell-store'
import { mapVaultAgentToCocoAgentId } from './coco-codex-quota-helper'
import {
  deleteVaultHistoryIfSupported,
  formatVaultSessionDisplayTitle,
  getRecentSessionVaultKeys,
  getVaultSessionKey,
  toRawVaultRecentSession,
  type SidebarContextMenuState,
  type SidebarDeleteTargetState
} from './coco-vault-session-actions'
import {
  applySidebarRowClickSelection,
  EMPTY_SIDEBAR_SELECTION,
  executeBatchSessionDelete,
  formatBatchDeleteError,
  pruneSidebarSelection,
  resolveSidebarContextTargets,
  type SidebarSelectionScope,
  type SidebarSelectionState,
  type UseCocoSidebarSelectionParams
} from './coco-sidebar-selection'

export function useCocoSidebarSelection({
  visibleSessions,
  archivedSessions,
  topVaultSessions,
  recentSessions,
  vaultSessions,
  activeSessionId,
  agentMap,
  fallbackAgent,
  repoMenuOpen,
  menuRef,
  onCloseRepoMenu,
  archiveVaultSession,
  hideVaultSessions,
  archiveSession,
  restoreSession,
  deleteSession,
  removeVaultSessionById
}: UseCocoSidebarSelectionParams) {
  const [contextMenu, setContextMenu] = useState<SidebarContextMenuState | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SidebarDeleteTargetState | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [selection, setSelection] = useState<SidebarSelectionState>(EMPTY_SIDEBAR_SELECTION)

  const orderedRecentSessions = useMemo<CocoRecentSession[]>(() => {
    const rawVaultAsRecent = topVaultSessions.map((vs) => {
      const mappedAgentId = mapVaultAgentToCocoAgentId(vs.agent)
      const boundAgent = agentMap.get(mappedAgentId) ?? fallbackAgent
      const label = formatVaultSessionDisplayTitle(vs, boundAgent.name)
      return toRawVaultRecentSession(vs, mappedAgentId, label)
    })
    return [...visibleSessions, ...rawVaultAsRecent]
  }, [visibleSessions, topVaultSessions, agentMap, fallbackAgent])

  const orderedRecentIds = useMemo(
    () => orderedRecentSessions.map((item) => item.id),
    [orderedRecentSessions]
  )
  const orderedArchivedIds = useMemo(
    () => archivedSessions.map((item) => item.id),
    [archivedSessions]
  )
  const prunedSelection = useMemo(
    () =>
      pruneSidebarSelection(selection, {
        recent: new Set(orderedRecentIds),
        archived: new Set(orderedArchivedIds)
      }),
    [selection, orderedRecentIds, orderedArchivedIds]
  )
  const recentSelectedSet = useMemo(
    () => new Set(prunedSelection.scope === 'recent' ? prunedSelection.selectedIds : []),
    [prunedSelection]
  )
  const archivedSelectedSet = useMemo(
    () => new Set(prunedSelection.scope === 'archived' ? prunedSelection.selectedIds : []),
    [prunedSelection]
  )

  useEffect(() => {
    if (!repoMenuOpen && !contextMenu && prunedSelection.selectedIds.length === 0) {
      return
    }
    const onMouseDown = (event: MouseEvent): void => {
      const target = event.target instanceof Element ? event.target : null
      if (menuRef.current && target && !menuRef.current.contains(target)) {
        onCloseRepoMenu()
        setContextMenu(null)
      }
      if (
        prunedSelection.selectedIds.length > 0 &&
        target &&
        !target.closest('.coco-v2-selectable-row') &&
        !target.closest('.coco-v2-popover') &&
        !target.closest('.coco-v2-modal-card') &&
        !target.closest('.coco-v2-sel-pill')
      ) {
        setSelection(EMPTY_SIDEBAR_SELECTION)
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onCloseRepoMenu()
        setContextMenu(null)
        if (prunedSelection.selectedIds.length > 0) {
          setSelection(EMPTY_SIDEBAR_SELECTION)
        }
      }
    }
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [repoMenuOpen, contextMenu, prunedSelection.selectedIds.length, menuRef, onCloseRepoMenu])

  const clearSelection = (): void => setSelection(EMPTY_SIDEBAR_SELECTION)

  const handleArchiveSingle = (session: CocoRecentSession): void => {
    if (!recentSessions.some((item) => item.id === session.id)) {
      const raw = vaultSessions.find((vs) => getVaultSessionKey(vs) === session.id)
      if (raw) {
        archiveVaultSession(raw, session.agentId, session.title)
        return
      }
    }
    archiveSession(session.id)
  }

  const handleArchiveSessions = (sessions: readonly CocoRecentSession[]): void => {
    sessions.forEach(handleArchiveSingle)
    clearSelection()
  }

  const handleRestoreSessions = (sessions: readonly CocoRecentSession[]): void => {
    sessions.forEach((session) => restoreSession(session.id))
    clearSelection()
  }

  const handleRecentRowClick = (
    event: React.MouseEvent,
    sessionId: string,
    openDefault: () => void
  ): void => {
    const res = applySidebarRowClickSelection(prunedSelection, {
      clickedId: sessionId,
      scope: 'recent',
      orderedIds: orderedRecentIds,
      activeSessionId,
      shiftKey: event.shiftKey,
      toggleKey: event.ctrlKey || event.metaKey
    })
    setSelection(res.nextState)
    if (res.handled) {
      event.preventDefault()
      return
    }
    openDefault()
  }

  const handleArchivedRowClick = (event: React.MouseEvent, sessionId: string): void => {
    const res = applySidebarRowClickSelection(prunedSelection, {
      clickedId: sessionId,
      scope: 'archived',
      orderedIds: orderedArchivedIds,
      activeSessionId: null,
      shiftKey: event.shiftKey,
      toggleKey: event.ctrlKey || event.metaKey
    })
    if (res.handled) {
      event.preventDefault()
      setSelection(res.nextState)
      return
    }
    setSelection({ scope: 'archived', selectedIds: [sessionId], anchorId: sessionId })
  }

  const handleOpenRowContextMenu = (
    session: CocoRecentSession,
    x: number,
    y: number,
    scope: SidebarSelectionScope,
    isRawVault?: boolean
  ): void => {
    const ordered = scope === 'recent' ? orderedRecentSessions : archivedSessions
    const resolved = resolveSidebarContextTargets(prunedSelection, session, scope, ordered)
    if (resolved.shouldClearSelection) {
      clearSelection()
    }
    setContextMenu({
      session,
      sessions: resolved.targets,
      scope,
      isRawVault: resolved.isBatch ? false : isRawVault,
      x,
      y
    })
  }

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
    const vaultKeys = getRecentSessionVaultKeys(session)
    if (vaultKeys.length > 0) {
      hideVaultSessions(vaultKeys)
    }
    if (session.vaultSessionId) {
      removeVaultSessionById(session.vaultSessionId)
    }
    deleteSession(session.id)
  }

  const handleConfirmDelete = async (): Promise<void> => {
    if (!deleteTarget || deleteTarget.targets.length === 0 || deleting) {
      return
    }
    setDeleting(true)
    setDeleteError(null)
    const summary = await executeBatchSessionDelete(
      deleteTarget.targets.map((item) => item.session),
      async (session) => {
        const vaultRes = await deleteVaultHistoryIfSupported(session)
        if (!vaultRes.ok) {
          return { ok: false, error: vaultRes.error ?? '删除本机历史失败' }
        }
        removeSessionLocallyFromCoco(session)
        return { ok: true }
      }
    )
    setDeleting(false)
    if (summary.failed.length === 0) {
      clearSelection()
      setDeleteTarget(null)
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
    deleteTarget.targets.forEach((item) => removeSessionLocallyFromCoco(item.session))
    clearSelection()
    closeDeleteDialog()
  }

  return {
    contextMenu,
    closeContextMenu: () => setContextMenu(null),
    deleteTarget,
    deleting,
    deleteError,
    selectionScope: prunedSelection.scope,
    recentSelectedSet,
    archivedSelectedSet,
    clearSelection,
    handleArchiveSessions,
    handleRestoreSessions,
    handleRecentRowClick,
    handleArchivedRowClick,
    handleOpenRowContextMenu,
    requestDeleteSessions,
    handleConfirmDelete,
    handleForceRemoveFromCoco,
    closeDeleteDialog,
    switchDeleteToArchive
  }
}
