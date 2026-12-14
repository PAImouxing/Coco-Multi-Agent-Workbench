import { useRef, useEffect, useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { getAllCocoAgents, useCocoCodexShellStore } from './coco-codex-shell-store'
import { collectDetectedCocoAgents } from './coco-codex-shell-types'
import {
  hasPersistedActiveAgentId,
  resolveCocoAgentIdFromDefaultTuiAgent
} from './coco-codex-shell-persistence'
import { mapVaultAgentToCocoAgentId } from './coco-codex-quota-helper'
import {
  buildVaultSessionMessages,
  formatVaultSessionDisplayTitle,
  getVaultSessionKey,
  toRawVaultRecentSession
} from './coco-vault-session-actions'
export function useCocoChatSession() {
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const messagesBySession = useCocoCodexShellStore((s) => s.messagesBySession)
  const setVaultSessions = useCocoCodexShellStore((s) => s.setVaultSessions)
  const defaultTuiAgent = useAppStore((s) => s.settings?.defaultTuiAgent)
  const detectedAgentIds = useAppStore((s) => s.detectedAgentIds)
  const localDetectedAgentIdsByContext = useAppStore((s) => s.localDetectedAgentIdsByContext)
  const disabledTuiAgents = useAppStore((s) => s.settings?.disabledTuiAgents)
  const ensureNativeDetectedAgents = useAppStore((s) => s.ensureNativeDetectedAgents)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const onboardingAgentSyncedRef = useRef(hasPersistedActiveAgentId())
  const detectedAgents = useMemo(
    () => collectDetectedCocoAgents(detectedAgentIds, localDetectedAgentIdsByContext),
    [detectedAgentIds, localDetectedAgentIdsByContext]
  )
  const allAgents = useMemo(
    () => getAllCocoAgents(customAgents, detectedAgents, disabledTuiAgents),
    [customAgents, detectedAgents, disabledTuiAgents]
  )
  const agentMap = useMemo(() => new Map(allAgents.map((a) => [a.id, a])), [allAgents])
  const currentAgent = useMemo(
    () => allAgents.find((a) => a.id === activeAgentId) ?? allAgents[0],
    [allAgents, activeAgentId]
  )
  const matchedRawVault = useMemo(
    () =>
      activeSessionId
        ? (vaultSessions.find((vs) => getVaultSessionKey(vs) === activeSessionId) ?? null)
        : null,
    [activeSessionId, vaultSessions]
  )
  const activeSession = useMemo(() => {
    const persisted = recentSessions.find((s) => s.id === activeSessionId)
    if (persisted) {
      return persisted
    }
    if (!matchedRawVault) {
      return null
    }
    const mappedAgentId = mapVaultAgentToCocoAgentId(matchedRawVault.agent)
    const boundAgent = agentMap.get(mappedAgentId) ?? allAgents[0]
    const label = formatVaultSessionDisplayTitle(matchedRawVault, boundAgent.name)
    return toRawVaultRecentSession(matchedRawVault, mappedAgentId, label)
  }, [recentSessions, activeSessionId, matchedRawVault, agentMap, allAgents])
  const currentMessages = useMemo(() => {
    if (!activeSessionId) {
      return []
    }
    const stored = messagesBySession[activeSessionId]
    if (Array.isArray(stored) && stored.length > 0) {
      return stored
    }
    if (matchedRawVault) {
      return buildVaultSessionMessages(
        matchedRawVault,
        mapVaultAgentToCocoAgentId(matchedRawVault.agent)
      )
    }
    return []
  }, [activeSessionId, messagesBySession, matchedRawVault])

  useEffect(() => {
    let cancelled = false
    const rateLimitTimer = window.setTimeout(() => {
      if (!cancelled) {
        void fetchRateLimits()
      }
    }, 1200)
    void ensureNativeDetectedAgents?.().catch(() => {
      // 首次探测失败时静默保留 4 核心代理
    })
    void window.api.aiVault
      .listSessions()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.sessions)) {
          setVaultSessions(res.sessions)
        }
      })
      .catch(() => {
        // 首次启动无历史时静默忽略
      })
    return () => {
      cancelled = true
      window.clearTimeout(rateLimitTimer)
    }
  }, [ensureNativeDetectedAgents, fetchRateLimits, setVaultSessions])

  useEffect(() => {
    if (onboardingAgentSyncedRef.current || !defaultTuiAgent) {
      return
    }
    const availableIds = new Set(allAgents.map((item) => item.id))
    const mapped = resolveCocoAgentIdFromDefaultTuiAgent(defaultTuiAgent, availableIds)
    if (mapped) {
      onboardingAgentSyncedRef.current = true
      if (mapped !== activeAgentId) {
        setActiveAgentId(mapped)
      }
    }
  }, [defaultTuiAgent, allAgents, activeAgentId, setActiveAgentId])

  return { currentAgent, agentMap, matchedRawVault, activeSession, currentMessages }
}
