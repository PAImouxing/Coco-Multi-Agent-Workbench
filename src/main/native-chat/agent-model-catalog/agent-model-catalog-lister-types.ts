import type { StructuredAgentResolutionOperation } from '../agent-launch/structured-agent-command-resolution'
import type { AgentModelCatalogListingAdmission } from './agent-model-catalog-admission'
import type { AgentModelCatalogListingWaiters } from './agent-model-catalog-listing-waiters'
import type { AgentModelCatalogEntry, AgentModelCatalogSuccess } from './agent-model-catalog-entry'
import type { AgentModelCatalogProgress } from './agent-model-catalog-discovery'
import type { AgentModelCatalogStore } from './agent-model-catalog-store'

/** Pin listings to the spawned child's account so later selections cannot receive its results. */
export type AgentModelCatalogSessionAccess = {
  store: AgentModelCatalogStore
  fingerprint: string
  accountHomePath: string
}

/** The owner outlives readers and fences all observations from this listing. */
export type AgentModelCatalogListModels = (
  selectedModels: readonly string[] | undefined,
  owner: StructuredAgentResolutionOperation,
  publish?: AgentModelCatalogProgress
) => Promise<AgentModelCatalogSuccess>

/** Queued listings need a holder; admitted probes run until completion or retirement. */
export type AgentModelCatalogListingBudget = {
  /** Queue expiry withdraws unadmitted work only. */
  deadline?: number
  /** This caller's interest; a queued listing is withdrawn a grace after no holder is left. */
  signal?: AbortSignal
  /** Service shutdown retires the listing immediately, without the holder release grace. */
  lifetime?: AbortSignal
  admission?: AgentModelCatalogListingAdmission
  /** Background-only prewarm: aborting the last holder cancels even an admitted probe unless an interactive reader joins. */
  cancellableWhileAdmitted?: boolean
}

export type InFlightListing = {
  agent: string
  targets: Set<string>
  current: () => boolean
  /** Adds a holder until its signal aborts; interactive readers promote background flights so yieldPrewarm never cancels them. */
  hold: (signal: AbortSignal | undefined, cancellableWhileAdmitted?: boolean) => void
  flush: (model?: string) => void
  promise: Promise<AgentModelCatalogEntry | null>
  finish: (entry: AgentModelCatalogEntry | null) => void
  cleanup: () => void
}

export function demandAgentModelEfforts(
  flight: InFlightListing | undefined,
  model: string | undefined,
  cap: number
): void {
  if (model && flight && flight.targets.size < cap) {
    const fresh = !flight.targets.has(model)
    flight.targets.add(model)
    if (fresh) {
      flight.flush(model)
    }
  }
}

/** Only the exact owner may detach a flight and release its waiters. */
export function retireAgentModelCatalogListing(
  refreshes: Map<string, InFlightListing>,
  listingWaiters: AgentModelCatalogListingWaiters,
  fingerprint: string,
  expected: InFlightListing
): void {
  if (refreshes.get(fingerprint) !== expected) {
    return
  }
  refreshes.delete(fingerprint)
  expected.cleanup()
  expected.finish(null)
  listingWaiters.notify(fingerprint)
}
