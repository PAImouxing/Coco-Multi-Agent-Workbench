import { onAgentsRefreshedOnHost } from '../../preflight/agents-refreshed-on-host'
import { onManagedRuntimeReleasesChanged } from '../../node-runtime/managed-runtime-installation'
import { onLiveAccount } from './agent-model-catalog-running-account'
import { independentAgentModelCatalog } from '../../../shared/agent-session/options/model-catalog/agent-model-catalog-ownership'
import { agentSessionConversationView } from '../../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import { readAccountList } from './agent-model-catalog-account-list'
import { agentModelCatalogResultFromEntry } from './agent-model-catalog-entry'
import {
  agentModelCatalogFingerprint,
  agentModelCatalogFingerprintForRecord
} from './agent-model-catalog-fingerprint'
import {
  agentModelCatalogReadRecords,
  agentModelCatalogScopedRecord
} from './agent-model-catalog-read-scope'
import { captureAgentModelCatalogRead } from './agent-model-catalog-operation'
import { createAgentModelCatalogLookup } from './agent-model-catalog-lookup'
import { createAgentModelCatalogRefreshes } from './agent-model-catalog-refresh'
import { createAgentModelCatalogLiveListings } from './agent-model-catalog-live-listings'
import { createAgentModelCatalogPrewarmController } from './agent-model-catalog-prewarm'
import { agentModelCatalogSessionPeek } from './agent-model-catalog-session-peek'

import type {
  AgentModelCatalogServiceDeps,
  AgentModelCatalogService,
  AgentModelCatalogReadParams
} from './agent-model-catalog-service-contract'
export type { AgentModelCatalogServiceDeps, AgentModelCatalogService }
import { onAtRestCommandContextRetired } from '../agent-session-wire/options/at-rest-command-context'
import {
  createAgentModelCatalogSnapshot,
  agentModelCatalogRequestKey,
  agentModelCatalogScopeIdentity,
  retireAgentModelCatalogBindings,
  agentModelCatalogMemoryBinding,
  type AgentModelCatalogBinding
} from './agent-model-catalog-snapshot'
import { AgentModelCatalogAdmission } from './agent-model-catalog-admission'
import {
  AGENT_MODEL_CATALOG_PICKER_WAIT_MS,
  waitForAgentModelCatalogRead,
  waitWithinAgentModelCatalogRead
} from './agent-model-catalog-listing-waiters'

