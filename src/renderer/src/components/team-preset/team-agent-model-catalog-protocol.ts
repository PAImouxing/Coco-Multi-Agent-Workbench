import type {
  AgentSessionFastModeSupport,
  AgentSessionModelCatalogResult
} from '../../../../shared/agent-session/agent-session-wire'
import {
  readAgentSessionUnavailable,
  type AgentSessionUnavailable
} from '../../../../shared/agent-session/failures/agent-session-availability'
import type { AgentSessionModelOption } from '../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import type { TeamAgentModelChoice } from '../../../../shared/orchestration/team-group-model-options'

export type AgentDiscoveredCatalogEntry = {
  models: readonly AgentSessionModelOption[]
  fastModeSupport?: AgentSessionFastModeSupport
  unavailable?: AgentSessionUnavailable
  listingInProgress?: boolean
}

export type ParsedCatalogOutcome = {
  choices: TeamAgentModelChoice[]
  entry: AgentDiscoveredCatalogEntry | null
  unavailable?: AgentSessionUnavailable
  listingInProgress: boolean
  isSettled: boolean
}

export function parseCatalogResult(
  result: AgentSessionModelCatalogResult | null | undefined
): ParsedCatalogOutcome {
  if (!result) {
    return { choices: [], entry: null, listingInProgress: false, isSettled: false }
  }
  const unavailable = readAgentSessionUnavailable(result.unavailable) ?? undefined
  const listingInProgress = result.listingInProgress === true || result.waitExpired === true
  if (!('models' in result) || !Array.isArray(result.models)) {
    return {
      choices: [],
      entry: null,
      ...(unavailable ? { unavailable } : {}),
      listingInProgress,
      isSettled: false
    }
  }
  const validModels = result.models.filter(
    (m) => typeof m.id === 'string' && m.id.trim().length > 0
  )
  const choices: TeamAgentModelChoice[] = validModels.map((m) => ({
    id: m.id.trim(),
    label: typeof m.label === 'string' && m.label.trim().length > 0 ? m.label.trim() : m.id.trim()
  }))
  const entry: AgentDiscoveredCatalogEntry = {
    models: validModels,
    ...(result.fastModeSupport ? { fastModeSupport: result.fastModeSupport } : {}),
    ...(unavailable ? { unavailable } : {}),
    ...(listingInProgress ? { listingInProgress: true } : {})
  }
  return {
    choices,
    entry,
    ...(unavailable ? { unavailable } : {}),
    listingInProgress,
    isSettled: !listingInProgress && !unavailable
  }
}

export function buildModelCatalogRpcParams(
  agentId: string,
  scopeKey: string,
  flags: { savedOnly?: boolean; waitForListing?: boolean; relist?: true }
): Record<string, unknown> {
  const cleanScope = scopeKey.trim()
  // ModelCatalogParams is a strictObject that accepts `worktree` selector, never `cwd`.
  return {
    agent: agentId,
    ...(cleanScope ? { worktree: cleanScope } : {}),
    ...(flags.savedOnly ? { savedOnly: true } : {}),
    ...(flags.waitForListing ? { waitForListing: true } : {}),
    ...(flags.relist ? { relist: true } : {})
  }
}

/** Only degrades when the host specifically rejects the unknown `relist` key, never on network/other key errors. */
export function isUnsupportedRelistError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '')
  return (
    /(?:unrecognized[_\s-]*key|unknown\s+key|unexpected\s+key|additional\s+propert)/i.test(
      message
    ) && /\brelist\b/i.test(message)
  )
}
