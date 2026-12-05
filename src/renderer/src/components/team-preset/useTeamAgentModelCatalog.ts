import { useEffect, useMemo, useState } from 'react'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { AgentSessionModelCatalogResult } from '../../../../shared/agent-session/agent-session-wire'
import type { TeamAgentModelChoice } from '../../../../shared/orchestration/team-group-model-options'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'

const cachedCatalogByAgent = new Map<string, TeamAgentModelChoice[]>()
const inflightByAgent = new Map<string, Promise<TeamAgentModelChoice[]>>()

async function fetchAgentDiscoveredModels(agentId: string): Promise<TeamAgentModelChoice[]> {
  const existing = inflightByAgent.get(agentId)
  if (existing) {
    return existing
  }
  const target = structuredAgentSessionTargetForHost(LOCAL_EXECUTION_HOST_ID)
  if (!target) {
    return []
  }

  const task = callStructuredAgentSession<AgentSessionModelCatalogResult>(
    target,
    'agentSession.modelCatalog',
    { agent: agentId, waitForListing: true }
  )
    .then((result) => {
      const models =
        result && 'models' in result && Array.isArray(result.models)
          ? result.models
              .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
              .map((m) => ({
                id: m.id.trim(),
                label:
                  typeof m.label === 'string' && m.label.trim().length > 0
                    ? m.label.trim()
                    : m.id.trim()
              }))
          : []
      cachedCatalogByAgent.set(agentId, models)
      return models
    })
    .catch(() => cachedCatalogByAgent.get(agentId) ?? [])
    .finally(() => {
      inflightByAgent.delete(agentId)
    })

  inflightByAgent.set(agentId, task)
  return task
}

export type TeamAgentModelCatalogState = {
  discoveredByAgent: Readonly<Record<string, readonly TeamAgentModelChoice[]>>
  loadingAgents: ReadonlySet<string>
}

export function useTeamAgentModelCatalog(
  agentIds: readonly string[],
  enabled = true
): TeamAgentModelCatalogState {
  const uniqueKey = useMemo(
    () =>
      Array.from(new Set(agentIds.map((id) => id.trim()).filter(Boolean)))
        .sort()
        .join('|'),
    [agentIds]
  )
  const uniqueAgents = useMemo(() => (uniqueKey ? uniqueKey.split('|') : []), [uniqueKey])

  const [discoveredByAgent, setDiscoveredByAgent] = useState<
    Record<string, readonly TeamAgentModelChoice[]>
  >(() => {
    const initial: Record<string, readonly TeamAgentModelChoice[]> = {}
    for (const id of uniqueAgents) {
      const cached = cachedCatalogByAgent.get(id)
      if (cached) {
        initial[id] = cached
      }
    }
    return initial
  })
  const [loadingAgents, setLoadingAgents] = useState<ReadonlySet<string>>(() => new Set())

  useEffect(() => {
    if (!enabled || uniqueAgents.length === 0) {
      return
    }
    let cancelled = false
    const toFetch = uniqueAgents.filter((id) => !cachedCatalogByAgent.has(id))
    if (toFetch.length === 0) {
      setDiscoveredByAgent((prev) => {
        let changed = false
        const next = { ...prev }
        for (const id of uniqueAgents) {
          const cached = cachedCatalogByAgent.get(id)
          if (cached && prev[id] !== cached) {
            next[id] = cached
            changed = true
          }
        }
        return changed ? next : prev
      })
      return
    }

    setLoadingAgents((prev) => {
      const next = new Set(prev)
      for (const id of toFetch) {
        next.add(id)
      }
      return next
    })

    void Promise.all(
      toFetch.map(async (agentId) => {
        const models = await fetchAgentDiscoveredModels(agentId)
        if (cancelled) {
          return
        }
        setDiscoveredByAgent((prev) => ({ ...prev, [agentId]: models }))
        setLoadingAgents((prev) => {
          const next = new Set(prev)
          next.delete(agentId)
          return next
        })
      })
    )

    return () => {
      cancelled = true
    }
  }, [enabled, uniqueAgents])

  return { discoveredByAgent, loadingAgents }
}
