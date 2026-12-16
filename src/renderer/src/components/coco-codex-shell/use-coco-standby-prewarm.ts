import { useEffect, useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { collectDetectedCocoAgents } from './coco-codex-shell-types'

/**
 * Idle 400ms zero-token standby prewarm hook shared by homepage chat and multi-model team rooms.
 * Why: keeps at most one pre-initialized child alive; does not clear when leaving welcome state due to send.
 */
export function useCocoStandbyPrewarm(params: {
  enabled: boolean
  clearWhenDisabled?: boolean
  agentId: string | null
  workDir: string
  permissionMode: 'ask' | 'auto'
}): void {
  const { enabled, clearWhenDisabled = false, agentId, workDir, permissionMode } = params
  const detectedAgentIds = useAppStore((s) => s.detectedAgentIds)
  const localDetectedAgentIdsByContext = useAppStore((s) => s.localDetectedAgentIdsByContext)
  const detectedAgents = useMemo(
    () => collectDetectedCocoAgents(detectedAgentIds, localDetectedAgentIdsByContext),
    [detectedAgentIds, localDetectedAgentIdsByContext]
  )

  useEffect(() => {
    const prewarmApi = window.api.pipelines?.prewarmStandby
    const clearApi = window.api.pipelines?.clearStandby
    if (!prewarmApi) {
      return
    }
    const cleanAgent = agentId?.trim() ?? ''
    const cleanDir = workDir.trim()
    const installed = Boolean(cleanAgent && detectedAgents[cleanAgent] === true)
    if (!enabled || !cleanAgent || !cleanDir || !installed) {
      if (clearWhenDisabled) {
        void clearApi?.('ineligible')
      }
      return
    }
    const timer = window.setTimeout(() => {
      void prewarmApi({ agent: cleanAgent, workDir: cleanDir, permissionMode })
    }, 400)
    return () => {
      window.clearTimeout(timer)
    }
  }, [agentId, clearWhenDisabled, detectedAgents, enabled, permissionMode, workDir])
}
