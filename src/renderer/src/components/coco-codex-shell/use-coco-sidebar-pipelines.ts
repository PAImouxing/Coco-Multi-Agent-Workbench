import { useEffect, useState } from 'react'
import { listAutomationsForTarget } from '@/components/automations/hosts/automation-host-client'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

export function useCocoSidebarPipelines(activeSection: string) {
  const activeTeamArea = useCocoCodexShellStore((s) => s.activeTeamArea)
  const setActiveTeamArea = useCocoCodexShellStore((s) => s.setActiveTeamArea)
  const botPipelines = useCocoCodexShellStore((s) => s.botPipelines)
  const setBotPipelines = useCocoCodexShellStore((s) => s.setBotPipelines)
  const activePipelineId = useCocoCodexShellStore((s) => s.activePipelineId)
  const setActivePipelineId = useCocoCodexShellStore((s) => s.setActivePipelineId)
  const setNewBotTeamModalOpen = useCocoCodexShellStore((s) => s.setNewBotTeamModalOpen)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setSelectedTeamMemberId = useCocoCodexShellStore((s) => s.setSelectedTeamMemberId)
  const [automationSummary, setAutomationSummary] = useState<{ enabled: number; total: number }>({
    enabled: 0,
    total: 0
  })

  useEffect(() => {
    if (activeSection !== 'team' && activeSection !== 'automations') {
      return
    }
    let cancelled = false
    void listAutomationsForTarget({ kind: 'local' })
      .then((items) => {
        if (!cancelled) {
          setAutomationSummary({
            enabled: items.filter((item) => item.enabled).length,
            total: items.length
          })
        }
      })
      .catch(() => {})
    void window.api?.pipelines
      ?.list()
      .then((items) => {
        if (!cancelled && Array.isArray(items)) {
          setBotPipelines(items)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [activeSection, setBotPipelines])

  return {
    activeTeamArea,
    setActiveTeamArea,
    botPipelines,
    activePipelineId,
    automationSummary,
    selectPipeline: (pipelineId: string) => {
      setActiveSection('team')
      setActiveTeamArea('pipeline')
      setActivePipelineId(pipelineId)
      setSelectedTeamMemberId(null)
    },
    openNewPipelineModal: () => {
      setActiveSection('team')
      setActiveTeamArea('pipeline')
      setSelectedTeamMemberId(null)
      setNewBotTeamModalOpen(true)
    },
    deletePipeline: async (pipelineId: string): Promise<boolean> => {
      const api = window.api?.pipelines
      if (!api) {
        return false
      }
      const next = await api.delete(pipelineId)
      setBotPipelines(next)
      if (activePipelineId === pipelineId) {
        setActivePipelineId(next[0]?.id ?? null)
      }
      return true
    }
  }
}
