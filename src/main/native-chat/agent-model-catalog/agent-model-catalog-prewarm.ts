import type { AgentSessionAccountHome } from '../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import type {
  AgentModelCatalogReadParams,
  AgentModelCatalogServiceDeps
} from './agent-model-catalog-service-contract'
import { agentModelCatalogFingerprint } from './agent-model-catalog-fingerprint'

export type AgentModelCatalogPrewarmTier = 'lightweight' | 'session-guarded' | 'blocked'

export type AgentModelCatalogPrewarmTarget = {
  agent: string
  tier: Exclude<AgentModelCatalogPrewarmTier, 'blocked'>
}

export async function newChatCatalogKey(
  deps: Pick<AgentModelCatalogServiceDeps, 'resolveAccountHome'>,
  agent: string,
  folder?: string
): Promise<{ fingerprint: string; accountHome: AgentSessionAccountHome } | null> {
  let accountHome: AgentSessionAccountHome
  try {
    accountHome = await deps.resolveAccountHome(agent)
  } catch {
    return null
  }
  return {
    fingerprint: agentModelCatalogFingerprint({ agent, accountHome, wslDistro: null, folder }),
    accountHome
  }
}

/** Session-based probes never run as lightweight prewarm; Windows lifts Linux keyring `listsOnDemand` behind a strict local credential guard. */
export function classifyPrewarmTier(
  deps: Pick<
    AgentModelCatalogServiceDeps,
    'probes' | 'listsInChatFolder' | 'listsOnDemand' | 'sessionProbes' | 'platform'
  >,
  agent: string
): AgentModelCatalogPrewarmTier {
  if (!deps.probes?.[agent] || deps.listsInChatFolder?.has(agent)) {
    return 'blocked'
  }
  if (deps.listsOnDemand?.has(agent)) {
    return (deps.platform ?? process.platform) === 'win32' ? 'session-guarded' : 'blocked'
  }
  if (deps.sessionProbes?.has(agent)) {
    return 'session-guarded'
  }
  return 'lightweight'
}

export function selectPrewarmAgents(
  deps: Pick<
    AgentModelCatalogServiceDeps,
    | 'probes'
    | 'listsInChatFolder'
    | 'listsOnDemand'
    | 'sessionProbes'
    | 'platform'
    | 'store'
    | 'hasChatRecords'
    | 'listInstalledAgents'
  >,
  targetAgents?: readonly string[]
): AgentModelCatalogPrewarmTarget[] {
  const probes = deps.probes ?? {}
  const explicitTargets = targetAgents
    ? Array.from(new Set(targetAgents.map((item) => item.trim()).filter(Boolean)))
    : null
  let candidates: string[]
  if (explicitTargets !== null) {
    candidates = explicitTargets
  } else {
    const installed = Array.from(
      new Set((deps.listInstalledAgents?.() ?? []).map((item) => item.trim()).filter(Boolean))
    )
    if (installed.length > 0) {
      const merged = new Set<string>(installed)
      for (const agent of Object.keys(probes)) {
        if (deps.store.hasEntryForAgent(agent) || deps.hasChatRecords?.(agent) === true) {
          merged.add(agent)
        }
      }
      candidates = Array.from(merged)
    } else {
      // Never spawn speculative probes on a clean Windows machine with no detected CLIs.
      candidates = Object.keys(probes).filter(
        (agent) => deps.store.hasEntryForAgent(agent) || deps.hasChatRecords?.(agent) === true
      )
    }
  }
  const lightweight: AgentModelCatalogPrewarmTarget[] = []
  const sessionGuarded: AgentModelCatalogPrewarmTarget[] = []
  for (const agent of candidates) {
    const tier = classifyPrewarmTier(deps, agent)
    if (tier === 'lightweight') {
      lightweight.push({ agent, tier })
    } else if (tier === 'session-guarded') {
      sessionGuarded.push({ agent, tier })
    }
  }
  return [...lightweight, ...sessionGuarded]
}

async function runBounded<T>(
  items: readonly T[],
  limit: number,
  stopped: AbortSignal,
  run: (item: T) => Promise<unknown>
): Promise<void> {
  const queue = [...items]
  const worker = async (): Promise<void> => {
    for (let item = queue.shift(); item !== undefined && !stopped.aborted; item = queue.shift()) {
      await run(item).catch(() => {})
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, worker))
}

