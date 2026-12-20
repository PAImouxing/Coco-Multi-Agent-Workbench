import { useRef, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store/index'
import { useCocoVisibleAgents } from './coco-agent-capability-routing'
import { GEMINI_DESKTOP_AGENT_ID, resolveCocoAgentById } from './coco-agent-catalog'
import { parseApiTokenIdFromAgentId, useCocoApiTokensStore } from './coco-api-tokens-client'
import { collectDetectedCocoAgents, useCocoCodexShellStore } from './coco-codex-shell-store'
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
  const onboardingAgentDetectDone = useCocoCodexShellStore((s) => s.onboardingAgentDetectDone)
  const pendingLegacyDetectedSync = useCocoCodexShellStore((s) => s.pendingLegacyDetectedSync)
  const syncLegacyDetectedAgents = useCocoCodexShellStore((s) => s.syncLegacyDetectedAgents)
  const reconcileAutoDetectedAgents = useCocoCodexShellStore((s) => s.reconcileAutoDetectedAgents)
  const [geminiDesktopDetectState, setGeminiDesktopDetectState] = useState<
    'pending' | 'installed' | 'not-installed'
  >(() =>
    typeof window !== 'undefined' &&
    typeof window.api?.geminiDesktop?.detectInstalled === 'function'
      ? 'pending'
      : 'not-installed'
  )
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const messagesBySession = useCocoCodexShellStore((s) => s.messagesBySession)
  const setVaultSessions = useCocoCodexShellStore((s) => s.setVaultSessions)
  const defaultTuiAgent = useAppStore((s) => s.settings?.defaultTuiAgent)
  const detectedAgentIds = useAppStore((s) => s.detectedAgentIds)
  const localDetectedAgentIdsByContext = useAppStore((s) => s.localDetectedAgentIdsByContext)
  const isDetectingLocalAgentsByContext = useAppStore((s) => s.isDetectingLocalAgentsByContext)
  const isRefreshingLocalAgentsByContext = useAppStore((s) => s.isRefreshingLocalAgentsByContext)
  const disabledTuiAgents = useAppStore((s) => s.settings?.disabledTuiAgents)
  const ensureNativeDetectedAgents = useAppStore((s) => s.ensureNativeDetectedAgents)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const onboardingAgentSyncedRef = useRef(hasPersistedActiveAgentId())
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)
  const apiTokensLoaded = useCocoApiTokensStore((s) => s.loaded)
  const awaitingApiTokens = !apiTokensLoaded && Boolean(parseApiTokenIdFromAgentId(activeAgentId))
  const visibleAgents = useCocoVisibleAgents()
  const agentMap = useMemo(() => new Map(visibleAgents.map((a) => [a.id, a])), [visibleAgents])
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
    const boundAgent = resolveCocoAgentById(
      mappedAgentId,
      agentMap,
      customAgents,
      undefined,
      apiTokens
    )
    const label = formatVaultSessionDisplayTitle(matchedRawVault, boundAgent.name)
    return toRawVaultRecentSession(matchedRawVault, mappedAgentId, label)
  }, [recentSessions, activeSessionId, matchedRawVault, agentMap, customAgents, apiTokens])
  const currentAgent = useMemo(() => {
    if (activeSession) {
      // Why: final invariant — a historical session may only bind a composer whose visible agent matches the session owner.
      return visibleAgents.find((a) => a.id === activeSession.agentId) ?? null
    }
    const direct = visibleAgents.find((a) => a.id === activeAgentId)
    if (direct) {
      return direct
    }
    if (awaitingApiTokens) {
      return null
    }
    return visibleAgents[0] ?? null
  }, [visibleAgents, activeAgentId, activeSession, awaitingApiTokens])
  const sessionAgent = useMemo(
    () =>
      activeSession
        ? resolveCocoAgentById(activeSession.agentId, agentMap, customAgents, undefined, apiTokens)
        : currentAgent,
    [activeSession, agentMap, customAgents, apiTokens, currentAgent]
  )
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
    void useCocoApiTokensStore.getState().ensureLoaded()
    const rateLimitTimer = window.setTimeout(() => {
      if (!cancelled) {
        void fetchRateLimits()
      }
    }, 1200)
    void ensureNativeDetectedAgents?.().catch(() => {
      // 首次探测失败时静默保持当前列表
    })
    const detectGeminiDesktop =
      typeof window !== 'undefined' ? window.api?.geminiDesktop?.detectInstalled : undefined
    let geminiDetectTimeoutId: number | null = null
    if (typeof detectGeminiDesktop === 'function') {
      setGeminiDesktopDetectState('pending')
      let settled = false
      const settleGeminiDesktop = (next: 'installed' | 'not-installed'): void => {
        if (settled || cancelled) {
          return
        }
        settled = true
        if (geminiDetectTimeoutId !== null) {
          window.clearTimeout(geminiDetectTimeoutId)
          geminiDetectTimeoutId = null
        }
        setGeminiDesktopDetectState(next)
      }
      geminiDetectTimeoutId = window.setTimeout(() => {
        settleGeminiDesktop('not-installed')
      }, 4000)
      void Promise.resolve()
        .then(() => detectGeminiDesktop())
        .then((res) => {
          settleGeminiDesktop(res?.installed ? 'installed' : 'not-installed')
        })
        .catch(() => {
          // 桌面端只读安装探测失败或超时时落定未安装态，绝不阻塞后续发现逻辑
          settleGeminiDesktop('not-installed')
        })
    } else {
      setGeminiDesktopDetectState('not-installed')
    }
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
      if (geminiDetectTimeoutId !== null) {
        window.clearTimeout(geminiDetectTimeoutId)
      }
    }
  }, [ensureNativeDetectedAgents, fetchRateLimits, setVaultSessions])

  useEffect(() => {
    const appState = useAppStore.getState()
    // Why: ensureNativeDetectedAgents() probes the native host context; require native host success AND wait for any other already-started local/WSL probes to settle so Windows-first completion never drops in-flight WSL agents.
    const nativeOutcome = appState.readLocalAgentInventory?.(undefined, false, true)
    if (nativeOutcome?.state !== 'successful') {
      return
    }
    const hasInFlightContextProbe =
      Object.values(isDetectingLocalAgentsByContext ?? {}).some(Boolean) ||
      Object.values(isRefreshingLocalAgentsByContext ?? {}).some(Boolean)
    if (hasInFlightContextProbe || geminiDesktopDetectState === 'pending') {
      return
    }
    const mergedDetectedMap = collectDetectedCocoAgents(
      nativeOutcome.ids ?? detectedAgentIds,
      localDetectedAgentIdsByContext
    )
    const detectedList = Object.keys(mergedDetectedMap)
    if (geminiDesktopDetectState === 'installed' && !mergedDetectedMap[GEMINI_DESKTOP_AGENT_ID]) {
      detectedList.push(GEMINI_DESKTOP_AGENT_ID)
    }
    if (pendingLegacyDetectedSync) {
      syncLegacyDetectedAgents(detectedList, disabledTuiAgents)
      return
    }
    reconcileAutoDetectedAgents(detectedList, disabledTuiAgents)
  }, [
    pendingLegacyDetectedSync,
    onboardingAgentDetectDone,
    detectedAgentIds,
    localDetectedAgentIdsByContext,
    isDetectingLocalAgentsByContext,
    isRefreshingLocalAgentsByContext,
    disabledTuiAgents,
    geminiDesktopDetectState,
    syncLegacyDetectedAgents,
    reconcileAutoDetectedAgents
  ])

  useEffect(() => {
    if (activeSession || awaitingApiTokens) {
      return
    }
    const targetId = currentAgent?.id ?? ''
    if (activeAgentId !== targetId) {
      setActiveAgentId(targetId)
    }
  }, [activeSession, awaitingApiTokens, currentAgent?.id, activeAgentId, setActiveAgentId])

  useEffect(() => {
    if (
      activeSession ||
      awaitingApiTokens ||
      !onboardingAgentDetectDone ||
      onboardingAgentSyncedRef.current ||
      !defaultTuiAgent ||
      visibleAgents.length === 0
    ) {
      return
    }
    const availableIds = new Set(visibleAgents.map((item) => item.id))
    if (parseApiTokenIdFromAgentId(activeAgentId) && availableIds.has(activeAgentId)) {
      onboardingAgentSyncedRef.current = true
      return
    }
    const mapped = resolveCocoAgentIdFromDefaultTuiAgent(defaultTuiAgent, availableIds)
    if (mapped) {
      onboardingAgentSyncedRef.current = true
      if (mapped !== activeAgentId) {
        setActiveAgentId(mapped)
      }
    }
  }, [
    activeSession,
    awaitingApiTokens,
    onboardingAgentDetectDone,
    defaultTuiAgent,
    visibleAgents,
    activeAgentId,
    setActiveAgentId
  ])

  return {
    visibleAgents,
    currentAgent,
    sessionAgent,
    agentMap,
    matchedRawVault,
    activeSession,
    currentMessages
  }
}
