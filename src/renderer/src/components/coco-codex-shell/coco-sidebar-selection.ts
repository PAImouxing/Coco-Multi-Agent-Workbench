import type React from 'react'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-types'

export type SidebarSelectionScope = 'recent' | 'archived'

export type UseCocoSidebarSelectionParams = {
  visibleSessions: readonly CocoRecentSession[]
  archivedSessions: readonly CocoRecentSession[]
  topVaultSessions: readonly AiVaultSession[]
  availableVaultSessions: readonly AiVaultSession[]
  recentSessions: readonly CocoRecentSession[]
  vaultSessions: readonly AiVaultSession[]
  activeSessionId: string | null
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry | null
  repoMenuOpen: boolean
  hasExternalModalOpen: boolean
  menuRef: React.RefObject<HTMLDivElement | null>
  onCloseRepoMenu: () => void
  archiveVaultSession: (session: AiVaultSession, mappedAgentId: string, label: string) => void
  hideVaultSessions: (keys: readonly string[]) => void
  setShowExternalVaultHistory: (show: boolean) => void
  archiveSession: (sessionId: string) => void
  restoreSession: (sessionId: string) => void
  deleteSession: (sessionId: string) => void
  removeVaultSessionById: (vaultId: string) => void
}

export type SidebarSelectionState = {
  scope: SidebarSelectionScope | null
  selectedIds: readonly string[]
  anchorId: string | null
}

export const EMPTY_SIDEBAR_SELECTION: SidebarSelectionState = {
  scope: null,
  selectedIds: [],
  anchorId: null
}

export function applySidebarRowClickSelection(
  current: SidebarSelectionState,
  params: {
    clickedId: string
    scope: SidebarSelectionScope
    orderedIds: readonly string[]
    activeSessionId: string | null
    shiftKey: boolean
    toggleKey: boolean
  }
): { handled: boolean; nextState: SidebarSelectionState } {
  const { clickedId, scope, orderedIds, activeSessionId, shiftKey, toggleKey } = params

  if (shiftKey) {
    const anchor =
      current.scope === scope && current.anchorId && orderedIds.includes(current.anchorId)
        ? current.anchorId
        : scope === 'recent' && activeSessionId && orderedIds.includes(activeSessionId)
          ? activeSessionId
          : clickedId
    const startIdx = orderedIds.indexOf(anchor)
    const endIdx = orderedIds.indexOf(clickedId)
    if (startIdx === -1 || endIdx === -1) {
      return { handled: true, nextState: current }
    }
    const [lo, hi] = startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx]
    return {
      handled: true,
      nextState: {
        scope,
        selectedIds: orderedIds.slice(lo, hi + 1),
        anchorId: anchor
      }
    }
  }

  if (toggleKey) {
    const base = current.scope === scope ? [...current.selectedIds] : []
    const exists = base.includes(clickedId)
    const nextIds = exists ? base.filter((id) => id !== clickedId) : [...base, clickedId]
    return {
      handled: true,
      nextState: {
        scope: nextIds.length > 0 ? scope : null,
        selectedIds: nextIds,
        anchorId: clickedId
      }
    }
  }

  return {
    handled: false,
    nextState: {
      scope: null,
      selectedIds: [],
      anchorId: clickedId
    }
  }
}

export function pruneSidebarSelection(
  current: SidebarSelectionState,
  validIdsByScope: Record<SidebarSelectionScope, ReadonlySet<string>>
): SidebarSelectionState {
  if (!current.scope || current.selectedIds.length === 0) {
    return current
  }
  const validSet = validIdsByScope[current.scope]
  const nextIds = current.selectedIds.filter((id) => validSet.has(id))
  if (nextIds.length === current.selectedIds.length) {
    return current
  }
  return {
    scope: nextIds.length > 0 ? current.scope : null,
    selectedIds: nextIds,
    anchorId: current.anchorId && validSet.has(current.anchorId) ? current.anchorId : null
  }
}

export function resolveSidebarContextTargets(
  current: SidebarSelectionState,
  clickedSession: CocoRecentSession,
  scope: SidebarSelectionScope,
  orderedSessions: readonly CocoRecentSession[]
): {
  targets: CocoRecentSession[]
  isBatch: boolean
  shouldClearSelection: boolean
} {
  const inBatch =
    current.scope === scope &&
    current.selectedIds.length >= 2 &&
    current.selectedIds.includes(clickedSession.id)

  if (inBatch) {
    const selectedSet = new Set(current.selectedIds)
    const orderedTargets = orderedSessions.filter((item) => selectedSet.has(item.id))
    if (orderedTargets.length >= 2) {
      return {
        targets: orderedTargets,
        isBatch: true,
        shouldClearSelection: false
      }
    }
  }

  return {
    targets: [clickedSession],
    isBatch: false,
    shouldClearSelection: current.selectedIds.length > 0
  }
}

export function clampContextMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number
): { left: number; top: number } {
  const safeLeft = Math.max(8, Math.min(x, Math.max(8, viewportWidth - menuWidth - 10)))
  const safeTop = Math.max(8, Math.min(y, Math.max(8, viewportHeight - menuHeight - 10)))
  return { left: safeLeft, top: safeTop }
}

export type BatchDeleteFailure = {
  id: string
  title: string
  error: string
}

export type BatchDeleteSummary = {
  succeededIds: string[]
  failed: BatchDeleteFailure[]
}

export async function executeBatchSessionDelete(
  targets: readonly CocoRecentSession[],
  deleteOne: (session: CocoRecentSession) => Promise<{ ok: boolean; error?: string }>
): Promise<BatchDeleteSummary> {
  const succeededIds: string[] = []
  const failed: BatchDeleteFailure[] = []
  for (const session of targets) {
    const res = await deleteOne(session)
    if (res.ok) {
      succeededIds.push(session.id)
    } else {
      failed.push({
        id: session.id,
        title: session.title,
        error: res.error ?? '删除失败'
      })
    }
  }
  return { succeededIds, failed }
}

export function shouldTriggerSidebarDeleteShortcut(
  event: {
    key: string
    isComposing?: boolean
    altKey?: boolean
    ctrlKey?: boolean
    metaKey?: boolean
    targetTagName?: string | null
    targetContentEditable?: boolean
  },
  selectedCount: number,
  hasOpenModal: boolean
): boolean {
  if (selectedCount <= 0 || hasOpenModal || event.isComposing) {
    return false
  }
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return false
  }
  if (event.key !== 'Delete' && event.key !== 'Backspace') {
    return false
  }
  if (event.targetContentEditable) {
    return false
  }
  const tag = event.targetTagName?.toUpperCase()
  return tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT'
}

export function formatBatchDeleteError(summary: BatchDeleteSummary): string {
  const failedLines = summary.failed.slice(0, 3).map((f) => `「${f.title}」：${f.error}`)
  const prefix =
    summary.succeededIds.length > 0
      ? `已删除 ${summary.succeededIds.length} 项，${summary.failed.length} 项删除失败并已保留：`
      : `${summary.failed.length} 项删除失败：`
  return `${prefix}${failedLines.join('；')}`
}
