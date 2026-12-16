import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { AgentSessionModelCatalogResult } from '../../../../shared/agent-session/agent-session-wire'
import type { AgentSessionUnavailable } from '../../../../shared/agent-session/failures/agent-session-availability'
import type { TeamAgentModelChoice } from '../../../../shared/orchestration/team-group-model-options'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import {
  buildModelCatalogRpcParams,
  isUnsupportedRelistError,
  parseCatalogResult,
  type AgentDiscoveredCatalogEntry,
  type ParsedCatalogOutcome
} from './team-agent-model-catalog-protocol'

export {
  isUnsupportedRelistError,
  type AgentDiscoveredCatalogEntry
} from './team-agent-model-catalog-protocol'

export type CatalogDiscoveryOutcome = {
  ok: boolean
  entry: AgentDiscoveredCatalogEntry | null
  error?: string
}

export type AgentModelCatalogStoreSnapshot = {
  version: number
  catalogByKey: ReadonlyMap<string, readonly TeamAgentModelChoice[]>
  metadataByKey: ReadonlyMap<string, AgentDiscoveredCatalogEntry>
  unavailableByKey: ReadonlyMap<string, AgentSessionUnavailable>
  loadingKeys: ReadonlySet<string>
}

export const cachedCatalogByKey = new Map<string, TeamAgentModelChoice[]>()
export const cachedMetadataByKey = new Map<string, AgentDiscoveredCatalogEntry>()
export const cachedUnavailableByKey = new Map<string, AgentSessionUnavailable>()
const inflightByKey = new Map<string, Promise<CatalogDiscoveryOutcome>>()
const activeTasksByKey = new Map<string, Set<Promise<CatalogDiscoveryOutcome>>>()
const savedInflightByKey = new Map<string, Promise<AgentDiscoveredCatalogEntry | null>>()
const requestGenerationByKey = new Map<string, number>()
const listeners = new Set<() => void>()
let storeVersion = 0
let currentSnapshot: AgentModelCatalogStoreSnapshot = {
  version: 0,
  catalogByKey: new Map(),
  metadataByKey: new Map(),
  unavailableByKey: new Map(),
  loadingKeys: new Set()
}
export const savedCheckedKeys = new Set<string>()
export const liveVerifiedKeys = new Set<string>()

const MAX_LISTING_WAIT_ATTEMPTS = 2

function notifyCatalogChange(): void {
  storeVersion += 1
  // Why: clone Map/Set containers so prior snapshots remain immutable and React Compiler always observes changes.
  currentSnapshot = {
    version: storeVersion,
    catalogByKey: new Map(cachedCatalogByKey),
    metadataByKey: new Map(cachedMetadataByKey),
    unavailableByKey: new Map(cachedUnavailableByKey),
    loadingKeys: new Set(activeTasksByKey.keys())
  }
  for (const listener of listeners) {
    listener()
  }
}

export function subscribeAgentModelCatalog(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getAgentModelCatalogSnapshot(): AgentModelCatalogStoreSnapshot {
  return currentSnapshot
}

export function catalogCacheKey(agentId: string, scopeKey = ''): string {
  const cleanScope = scopeKey.trim()
  return cleanScope ? `${cleanScope}::${agentId}` : agentId
}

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

export function resetAgentModelCatalogCacheForTests(): void {
  cachedCatalogByKey.clear()
  cachedMetadataByKey.clear()
  cachedUnavailableByKey.clear()
  inflightByKey.clear()
  activeTasksByKey.clear()
  savedInflightByKey.clear()
  requestGenerationByKey.clear()
  savedCheckedKeys.clear()
  liveVerifiedKeys.clear()
  notifyCatalogChange()
}

export function seedAgentModelCatalogForTests(
  agentId: string,
  scopeKey: string,
  entry: AgentDiscoveredCatalogEntry
): void {
  const key = catalogCacheKey(agentId.trim(), scopeKey)
  cachedMetadataByKey.set(key, entry)
  cachedCatalogByKey.set(
    key,
    entry.models.map((m) => ({ id: m.id, label: m.label || m.id }))
  )
  if (entry.unavailable) {
    cachedUnavailableByKey.set(key, entry.unavailable)
  } else {
    cachedUnavailableByKey.delete(key)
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

  const task = callStructuredAgentSession<AgentSessionModelCatalogResult>(
    target,
    'agentSession.modelCatalog',
    buildModelCatalogRpcParams(agentId, scopeKey, { savedOnly: true })
  )
    .then((result) => {
      if (liveVerifiedKeys.has(key) || (requestGenerationByKey.get(key) ?? 0) !== startGen) {
        return cachedMetadataByKey.get(key) ?? null
      }
      const parsed = parseCatalogResult(result)
      if (parsed.unavailable) {
        cachedUnavailableByKey.set(key, parsed.unavailable)
      }
      if (!parsed.entry) {
        notifyCatalogChange()
        return null
      }
      cachedCatalogByKey.set(key, parsed.choices)
      cachedMetadataByKey.set(key, parsed.entry)
      notifyCatalogChange()
      return parsed.entry
    })
    .catch(() => cachedMetadataByKey.get(key) ?? null)
    .finally(() => {
      savedCheckedKeys.add(key)
      savedInflightByKey.delete(key)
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

    if (requestGenerationByKey.get(key) !== generation) {
      return { ok: true, entry: cachedMetadataByKey.get(key) ?? null }
    }

    if (parsed.unavailable) {
      cachedUnavailableByKey.set(key, parsed.unavailable)
      liveVerifiedKeys.delete(key)
    } else if (parsed.isSettled) {
      cachedUnavailableByKey.delete(key)
    }

    if (parsed.entry) {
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
