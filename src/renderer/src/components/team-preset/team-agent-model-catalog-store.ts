import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { AgentSessionModelCatalogResult } from '../../../../shared/agent-session/agent-session-wire'
import type { AgentSessionUnavailable } from '../../../../shared/agent-session/failures/agent-session-availability'
import { independentAgentModelCatalog } from '../../../../shared/agent-session/options/model-catalog/agent-model-catalog-ownership'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import {
  buildModelCatalogRpcParams,
  isUnsupportedRelistError,
  parseCatalogResult,
  type AgentDiscoveredCatalogEntry,
  type ParsedCatalogOutcome
} from './team-agent-model-catalog-protocol'
import {
  activeTasksByKey,
  cachedCatalogByKey,
  cachedMetadataByKey,
  cachedUnavailableByKey,
  catalogCacheKey,
  clearStaleCatalogOnUnavailable,
  getAgentCatalogRevision,
  getAgentModelCatalogSnapshot,
  inflightByKey,
  invalidateAgentModelCatalogForAgent,
  liveVerifiedKeys,
  notifyCatalogChange,
  requestGenerationByKey,
  resetAgentModelCatalogCacheForTests,
  savedCheckedKeys,
  savedInflightByKey,
  subscribeAgentModelCatalog,
  type AgentModelCatalogStoreSnapshot,
  type CatalogDiscoveryOutcome
} from './team-agent-model-catalog-state'

export {
  cachedCatalogByKey,
  cachedMetadataByKey,
  cachedUnavailableByKey,
  catalogCacheKey,
  getAgentModelCatalogSnapshot,
  invalidateAgentModelCatalogForAgent,
  isUnsupportedRelistError,
  liveVerifiedKeys,
  resetAgentModelCatalogCacheForTests,
  savedCheckedKeys,
  subscribeAgentModelCatalog,
  type AgentDiscoveredCatalogEntry,
  type AgentModelCatalogStoreSnapshot,
  type CatalogDiscoveryOutcome
}

const MAX_LISTING_WAIT_ATTEMPTS = 2

export function isAgentModelCatalogLoading(agentId: string, scopeKey = ''): boolean {
  const clean = agentId.trim()
  return clean ? (activeTasksByKey.get(catalogCacheKey(clean, scopeKey))?.size ?? 0) > 0 : false
}

export function getCachedAgentModelCatalog(
  agentId: string,
  scopeKey = ''
): AgentDiscoveredCatalogEntry | undefined {
  const clean = agentId.trim()
  return clean ? cachedMetadataByKey.get(catalogCacheKey(clean, scopeKey)) : undefined
}

export function getCachedAgentModelUnavailable(
  agentId: string,
  scopeKey = ''
): AgentSessionUnavailable | undefined {
  const clean = agentId.trim()
  return clean ? cachedUnavailableByKey.get(catalogCacheKey(clean, scopeKey)) : undefined
}

export function seedAgentModelCatalogForTests(
  agentId: string,
  scopeKey: string,
  entry: AgentDiscoveredCatalogEntry
): void {
  const key = catalogCacheKey(agentId.trim(), scopeKey)
  if (entry.unavailable) {
    clearStaleCatalogOnUnavailable(key, entry.unavailable)
  } else {
    cachedUnavailableByKey.delete(key)
    cachedMetadataByKey.set(key, entry)
    cachedCatalogByKey.set(
      key,
      entry.models.map((m) => ({ id: m.id, label: m.label || m.id }))
    )
  }
  notifyCatalogChange()
}

export async function fetchSavedAgentModelCatalog(
  agentId: string,
  scopeKey: string
): Promise<AgentDiscoveredCatalogEntry | null> {
  const key = catalogCacheKey(agentId, scopeKey)
  const existing = savedInflightByKey.get(key)
  if (existing) {
    return existing
  }
  const target = structuredAgentSessionTargetForHost(LOCAL_EXECUTION_HOST_ID)
  if (!target) {
    savedCheckedKeys.add(key)
    return null
  }
  const startGen = requestGenerationByKey.get(key) ?? 0
  const startAgentRev = getAgentCatalogRevision(agentId)

  const task = callStructuredAgentSession<AgentSessionModelCatalogResult>(
    target,
    'agentSession.modelCatalog',
    buildModelCatalogRpcParams(agentId, scopeKey, { savedOnly: true })
  )
    .then((result) => {
      if (
        liveVerifiedKeys.has(key) ||
        (requestGenerationByKey.get(key) ?? 0) !== startGen ||
        getAgentCatalogRevision(agentId) !== startAgentRev
      ) {
        return cachedMetadataByKey.get(key) ?? null
      }
      const parsed = parseCatalogResult(result)
      if (parsed.unavailable) {
        clearStaleCatalogOnUnavailable(key, parsed.unavailable)
        notifyCatalogChange()
        return null
      }
      if (!parsed.entry) {
        notifyCatalogChange()
        return null
      }
      cachedUnavailableByKey.delete(key)
      cachedCatalogByKey.set(key, parsed.choices)
      cachedMetadataByKey.set(key, parsed.entry)
      notifyCatalogChange()
      return parsed.entry
    })
    .catch(() => cachedMetadataByKey.get(key) ?? null)
    .finally(() => {
      if (getAgentCatalogRevision(agentId) === startAgentRev) {
        savedCheckedKeys.add(key)
      }
      if (savedInflightByKey.get(key) === task) {
        savedInflightByKey.delete(key)
      }
    })

  savedInflightByKey.set(key, task)
  return task
}

