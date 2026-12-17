import type { AgentSessionUnavailable } from '../../../../shared/agent-session/failures/agent-session-availability'
import type { TeamAgentModelChoice } from '../../../../shared/orchestration/team-group-model-options'
import type { AgentDiscoveredCatalogEntry } from './team-agent-model-catalog-protocol'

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
export const inflightByKey = new Map<string, Promise<CatalogDiscoveryOutcome>>()
export const activeTasksByKey = new Map<string, Set<Promise<CatalogDiscoveryOutcome>>>()
export const savedInflightByKey = new Map<string, Promise<AgentDiscoveredCatalogEntry | null>>()
export const requestGenerationByKey = new Map<string, number>()
export const agentRevisionByAgent = new Map<string, number>()
export const savedCheckedKeys = new Set<string>()
export const liveVerifiedKeys = new Set<string>()

const listeners = new Set<() => void>()
let storeVersion = 0
let currentSnapshot: AgentModelCatalogStoreSnapshot = {
  version: 0,
  catalogByKey: new Map(),
  metadataByKey: new Map(),
  unavailableByKey: new Map(),
  loadingKeys: new Set()
}

export function notifyCatalogChange(): void {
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

function keyMatchesAgent(key: string, cleanAgentId: string): boolean {
  return key === cleanAgentId || key.endsWith(`::${cleanAgentId}`)
}

export function getAgentCatalogRevision(agentId: string): number {
  return agentRevisionByAgent.get(agentId.trim()) ?? 0
}

export function invalidateAgentModelCatalogForAgent(agentId: string): void {
  const clean = agentId.trim()
  if (!clean) {
    return
  }
  agentRevisionByAgent.set(clean, (agentRevisionByAgent.get(clean) ?? 0) + 1)
  const keysToBump = new Set<string>()
  for (const map of [
    cachedCatalogByKey,
    cachedMetadataByKey,
    cachedUnavailableByKey,
    inflightByKey,
    activeTasksByKey,
    savedInflightByKey
  ]) {
    for (const key of Array.from(map.keys())) {
      if (keyMatchesAgent(key, clean)) {
        map.delete(key)
        keysToBump.add(key)
      }
    }
  }
  for (const set of [savedCheckedKeys, liveVerifiedKeys]) {
    for (const key of Array.from(set)) {
      if (keyMatchesAgent(key, clean)) {
        set.delete(key)
        keysToBump.add(key)
      }
    }
  }
  for (const key of Array.from(requestGenerationByKey.keys())) {
    if (keyMatchesAgent(key, clean)) {
      keysToBump.add(key)
    }
  }
  for (const key of keysToBump) {
    requestGenerationByKey.set(key, (requestGenerationByKey.get(key) ?? 0) + 1)
  }
  notifyCatalogChange()
}

export function clearStaleCatalogOnUnavailable(
  key: string,
  unavailable: AgentSessionUnavailable
): void {
  cachedUnavailableByKey.set(key, unavailable)
  cachedCatalogByKey.delete(key)
  cachedMetadataByKey.delete(key)
  liveVerifiedKeys.delete(key)
}

export function resetAgentModelCatalogCacheForTests(): void {
  cachedCatalogByKey.clear()
  cachedMetadataByKey.clear()
  cachedUnavailableByKey.clear()
  inflightByKey.clear()
  activeTasksByKey.clear()
  savedInflightByKey.clear()
  requestGenerationByKey.clear()
  agentRevisionByAgent.clear()
  savedCheckedKeys.clear()
  liveVerifiedKeys.clear()
  notifyCatalogChange()
}
