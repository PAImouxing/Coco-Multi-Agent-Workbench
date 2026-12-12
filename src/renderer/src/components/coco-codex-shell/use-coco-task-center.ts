import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  deriveTaskView,
  groupTasksByProject
} from '../../../../shared/task-center/task-center-derivation'
import type {
  TaskCenterListItem,
  TaskDerivedView,
  TaskLinkCandidate
} from '../../../../shared/task-center/task-center-types'

export type TaskCenterFilterMode = 'all' | 'open'
export type TaskCenterRecordTab = 'all' | 'changes' | 'proof'

export type EnrichedTaskEntry = TaskCenterListItem & {
  derived: TaskDerivedView
}

async function fetchTaskCenterSnapshot(checkLiveVersions: boolean): Promise<TaskCenterListItem[]> {
  const api = window.api?.pipelines
  if (!api?.listTaskCenter) {
    return []
  }
  const response = await api.listTaskCenter({ checkLiveVersions })
  return response.items
}

export function useCocoTaskCenter() {
  const [rawItems, setRawItems] = useState<TaskCenterListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [filterMode, setFilterMode] = useState<TaskCenterFilterMode>('all')
  const [recordTab, setRecordTab] = useState<TaskCenterRecordTab>('all')
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [focusedRecordId, setFocusedRecordId] = useState<string | null>(null)
  const [previewCandidateId, setPreviewCandidateId] = useState<string | null>(null)

  const loadReadOnly = useCallback(async (isManualRefresh: boolean) => {
    if (isManualRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }
    setErrorMessage(null)
    try {
      const items = await fetchTaskCenterSnapshot(true)
      setRawItems(items)
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '读取任务中心索引失败')
    }
    if (isManualRefresh) {
      setRefreshing(false)
    } else {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadReadOnly(false)
  }, [loadReadOnly])

  const entries = useMemo<EnrichedTaskEntry[]>(
    () =>
      rawItems.map((item) => ({
        ...item,
        derived: deriveTaskView(item.task, item.liveVersion)
      })),
    [rawItems]
  )

  const visibleEntries = useMemo(
    () =>
      filterMode === 'open'
        ? entries.filter((entry) => entry.derived.statusTone !== 'ok')
        : entries,
    [entries, filterMode]
  )

  const groupedProjects = useMemo(() => groupTasksByProject(visibleEntries), [visibleEntries])

  const activeEntry = useMemo(() => {
    if (selectedTaskId) {
      const matched = visibleEntries.find((e) => e.task.id === selectedTaskId)
      if (matched) {
        return matched
      }
      const inAll = entries.find((e) => e.task.id === selectedTaskId)
      if (inAll) {
        return inAll
      }
    }
    return visibleEntries[0] ?? entries[0] ?? null
  }, [selectedTaskId, visibleEntries, entries])

  const selectTask = useCallback((taskId: string) => {
    setSelectedTaskId(taskId)
    setFocusedRecordId(null)
    setPreviewCandidateId(null)
  }, [])

  const confirmManualLink = useCallback(
    async (candidate: TaskLinkCandidate, taskId?: string) => {
      const api = window.api?.pipelines
      if (!api?.linkTaskSession) {
        return
      }
      setErrorMessage(null)
      try {
        const updated = await api.linkTaskSession({ taskId, candidate })
        setPreviewCandidateId(null)
        setSelectedTaskId(updated.id)
        await loadReadOnly(true)
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '关联历史记录失败')
      }
    },
    [loadReadOnly]
  )

  const unlinkManualLink = useCallback(
    async (taskId: string, evidenceId?: string) => {
      const api = window.api?.pipelines
      if (!api?.unlinkTaskSession) {
        return
      }
      setErrorMessage(null)
      try {
        await api.unlinkTaskSession({ taskId, evidenceId })
        setFocusedRecordId(null)
        await loadReadOnly(true)
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : '解除关联失败')
      }
    },
    [loadReadOnly]
  )

  return {
    entries,
    visibleEntries,
    groupedProjects,
    activeEntry,
    loading,
    refreshing,
    errorMessage,
    filterMode,
    setFilterMode,
    recordTab,
    setRecordTab,
    selectTask,
    focusedRecordId,
    setFocusedRecordId,
    previewCandidateId,
    setPreviewCandidateId,
    refreshReadOnly: () => void loadReadOnly(true),
    confirmManualLink,
    unlinkManualLink
  }
}
