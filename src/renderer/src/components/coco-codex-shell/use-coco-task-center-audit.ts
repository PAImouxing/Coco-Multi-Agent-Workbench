import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { buildTaskRedactedAuditMarkdown } from '../../../../shared/task-center/task-center-derivation'
import type { TaskAuditSourceRoute } from '../../../../shared/task-center/task-center-types'
import { buildTaskAuditTimelineGraph, type TimelineNode } from '../../../../shared/timeline'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import type { CocoRecentSession } from './coco-codex-shell-types'
import type { TimelineInspectorTabDef } from './CocoTimelineInspectorShell'
import type { EnrichedTaskEntry, TaskCenterRecordTab } from './use-coco-task-center'

export type TaskCenterSourceNavTarget = {
  route: TaskAuditSourceRoute
  sessionId?: string
}

export type TaskInspectorTab = 'timeline' | 'detail'

// 纯只读视图回跳：仅更新内存路由状态（零 localStorage 写盘），严禁触发发送或重跑
export function navigateFromTaskCenterReadOnly(target: TaskCenterSourceNavTarget): void {
  if (target.route === 'timeline-pipeline') {
    useCocoCodexShellStore.setState({
      activeTeamArea: 'pipeline',
      activeSection: 'team',
      activeDrawer: null
    })
    return
  }
  useCocoCodexShellStore.setState((s) => {
    const hit = target.sessionId ? s.recentSessions.find((r) => r.id === target.sessionId) : null
    return {
      activeSessionId: hit ? hit.id : s.activeSessionId,
      activeAgentId: hit ? hit.agentId : s.activeAgentId,
      activeSection: 'chat',
      activeDrawer: target.route === 'cross-review' ? 'review' : null
    }
  })
}

function resolveRowIndexFromNode(anchorId: string, node?: TimelineNode): number {
  const match = /^ct-row-(\d+)$/.exec(node?.anchorId || anchorId)
  return match ? Number.parseInt(match[1], 10) : -1
}

