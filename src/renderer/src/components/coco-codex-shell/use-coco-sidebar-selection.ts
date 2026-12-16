import { useCallback, useEffect, useMemo, useState } from 'react'
import type React from 'react'
import type { CocoRecentSession } from './coco-codex-shell-store'
import { resolveCocoAgentById } from './coco-agent-catalog'
import { mapVaultAgentToCocoAgentId } from './coco-codex-quota-helper'
import {
  formatVaultSessionDisplayTitle,
  getVaultSessionKey,
  toRawVaultRecentSession,
  type SidebarContextMenuState
} from './coco-vault-session-actions'
import {
  applySidebarRowClickSelection,
  EMPTY_SIDEBAR_SELECTION,
  pruneSidebarSelection,
  resolveSidebarContextTargets,
  shouldTriggerSidebarDeleteShortcut,
  type SidebarSelectionScope,
  type SidebarSelectionState,
  type UseCocoSidebarSelectionParams
} from './coco-sidebar-selection'
import { useCocoSidebarDelete } from './use-coco-sidebar-delete'

export function useCocoSidebarSelection({
  visibleSessions,
  archivedSessions,
  topVaultSessions,
  availableVaultSessions,
  recentSessions,
  vaultSessions,
  activeSessionId,
  agentMap,
  fallbackAgent,
  repoMenuOpen,
  hasExternalModalOpen,
  menuRef,
  onCloseRepoMenu,
  archiveVaultSession,
  hideVaultSessions,
  setShowExternalVaultHistory,
  archiveSession,
  restoreSession,
  deleteSession,
  removeVaultSessionById
}: UseCocoSidebarSelectionParams) {
  const [contextMenu, setContextMenu] = useState<SidebarContextMenuState | null>(null)
  const [selection, setSelection] = useState<SidebarSelectionState>(EMPTY_SIDEBAR_SELECTION)

  const orderedRecentSessions = useMemo<CocoRecentSession[]>(() => {
    const rawVaultAsRecent = topVaultSessions.map((vs) => {
      const mappedAgentId = mapVaultAgentToCocoAgentId(vs.agent)
      const boundAgent = resolveCocoAgentById(mappedAgentId, agentMap)
      const label = formatVaultSessionDisplayTitle(vs, boundAgent.name)
      return toRawVaultRecentSession(vs, mappedAgentId, label)
    })
    return [...visibleSessions, ...rawVaultAsRecent]
  }, [visibleSessions, topVaultSessions, agentMap])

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

  const deleteFlow = useCocoSidebarDelete({
    vaultSessions,
    agentMap,
    fallbackAgent,
    hideVaultSessions,
    setShowExternalVaultHistory,
    deleteSession,
    removeVaultSessionById,
    handleArchiveSessions,
    clearSelection,
    setSelection
  })

  const { requestDeleteSessions } = deleteFlow

  const resolveSelectedTargets = useCallback(
    (scope: SidebarSelectionScope): CocoRecentSession[] => {
      if (prunedSelection.scope !== scope || prunedSelection.selectedIds.length === 0) {
        return []
      }
      const idSet = new Set(prunedSelection.selectedIds)
      const ordered = scope === 'recent' ? orderedRecentSessions : archivedSessions
      return ordered.filter((item) => idSet.has(item.id))
    },
    [prunedSelection, orderedRecentSessions, archivedSessions]
  )

  const handleDeleteSelected = (scope: SidebarSelectionScope): void => {
    const targets = resolveSelectedTargets(scope)
    if (targets.length === 0) {
      return
    }
    setContextMenu(null)
    requestDeleteSessions(targets, scope)
  }

  const handleClearAllExternalVault = (): void => {
    if (availableVaultSessions.length === 0) {
      return
    }
    const targets = availableVaultSessions.map((vs) => {
      const mappedAgentId = mapVaultAgentToCocoAgentId(vs.agent)
      const boundAgent = resolveCocoAgentById(mappedAgentId, agentMap)
      const label = formatVaultSessionDisplayTitle(vs, boundAgent.name)
      return toRawVaultRecentSession(vs, mappedAgentId, label)
    })
    setContextMenu(null)
    deleteFlow.requestDeleteSessions(targets, 'recent')
  }

  const hasAnyModalOpen = hasExternalModalOpen || Boolean(deleteFlow.deleteTarget)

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
        !target.closest('.coco-v2-sel-pill') &&
        !target.closest('.coco-v2-sel-actions')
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
        return
      }
      const activeEl = document.activeElement
      const targetEl = activeEl instanceof HTMLElement ? activeEl : null
      if (
        prunedSelection.scope &&
        shouldTriggerSidebarDeleteShortcut(
          {
            key: event.key,
            isComposing: event.isComposing,
            altKey: event.altKey,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            targetTagName: targetEl?.tagName ?? null,
            targetContentEditable: targetEl?.isContentEditable ?? false
          },
          prunedSelection.selectedIds.length,
          hasAnyModalOpen
        )
      ) {
        const targets = resolveSelectedTargets(prunedSelection.scope)
        if (targets.length > 0) {
          event.preventDefault()
          setContextMenu(null)
          requestDeleteSessions(targets, prunedSelection.scope)
        }
      }
    }
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [
    repoMenuOpen,
    contextMenu,
    prunedSelection,
    resolveSelectedTargets,
    hasAnyModalOpen,
    menuRef,
    onCloseRepoMenu,
    requestDeleteSessions
  ])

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

  return {
    contextMenu,
    closeContextMenu: () => setContextMenu(null),
    ...deleteFlow,
    selectionScope: prunedSelection.scope,
    recentSelectedSet,
    archivedSelectedSet,
    clearSelection,
    handleDeleteSelected,
    handleClearAllExternalVault,
    handleArchiveSessions,
    handleRestoreSessions,
    handleRecentRowClick,
    handleArchivedRowClick,
    handleOpenRowContextMenu
  }
}