export async function prewarmAgentModelCatalog(
  deps: AgentModelCatalogServiceDeps,
  signal: AbortSignal,
  read: (params: AgentModelCatalogReadParams, agentSignal: AbortSignal) => Promise<unknown>,
  options?: {
    agents?: readonly string[]
    signalForAgent?: (agent: string) => AbortSignal
    captureOperation?: (
      params: AgentModelCatalogReadParams
    ) => NonNullable<AgentModelCatalogReadParams['operation']>
  }
): Promise<void> {
  if (signal.aborted) {
    return
  }
  const targets = selectPrewarmAgents(deps, options?.agents)
  if (targets.length === 0) {
    return
  }
  await runBounded(targets, 2, signal, async ({ agent, tier }) => {
    // Capture retirement generation & operation BEFORE any async account/credential check so mid-check account switches cannot authorize the new account.
    const initialRetirement = deps.store.retirementRevision(agent)
    const retirementSignal = deps.store.retirements.signal(agent)
    const baseParams: AgentModelCatalogReadParams = {
      agent,
      waitForListing: true,
      progress: false,
      backgroundPrewarm: true
    }
    const operation = options?.captureOperation?.(baseParams)
    const signals: AbortSignal[] = [signal, retirementSignal]
    if (options?.signalForAgent) {
      signals.push(options.signalForAgent(agent))
    }
    if (operation) {
      signals.push(operation.signal)
    }
    const agentSignal = AbortSignal.any(signals)
    const isStillCurrent = (): boolean =>
      !agentSignal.aborted &&
      deps.store.retirementRevision(agent) === initialRetirement &&
      operation?.current() !== false
    if (!isStillCurrent()) {
      return
    }
    const key = await newChatCatalogKey(deps, agent)
    if (!isStillCurrent()) {
      return
    }
    if (
      key &&
      deps.store.trustedCachedObservation(key.fingerprint) &&
      !deps.store.probeDue(key.fingerprint)
    ) {
      return
    }
    if (tier === 'session-guarded') {
      if (!key || typeof deps.hasLocalPrewarmCredential !== 'function') {
        return
      }
      const hasCredential = await deps
        .hasLocalPrewarmCredential(agent, key.accountHome)
        .catch(() => false)
      if (!hasCredential || !isStillCurrent()) {
        return
      }
      // Re-resolve account fingerprint after async credential check to guarantee zero cross-account drift.
      const confirmedKey = await newChatCatalogKey(deps, agent)
      if (!confirmedKey || confirmedKey.fingerprint !== key.fingerprint || !isStillCurrent()) {
        return
      }
    }
    await read({ ...baseParams, ...(operation ? { operation } : {}) }, agentSignal)
  })
}

export function createAgentModelCatalogPrewarmController(
  deps: AgentModelCatalogServiceDeps,
  lifetime: AbortSignal,
  captureRead: (
    params: AgentModelCatalogReadParams
  ) => NonNullable<AgentModelCatalogReadParams['operation']>,
  read: (params: AgentModelCatalogReadParams) => Promise<unknown>
): {
  prewarm: (agents?: readonly string[]) => Promise<void>
  yieldPrewarm: (agent?: string) => void
} {
  const controllers = new Map<string, Set<AbortController>>()
  const agentYieldGen = new Map<string, number>()
  let globalYieldGen = 0

  const trackSignal = (
    agent: string,
    startGlobal: number,
    startAgent: number
  ): { signal: AbortSignal; cleanup: () => void } => {
    if (globalYieldGen !== startGlobal || (agentYieldGen.get(agent) ?? 0) !== startAgent) {
      return { signal: AbortSignal.abort(), cleanup: () => {} }
    }
    const controller = new AbortController()
    const bucket = controllers.get(agent) ?? new Set<AbortController>()
    bucket.add(controller)
    controllers.set(agent, bucket)
    return {
      signal: controller.signal,
      cleanup: () => {
        bucket.delete(controller)
        if (bucket.size === 0) {
          controllers.delete(agent)
        }
      }
    }
  }

  const yieldPrewarm = (agent?: string): void => {
    if (agent) {
      agentYieldGen.set(agent, (agentYieldGen.get(agent) ?? 0) + 1)
      const bucket = controllers.get(agent)
      controllers.delete(agent)
      bucket?.forEach((c) => c.abort())
      return
    }
    globalYieldGen += 1
    for (const [key, bucket] of Array.from(controllers.entries())) {
      controllers.delete(key)
      bucket.forEach((c) => c.abort())
    }
  }

  const prewarm = async (agents?: readonly string[]): Promise<void> => {
    const startGlobal = globalYieldGen
    const startAgents = new Map(agentYieldGen)
    const cleanups: (() => void)[] = []
    try {
      await prewarmAgentModelCatalog(
        deps,
        lifetime,
        async (params, agentSignal) => {
          if (agentSignal.aborted) {
            return
          }
          const operation = params.operation ?? captureRead(params)
          if (!operation.current()) {
            return
          }
          const onAbort = () => operation.controller.abort()
          agentSignal.addEventListener('abort', onAbort, { once: true })
          try {
            await read({ ...params, operation })
          } finally {
            agentSignal.removeEventListener('abort', onAbort)
          }
        },
        {
          agents,
          captureOperation: captureRead,
          signalForAgent: (agent) => {
            const tracked = trackSignal(agent, startGlobal, startAgents.get(agent) ?? 0)
            cleanups.push(tracked.cleanup)
            return tracked.signal
          }
        }
      )
    } finally {
      cleanups.forEach((cleanup) => cleanup())
    }
  }

  return { prewarm, yieldPrewarm }
}
