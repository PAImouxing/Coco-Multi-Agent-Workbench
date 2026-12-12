import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { Automation } from '../../../../shared/automations/automation-definition'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import { listRecentAutomationRunsForTarget } from '@/components/automations/hosts/automation-host-client'
import { defaultCocoAutomationRpcDeps } from './coco-automations-helper'
export function useCocoAutomationList() {
  const hostTarget = useMemo(() => ({ kind: 'local' as const }), [])
  const [automations, setAutomations] = useState<Automation[]>([])
  const [history, setHistory] = useState<Record<string, AutomationRun[] | undefined>>({})
  const [confirm, setConfirm] = useState<{
    id: string
    action: 'run' | 'enable'
    version: number
  } | null>(null)
  const generation = React.useRef(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const loadAutomations = useCallback(async () => {
    const attempt = ++generation.current
    setLoading(true)
    setLoadError(null)
    try {
      const list = await defaultCocoAutomationRpcDeps.listAutomations(hostTarget)
      if (attempt !== generation.current) {
        return
      }
      setAutomations(list)
      const rows = await Promise.all(
        list.map(
          async (item) =>
            [
              item.id,
              await listRecentAutomationRunsForTarget(hostTarget, item.id, 20).catch(
                () => undefined
              )
            ] as const
        )
      )
      if (attempt === generation.current) {
        setHistory(Object.fromEntries(rows))
      }
    } catch (error) {
      if (attempt === generation.current) {
        setLoadError(error instanceof Error ? error.message : '读取宿主定时任务列表失败')
      }
    }
    if (attempt === generation.current) {
      setLoading(false)
    }
  }, [hostTarget])

  useEffect(() => {
    void loadAutomations()
  }, [loadAutomations])

  useEffect(() => {
    const unsubscribe = window.api.automations?.onChanged?.(() => {
      void loadAutomations()
    })
    return () => {
      unsubscribe?.()
    }
  }, [loadAutomations])

  const runRowAction = async (
    id: string,
    action: () => Promise<void>,
    fallbackError: string
  ): Promise<void> => {
    if (busyId) {
      return
    }
    setBusyId(id)
    try {
      await action()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : fallbackError)
    }
    setBusyId(null)
  }

  const handleToggleEnabled = (item: Automation): Promise<void> =>
    runRowAction(
      item.id,
      async () => {
        const updated = await defaultCocoAutomationRpcDeps.updateAutomation(
          item,
          { enabled: !item.enabled },
          hostTarget
        )
        setAutomations((prev) => prev.map((row) => (row.id === updated.id ? updated : row)))
        toast.success(updated.enabled ? `已启用「${updated.name}」` : `已暂停「${updated.name}」`)
      },
      '更新定时任务状态失败'
    )

  const handleRunNow = (item: Automation): Promise<void> =>
    runRowAction(
      item.id,
      async () => {
        await defaultCocoAutomationRpcDeps.runAutomationNow(item, hostTarget)
        toast.success(`已提交运行请求「${item.name}」`)
        await loadAutomations()
      },
      '触发定时任务运行失败'
    )

  const handleConfirmDelete = (item: Automation): Promise<void> =>
    runRowAction(
      item.id,
      async () => {
        await defaultCocoAutomationRpcDeps.deleteAutomation(item, hostTarget)
        setAutomations((prev) => prev.filter((row) => row.id !== item.id))

        toast.success(`已删除定时任务「${item.name}」`)
      },
      '删除定时任务失败'
    )

  const requestAction = (item: Automation, action: 'run' | 'enable') => {
    if (action === 'enable' && item.enabled) {
      void handleToggleEnabled(item)
      return
    }
    setConfirm({ id: item.id, action, version: item.updatedAt })
  }
  return {
    hostTarget,
    automations,
    setAutomations,
    history,
    confirm,
    setConfirm,
    loading,
    loadError,
    busyId,
    loadAutomations,
    requestAction,
    handleToggleEnabled,
    handleRunNow,
    handleConfirmDelete
  }
}