export function createAgentModelCatalogService(
  deps: AgentModelCatalogServiceDeps
): AgentModelCatalogService {
  const unbindRefresh = onAgentsRefreshedOnHost((userInitiated) =>
    deps.store.refreshInputs(userInitiated)
  )
  // A listing that failed because the agent was missing must rerun once Orca installs it.
  const unbindReleases = onManagedRuntimeReleasesChanged(() => deps.store.refreshInputs(false))
  const tasks = new Set<Promise<unknown>>()
  const lifetime = new AbortController()
  const admission = new AgentModelCatalogAdmission()

  const bindings = new Map<string, AgentModelCatalogBinding>()
  const requestKey = agentModelCatalogRequestKey.bind(null, deps)
  const capture = agentModelCatalogScopeIdentity.bind(null, deps)
  const refreshes = createAgentModelCatalogRefreshes({
    deps,
    lifetime: lifetime.signal,
    admission,
    bindings,
    requestKey,
    tasks
  })
  const lookup = createAgentModelCatalogLookup(deps, refreshes, requestKey, capture)
  const retireContext = (workspaceId?: string, sources = true): void => {
    if (sources) {
      live.retireContext(workspaceId)
    }
    retireAgentModelCatalogBindings(bindings, workspaceId)
    refreshes.retire(workspaceId)
  }
  const live = createAgentModelCatalogLiveListings(deps, lifetime.signal)
  const unbindRetirement = onAtRestCommandContextRetired((workspaceId) =>
    retireContext(workspaceId, workspaceId !== undefined)
  )
  const memoryBinding = (params: AgentModelCatalogReadParams) =>
    agentModelCatalogMemoryBinding(deps, params, bindings, capture)
  // In progress while a refresh this read would join still runs.
  const snapshot = createAgentModelCatalogSnapshot(
    deps,
    memoryBinding,
    (params) => lookup.pending(params),
    () => lifetime.signal.aborted
  )

  const captureRead = (params: AgentModelCatalogReadParams) =>
    captureAgentModelCatalogRead(deps, lifetime.signal, params)
  // The read asks for the shared refresh and waits on it only within its own budget.
  const demand = async (params: AgentModelCatalogReadParams): Promise<void> => {
    const operation = params.operation ?? captureRead(params)
    await waitWithinAgentModelCatalogRead(operation, lookup.request(params, operation)?.done)
  }
  const flush = (params: AgentModelCatalogReadParams) => {
    const bound = memoryBinding(params)
    if (!params.savedOnly && bound?.current()) {
      deps.store.flushProgress(bound.fingerprint)
    }
  }
  const read = async (params: AgentModelCatalogReadParams) => {
    const waits = !params.savedOnly && params.waitForListing
    const deadline = params.deadline ?? Date.now() + AGENT_MODEL_CATALOG_PICKER_WAIT_MS
    if (waits) {
      const operation = params.operation ?? captureRead({ ...params, deadline })
      await waitForAgentModelCatalogRead({
        params,
        reader: { deadline, signal: operation.signal },
        store: deps.store,
        refresh: () => lookup.request(params, operation),
        binding: () => bindings.get(requestKey(params))
      })
    }
    const expired = waits && Date.now() >= deadline
    // Expiry ends the wait, but a still-current scope can describe the listing left behind.
    const answerParams =
      expired && params.operation?.current({ ignoreDeadline: true })
        ? { ...params, operation: undefined }
        : params
    flush(answerParams)
    const result = snapshot(answerParams)
    if (
      !waits &&
      !params.savedOnly &&
      !params.verifiedOnly &&
      !params.legacy &&
      result.origin !== 'unknown' &&
      !result.listingInProgress &&
      !lifetime.signal.aborted &&
      params.records !== null &&
      params.operation?.current() !== false
    ) {
      const bound = memoryBinding(answerParams)
      if (bound && deps.store.probeDue(bound.fingerprint)) {
        // Why: serve cached models immediately on non-blocking reads while silently refreshing once stale (>=24h or expired).
        void lookup.request(params, captureRead(params))
        return { ...result, listingInProgress: true as const }
      }
    }
    if (
      !waits &&
      !params.savedOnly &&
      !params.verifiedOnly &&
      !params.legacy &&
      result.origin === 'unknown' &&
      !lifetime.signal.aborted &&
      params.records !== null &&
      params.operation?.current() !== false &&
      (!independentAgentModelCatalog(params.agent) || params.workspacePath === undefined) &&
      !deps.listsInChatFolder?.has(params.agent) &&
      deps.store.hasEntryForAgent(params.agent) &&
      agentModelCatalogReadRecords(deps, answerParams) !== null
    ) {
      const retirement = deps.store.retirementRevision(params.agent)
      const record = agentModelCatalogScopedRecord(deps, answerParams)
      let accountFingerprint: string | null = null
      if (record) {
        if (record.provider === params.agent && deps.drivesRecord(record)) {
          accountFingerprint = agentModelCatalogFingerprintForRecord(record)
        }
      } else {
        const accountHome = await deps.resolveAccountHome(params.agent).catch(() => null)
        if (accountHome) {
          // Account-level catalogs key only by agent + accountHome + local host, never workspacePath.
          accountFingerprint = agentModelCatalogFingerprint({
            agent: params.agent,
            accountHome,
            wslDistro: null
          })
        }
      }
      if (
        accountFingerprint &&
        !lifetime.signal.aborted &&
        params.operation?.current() !== false &&
        deps.store.retirementRevision(params.agent) === retirement
      ) {
        const unavailable = deps.store.failure(accountFingerprint)?.unavailable
        if (unavailable) {
          const refreshing =
            deps.store.probeDue(accountFingerprint) || deps.store.isListing(accountFingerprint)
          if (refreshing) {
            void lookup.request(params, captureRead(params))
          }
          return {
            origin: 'unknown' as const,
            unavailable,
            ...(refreshing ? { listingInProgress: true as const } : {})
          }
        }
        const cached = deps.store.trustedCachedObservation(accountFingerprint)
        if (cached) {
          const refreshing =
            deps.store.probeDue(accountFingerprint) || deps.store.isListing(accountFingerprint)
          if (refreshing) {
            void lookup.request(params, captureRead(params))
          }
          return {
            ...agentModelCatalogResultFromEntry(
              cached,
              false,
              deps.listingNamesConfiguredModel?.has(params.agent) === true,
              true
            ),
            ...(refreshing ? { listingInProgress: true as const } : {})
          }
        }
      }
    }
    const answer = lifetime.signal.aborted
      ? result
      : readAccountList(
          deps,
          answerParams,
          result,
          () => memoryBinding({ agent: params.agent })?.base
        )
    if (!expired || !answer.listingInProgress) {
      return answer
    }
    // Expiring a reader cannot settle the listing, including for clients predating waitExpired.
    return { ...answer, waitExpired: true as const }
  }
  const prewarmController = createAgentModelCatalogPrewarmController(
    deps,
    lifetime.signal,
    captureRead,
    read
  )
  return {
    captureRead,
    snapshot: (params) => {
      flush(params)
      return snapshot(params)
    },
    demand: async (params) => {
      if (!params.savedOnly) {
        await demand(params)
      }
    },
    async prepareSaved(params) {
      if (!memoryBinding(params)) {
        await demand({ ...params, savedOnly: true })
      }
      return snapshot({ ...params, savedOnly: true })
    },
    captureSource(record) {
      prewarmController.yieldPrewarm(record.provider)
      return live.captureSource(record)
    },
    retireContext,
    peek: agentModelCatalogSessionPeek(deps, memoryBinding),
    providerStarted(record, source) {
      prewarmController.yieldPrewarm(record.provider)
      expireAgentModelCatalogBoundFailure(deps, bindings, record, source)
      live.providerStarted(record, source)
    },
    read,
    recordLiveListing: live.recordLiveListing,
    yieldPrewarm: prewarmController.yieldPrewarm,
    prewarm: prewarmController.prewarm,
    async stop() {
      prewarmController.yieldPrewarm()
      lifetime.abort()
      unbindRetirement()
      unbindRefresh()
      unbindReleases()
      retireContext()
      deps.store.clearPartialAttempts()
      await Promise.allSettled(tasks)
    }
  }
}

/** The invocation-qualified binding may differ from a live listing's account key. */
function expireAgentModelCatalogBoundFailure(
  deps: AgentModelCatalogServiceDeps,
  bindings: ReadonlyMap<string, AgentModelCatalogBinding>,
  record: AgentSessionRecord,
  source?: () => boolean
): void {
  const view = agentSessionConversationView(record)
  const bound = bindings.get(
    agentModelCatalogRequestKey(deps, {
      agent: record.provider,
      sessionId: record.sessionId,
      inSessionWorkspace: true,
      records: { record: view, scoped: onLiveAccount(deps, view), savedOnly: false }
    })
  )
  if (bound?.current() && source?.() !== false) {
    deps.store.expireFailure(bound.fingerprint)
  }
}