export async function fetchAgentDiscoveredCatalog(
  agentId: string,
  scopeKey: string,
  options?: { forceRelist?: boolean }
): Promise<CatalogDiscoveryOutcome> {
  const key = catalogCacheKey(agentId, scopeKey)
  const forceRelist = options?.forceRelist === true
  const existing = inflightByKey.get(key)
  if (existing && !forceRelist) {
    return existing
  }
  const target = structuredAgentSessionTargetForHost(LOCAL_EXECUTION_HOST_ID)
  if (!target) {
    return { ok: false, entry: cachedMetadataByKey.get(key) ?? null, error: '本地会话主机未就绪' }
  }

  const generation = (requestGenerationByKey.get(key) ?? 0) + 1
  requestGenerationByKey.set(key, generation)
  const startAgentRev = getAgentCatalogRevision(agentId)
  const isStillCurrent = (): boolean =>
    requestGenerationByKey.get(key) === generation &&
    getAgentCatalogRevision(agentId) === startAgentRev
  // Why: same-generation fast-path cache read must yield once live refresh settles (including unavailable/notSignedIn, which clears liveVerifiedKeys).
  let liveAttemptSettled = false

  // Why: hit main-process persisted account catalog fast path immediately for non-independent agents (e.g. Antigravity) while live listing refreshes in background.
  if (!forceRelist && !cachedMetadataByKey.has(key) && !independentAgentModelCatalog(agentId)) {
    void callStructuredAgentSession<AgentSessionModelCatalogResult>(
      target,
      'agentSession.modelCatalog',
      buildModelCatalogRpcParams(agentId, scopeKey, {})
    )
      .then((fastResult) => {
        if (!isStillCurrent() || liveAttemptSettled || liveVerifiedKeys.has(key)) {
          return
        }
        const fastParsed = parseCatalogResult(fastResult)
        if (fastParsed.unavailable) {
          clearStaleCatalogOnUnavailable(key, fastParsed.unavailable)
          notifyCatalogChange()
          return
        }
        if (fastParsed.entry && fastParsed.choices.length > 0) {
          cachedUnavailableByKey.delete(key)
          cachedCatalogByKey.set(key, fastParsed.choices)
          cachedMetadataByKey.set(key, fastParsed.entry)
          notifyCatalogChange()
        }
      })
      .catch(() => {})
  }

  const runAttempt = async (): Promise<CatalogDiscoveryOutcome> => {
    let parsed: ParsedCatalogOutcome = {
      choices: [],
      entry: null,
      listingInProgress: false,
      isSettled: false
    }
    for (let attempt = 0; attempt < MAX_LISTING_WAIT_ATTEMPTS; attempt += 1) {
      const useRelist = forceRelist && attempt === 0
      let result: AgentSessionModelCatalogResult
      try {
        result = await callStructuredAgentSession<AgentSessionModelCatalogResult>(
          target,
          'agentSession.modelCatalog',
          buildModelCatalogRpcParams(agentId, scopeKey, {
            waitForListing: true,
            ...(useRelist ? { relist: true } : {})
          })
        )
      } catch (err) {
        if (!useRelist || !isUnsupportedRelistError(err)) {
          throw err
        }
        result = await callStructuredAgentSession<AgentSessionModelCatalogResult>(
          target,
          'agentSession.modelCatalog',
          buildModelCatalogRpcParams(agentId, scopeKey, { waitForListing: true })
        )
      }
      parsed = parseCatalogResult(result)
      if (!parsed.listingInProgress || parsed.isSettled) {
        break
      }
    }

    if (!isStillCurrent()) {
      return { ok: true, entry: cachedMetadataByKey.get(key) ?? null }
    }

    if (parsed.unavailable) {
      liveAttemptSettled = true
      clearStaleCatalogOnUnavailable(key, parsed.unavailable)
      return { ok: true, entry: null }
    }
    if (parsed.isSettled) {
      liveAttemptSettled = true
      cachedUnavailableByKey.delete(key)
    }

    if (parsed.entry) {
      liveAttemptSettled = true
      cachedCatalogByKey.set(key, parsed.choices)
      cachedMetadataByKey.set(key, parsed.entry)
      if (parsed.isSettled) {
        liveVerifiedKeys.add(key)
      }
      return { ok: true, entry: parsed.entry }
    }
    return { ok: true, entry: cachedMetadataByKey.get(key) ?? null }
  }

  const task = runAttempt()
    .catch((err) => ({
      ok: false,
      entry: cachedMetadataByKey.get(key) ?? null,
      error: err instanceof Error ? err.message : String(err ?? '模型目录检测失败')
    }))
    .finally(() => {
      const bucket = activeTasksByKey.get(key)
      bucket?.delete(task)
      if (bucket?.size === 0) {
        activeTasksByKey.delete(key)
      }
      if (inflightByKey.get(key) === task) {
        inflightByKey.delete(key)
      }
      notifyCatalogChange()
    })

  const bucket = activeTasksByKey.get(key) ?? new Set<Promise<CatalogDiscoveryOutcome>>()
  bucket.add(task)
  activeTasksByKey.set(key, bucket)
  inflightByKey.set(key, task)
  notifyCatalogChange()
  return task
}

const PREWARM_CONCURRENCY = 2

/** Hydrates renderer model caches from trusted main-process persisted catalogs only (never bypasses main-process prewarm credential guards). */
export async function prewarmVisibleAgentCatalogs(
  agentIds: readonly string[],
  scopeKey = ''
): Promise<void> {
  const queue = Array.from(new Set(agentIds.map((id) => id.trim()).filter(Boolean))).filter(
    (id) => !liveVerifiedKeys.has(catalogCacheKey(id, scopeKey))
  )
  if (queue.length === 0) {
    return
  }
  const worker = async (): Promise<void> => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      await fetchSavedAgentModelCatalog(id, scopeKey).catch(() => {})
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(PREWARM_CONCURRENCY, queue.length) }, () => worker())
  )
}
