import { useEffect, useMemo, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { collectDetectedCocoAgents } from './coco-codex-shell-types'

const IDLE_FALLBACK_DELAY_MS = 120
const IDLE_CALLBACK_TIMEOUT_MS = 220

type PrewarmBoostListener = () => void

const boostListeners = new Set<PrewarmBoostListener>()

/** Immediately promotes a scheduled idle standby prewarm (e.g. on composer focus or first keystroke). */
export function boostCocoStandbyPrewarm(): void {
  for (const listener of boostListeners) {
    listener()
  }
}

/**
 * Low-priority zero-token standby prewarm hook shared by homepage chat and multi-model team rooms.
 * Why: schedules prewarm as soon as agent + workDir settle (via idle callback / short timer) and
 * promotes it immediately on composer focus/typing while keeping at most one warmed child alive.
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
  const triggeredKeyRef = useRef<string | null>(null)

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
      triggeredKeyRef.current = null
      if (clearWhenDisabled) {
        void clearApi?.('ineligible')
      }
      return
    }
    const targetKey = `${cleanAgent}\0${cleanDir}\0${permissionMode}`
    let fired = false
    let timerId: number | null = null
    let idleId: number | null = null

    const cancelScheduled = (): void => {
      if (timerId !== null) {
        window.clearTimeout(timerId)
        timerId = null
      }
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId)
        idleId = null
      }
    }

    const triggerNow = (): void => {
      if (fired || triggeredKeyRef.current === targetKey) {
        return
      }
      fired = true
      triggeredKeyRef.current = targetKey
      cancelScheduled()
      void prewarmApi({ agent: cleanAgent, workDir: cleanDir, permissionMode })
    }

    boostListeners.add(triggerNow)
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(
        () => {
          idleId = null
          triggerNow()
        },
        { timeout: IDLE_CALLBACK_TIMEOUT_MS }
      )
    } else {
      timerId = window.setTimeout(() => {
        timerId = null
        triggerNow()
      }, IDLE_FALLBACK_DELAY_MS)
    }

    return () => {
      boostListeners.delete(triggerNow)
      cancelScheduled()
    }
  }, [agentId, clearWhenDisabled, detectedAgents, enabled, permissionMode, workDir])
}