export function useCocoTaskCenterAudit(params: {
  activeEntry: EnrichedTaskEntry | null
  recordTab: TaskCenterRecordTab
  setRecordTab: (tab: TaskCenterRecordTab) => void
  focusedRecordId: string | null
  setFocusedRecordId: (id: string | null) => void
  recentSessions: readonly CocoRecentSession[]
  sheetRef: RefObject<HTMLElement | null>
  onNavigateSource?: (target: TaskCenterSourceNavTarget) => void
}) {
  const {
    activeEntry,
    recordTab,
    setRecordTab,
    focusedRecordId,
    setFocusedRecordId,
    recentSessions,
    sheetRef,
    onNavigateSource
  } = params

  const copyTimerRef = useRef<number | null>(null)
  const activeTaskId = activeEntry?.task.id ?? null
  // 将右栏状态与当前 taskId 绑定，切任务时零延迟推导默认态，避免 useEffect 闪烁
  const [panelState, setPanelState] = useState<{
    taskId: string | null
    tab: TaskInspectorTab
    showExport: boolean
    copied: boolean
  }>({ taskId: activeTaskId, tab: 'timeline', showExport: false, copied: false })

  const inspectorTab: TaskInspectorTab =
    panelState.taskId === activeTaskId ? panelState.tab : 'timeline'
  const showAuditExport = panelState.taskId === activeTaskId ? panelState.showExport : false
  const auditCopied = panelState.taskId === activeTaskId ? panelState.copied : false

  const setInspectorTab = useCallback(
    (nextTab: TaskInspectorTab) => {
      setPanelState((prev) => ({
        taskId: activeTaskId,
        tab: nextTab,
        showExport: prev.taskId === activeTaskId ? prev.showExport : false,
        copied: prev.taskId === activeTaskId ? prev.copied : false
      }))
    },
    [activeTaskId]
  )

  const setShowAuditExport = useCallback(
    (nextShow: boolean) => {
      setPanelState((prev) => ({
        taskId: activeTaskId,
        tab: prev.taskId === activeTaskId ? prev.tab : 'timeline',
        showExport: nextShow,
        copied: prev.taskId === activeTaskId ? prev.copied : false
      }))
    },
    [activeTaskId]
  )

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    },
    []
  )

  const filteredTimeline = useMemo(() => {
    if (!activeEntry) {
      return []
    }
    return activeEntry.derived.items
      .map((row, fullIndex) => ({ row, fullIndex }))
      .filter(({ row }) =>
        recordTab === 'changes'
          ? row.isChangeEvidence
          : recordTab === 'proof'
            ? row.isProofEvidence
            : true
      )
  }, [activeEntry, recordTab])

  const focusedIndex = useMemo(
    () =>
      activeEntry && focusedRecordId
        ? activeEntry.derived.items.findIndex((item) => item.id === focusedRecordId)
        : -1,
    [activeEntry, focusedRecordId]
  )
  const focusedRecord =
    activeEntry && focusedIndex >= 0 ? activeEntry.derived.items[focusedIndex] : null

  const auditGraph = useMemo(
    () => buildTaskAuditTimelineGraph(activeEntry?.task, activeEntry?.derived),
    [activeEntry]
  )
  const redactedAuditMarkdown = useMemo(
    () =>
      activeEntry ? buildTaskRedactedAuditMarkdown(activeEntry.task, activeEntry.derived) : '',
    [activeEntry]
  )
  const selectedTimelineNodeId =
    activeEntry && focusedIndex >= 0 ? `ta-${activeEntry.task.id}-${focusedIndex}` : null

  const inspectorTabs = useMemo<readonly TimelineInspectorTabDef<TaskInspectorTab>[]>(
    () => [
      { key: 'timeline', label: '因果轨' },
      { key: 'detail', label: '来源详情', count: focusedRecord ? 1 : undefined }
    ],
    [focusedRecord]
  )

  const recentSessionIdSet = useMemo(
    () => new Set(recentSessions.map((session) => session.id)),
    [recentSessions]
  )

  const sourceNavigationState = useMemo(() => {
    if (!focusedRecord?.sourceRoute) {
      return { canNavigate: false, unavailableReason: undefined }
    }
    if (!onNavigateSource) {
      return {
        canNavigate: false,
        unavailableReason: '当前宿主视图不支持跨页回跳，仅保留只读证据与脱敏清单。'
      }
    }
    if (focusedRecord.sourceRoute === 'chat' || focusedRecord.sourceRoute === 'cross-review') {
      const sid = focusedRecord.sourceSessionId?.trim()
      if (!sid || !recentSessionIdSet.has(sid)) {
        return {
          canNavigate: false,
          unavailableReason:
            focusedRecord.sourceRoute === 'cross-review'
              ? '原评审对应会话已不在当前历史列表中，仅保留只读证据与脱敏清单。'
              : '原会话已不在当前历史列表中，仅保留只读证据与脱敏清单。'
        }
      }
    }
    return { canNavigate: true, unavailableReason: undefined }
  }, [focusedRecord, onNavigateSource, recentSessionIdSet])

  const scrollRowIntoView = useCallback(
    (anchorId: string) => {
      const run = () => {
        sheetRef.current
          ?.querySelector<HTMLElement>(`[data-tl-anchor="${CSS.escape(anchorId)}"]`)
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(run)
      } else {
        run()
      }
    },
    [sheetRef]
  )

  const handleSelectInspectorTab = useCallback(
    (nextTab: TaskInspectorTab) => {
      setInspectorTab(nextTab)
      if (nextTab === 'detail' && !focusedRecordId && activeEntry?.derived.items.length) {
        setFocusedRecordId(activeEntry.derived.items[0].id)
      }
    },
    [activeEntry, focusedRecordId, setFocusedRecordId, setInspectorTab]
  )

  const handleJumpToAuditRow = useCallback(
    (anchorId: string, _messageId?: string, node?: TimelineNode) => {
      if (!activeEntry) {
        return
      }
      const idx = resolveRowIndexFromNode(anchorId, node)
      const targetRow = idx >= 0 ? activeEntry.derived.items[idx] : undefined
      if (!targetRow) {
        return
      }
      setFocusedRecordId(targetRow.id)
      if (recordTab !== 'all' && !filteredTimeline.some((entry) => entry.row.id === targetRow.id)) {
        setRecordTab('all')
      }
      scrollRowIntoView(`ct-row-${idx}`)
    },
    [activeEntry, filteredTimeline, recordTab, scrollRowIntoView, setFocusedRecordId, setRecordTab]
  )

  const handleOpenDetailFromNode = useCallback(
    (node: TimelineNode) => {
      if (!activeEntry) {
        return
      }
      const idx = resolveRowIndexFromNode(node.anchorId, node)
      const targetRow = idx >= 0 ? activeEntry.derived.items[idx] : undefined
      if (targetRow) {
        setFocusedRecordId(targetRow.id)
      }
      setInspectorTab('detail')
    },
    [activeEntry, setFocusedRecordId, setInspectorTab]
  )

  const handleSelectEvidenceRow = useCallback(
    (recordId: string) => {
      setFocusedRecordId(recordId)
      setInspectorTab('detail')
    },
    [setFocusedRecordId, setInspectorTab]
  )

  const handleCloseDetail = useCallback(() => {
    setFocusedRecordId(null)
    setInspectorTab('timeline')
  }, [setFocusedRecordId, setInspectorTab])

  const handleCopyRedactedAudit = useCallback(() => {
    if (!redactedAuditMarkdown) {
      return
    }
    const targetTaskId = activeTaskId
    setShowAuditExport(true)
    const writePromise = navigator.clipboard?.writeText?.(redactedAuditMarkdown)
    if (!writePromise) {
      return
    }
    void writePromise
      .then(() => {
        setPanelState((prev) => (prev.taskId === targetTaskId ? { ...prev, copied: true } : prev))
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current)
        }
        copyTimerRef.current = window.setTimeout(() => {
          setPanelState((prev) =>
            prev.taskId === targetTaskId ? { ...prev, copied: false } : prev
          )
          copyTimerRef.current = null
        }, 2000)
      })
      .catch(() => {
        // 剪贴板写入失败时保留内联脱敏清单供手动复制，不误报「已复制」
      })
  }, [activeTaskId, redactedAuditMarkdown, setShowAuditExport])

  const handleNavigateSource = useCallback(() => {
    if (!focusedRecord?.sourceRoute || !sourceNavigationState.canNavigate || !onNavigateSource) {
      return
    }
    onNavigateSource({
      route: focusedRecord.sourceRoute,
      sessionId: focusedRecord.sourceSessionId
    })
  }, [focusedRecord, onNavigateSource, sourceNavigationState.canNavigate])

  return {
    inspectorTab,
    inspectorTabs,
    showAuditExport,
    setShowAuditExport,
    auditCopied,
    filteredTimeline,
    focusedRecord,
    auditGraph,
    redactedAuditMarkdown,
    selectedTimelineNodeId,
    sourceNavigationState,
    handleSelectInspectorTab,
    handleJumpToAuditRow,
    handleOpenDetailFromNode,
    handleSelectEvidenceRow,
    handleCloseDetail,
    handleCopyRedactedAudit,
    handleNavigateSource
  }
}
