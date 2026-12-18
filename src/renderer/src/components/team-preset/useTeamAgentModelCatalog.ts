import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { AgentSessionUnavailable } from '../../../../shared/agent-session/failures/agent-session-availability'
import type { TeamAgentModelChoice } from '../../../../shared/orchestration/team-group-model-options'
import { agyLoginRevisions } from '@/runtime/provider-accounts/sign-in/agy-login-revision-store'
import {
  cachedMetadataByKey,
  catalogCacheKey,
  fetchAgentDiscoveredCatalog,
  fetchSavedAgentModelCatalog,
  getAgentModelCatalogSnapshot,
  invalidateAgentModelCatalogForAgent,
  liveVerifiedKeys,
  savedCheckedKeys,
  subscribeAgentModelCatalog,
  type AgentDiscoveredCatalogEntry,
  type AgentModelCatalogStoreSnapshot
} from './team-agent-model-catalog-store'

export {
  getCachedAgentModelCatalog,
  getCachedAgentModelUnavailable,
  invalidateAgentModelCatalogForAgent,
  isAgentModelCatalogLoading,
  isUnsupportedRelistError,
  prewarmVisibleAgentCatalogs,
  resetAgentModelCatalogCacheForTests,
  seedAgentModelCatalogForTests,
  type AgentDiscoveredCatalogEntry
} from './team-agent-model-catalog-store'

export type RefreshAgentCatalogResult = {
  ok: boolean
  error?: string
}

export type TeamAgentModelCatalogState = {
  discoveredByAgent: Readonly<Record<string, readonly TeamAgentModelChoice[]>>
  catalogByAgent: Readonly<Record<string, AgentDiscoveredCatalogEntry>>
  unavailableByAgent: Readonly<Record<string, AgentSessionUnavailable>>
  loadingAgents: ReadonlySet<string>
  refreshAgents: (
    targets?: readonly string[],
    options?: { forceRelist?: boolean }
  ) => Promise<RefreshAgentCatalogResult>
}

function collectCachedRecord<V>(
  cache: ReadonlyMap<string, V>,
  agents: readonly string[],
  scopeKey: string
): Record<string, V> {
  const out: Record<string, V> = {}
  for (const id of agents) {
    const cached = cache.get(catalogCacheKey(id, scopeKey))
    if (cached) {
      out[id] = cached
    }
  }
  return out
}

function deriveScopedCatalogState(
  snapshot: AgentModelCatalogStoreSnapshot,
  agents: readonly string[],
  scopeKey: string
) {
  const loadingAgents = new Set<string>()
  for (const id of agents) {
    if (snapshot.loadingKeys.has(catalogCacheKey(id, scopeKey))) {
      loadingAgents.add(id)
    }
  }
  return {
    discoveredByAgent: collectCachedRecord(snapshot.catalogByKey, agents, scopeKey),
    catalogByAgent: collectCachedRecord(snapshot.metadataByKey, agents, scopeKey),
    unavailableByAgent: collectCachedRecord(snapshot.unavailableByKey, agents, scopeKey),
    loadingAgents
  }
}

export function useTeamAgentModelCatalog(
  agentIds: readonly string[],
  enabled = true,
  scopeKey = ''
): TeamAgentModelCatalogState {
  const cleanScope = scopeKey.trim()
  const uniqueKey = useMemo(
    () =>
      Array.from(new Set(agentIds.map((id) => id.trim()).filter(Boolean)))
        .sort()
        .join('|'),
    [agentIds]
  )
  const uniqueAgents = useMemo(() => (uniqueKey ? uniqueKey.split('|') : []), [uniqueKey])

  const snapshot = useSyncExternalStore(
    subscribeAgentModelCatalog,
    getAgentModelCatalogSnapshot,
    getAgentModelCatalogSnapshot
  )

  const { discoveredByAgent, catalogByAgent, unavailableByAgent, loadingAgents } = useMemo(
    () => deriveScopedCatalogState(snapshot, uniqueAgents, cleanScope),
    [cleanScope, snapshot, uniqueAgents]
  )

  const refreshAgents = useCallback(
    async (
      targets?: readonly string[],
      options?: { forceRelist?: boolean }
    ): Promise<RefreshAgentCatalogResult> => {
      const list = Array.from(
        new Set((targets ?? uniqueAgents).map((id) => id.trim()).filter(Boolean))
      )
      if (list.length === 0) {
        return { ok: true }
      }
      const forceRelist = options?.forceRelist !== false
      const outcomes = await Promise.all(
        list.map((agentId) => fetchAgentDiscoveredCatalog(agentId, cleanScope, { forceRelist }))
      )
      const failed = outcomes.find((item) => !item.ok)
      return failed ? { ok: false, error: failed.error } : { ok: true }
    },
    [cleanScope, uniqueAgents]
  )

  useEffect(() => {
    if (uniqueAgents.length === 0) {
      return
    }
    if (!enabled) {
      const toReadSaved = uniqueAgents.filter((id) => {
        const key = catalogCacheKey(id, cleanScope)
        return !cachedMetadataByKey.has(key) && !savedCheckedKeys.has(key)
      })
      for (const agentId of toReadSaved) {
        void fetchSavedAgentModelCatalog(agentId, cleanScope)
      }
      return
    }

    const toFetch = uniqueAgents.filter(
      (id) => !liveVerifiedKeys.has(catalogCacheKey(id, cleanScope))
    )
    for (const agentId of toFetch) {
      void fetchAgentDiscoveredCatalog(agentId, cleanScope)
    }
  }, [cleanScope, enabled, uniqueAgents])

  useEffect(() => {
    if (!uniqueAgents.includes('antigravity')) {
      return
    }
    const localOwner = { kind: 'local' } as const
    const handleAccountChange = (): void => {
      invalidateAgentModelCatalogForAgent('antigravity')
      if (enabled) {
        void fetchAgentDiscoveredCatalog('antigravity', cleanScope)
      }
    }
    const unsubSelectedElsewhere =
      typeof window !== 'undefined'
        ? window.api?.antigravityAccounts?.onSelectedElsewhere?.(() => {
            handleAccountChange()
          })
        : undefined
    const initialLogin = agyLoginRevisions.read(localOwner)
    let lastKnownLogin: string | null =
      initialLogin.kind === 'known' ? initialLogin.state.login : null
    const releaseLoginObserve = agyLoginRevisions.observe(localOwner)
    const unsubLoginStore = agyLoginRevisions.subscribe(() => {
      const next = agyLoginRevisions.read(localOwner)
      if (next.kind !== 'known') {
        return
      }
      if (lastKnownLogin !== null && next.state.login !== lastKnownLogin) {
        lastKnownLogin = next.state.login
        handleAccountChange()
        return
      }
      lastKnownLogin = next.state.login
    })
    return () => {
      unsubSelectedElsewhere?.()
      unsubLoginStore()
      releaseLoginObserve()
    }
  }, [cleanScope, enabled, uniqueAgents])

  return { discoveredByAgent, catalogByAgent, unavailableByAgent, loadingAgents, refreshAgents }
}
