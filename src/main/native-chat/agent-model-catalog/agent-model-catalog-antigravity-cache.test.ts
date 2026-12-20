import { expect, it, onTestFinished, vi } from 'vitest'
import type { AgentSessionAccountHome } from '../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import type { AgentSessionModelOption } from '../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { AGENT_MODEL_CATALOG_MAX_AGE_MS } from './agent-model-catalog-entry-lifetime'
import { agentModelCatalogEntry } from './agent-model-catalog-entry'
import { agentModelCatalogFingerprint } from './agent-model-catalog-fingerprint'
import type { AgentModelCatalogPersistence } from './agent-model-catalog-persistence'
import { createAgentModelCatalogService } from './agent-model-catalog-service'
import {
  AgentModelCatalogStore,
  type AgentModelCatalogEntry,
  type AgentModelCatalogProbe,
  type AgentModelCatalogSuccess
} from './agent-model-catalog-store'
import { AgentModelCatalogUnavailableError } from './agent-model-catalog-unavailable'

const ACCOUNT_A: AgentSessionAccountHome = {
  variable: 'ANTIGRAVITY_HOME',
  path: '/accounts/antigravity-a'
}
const ACCOUNT_B: AgentSessionAccountHome = {
  variable: 'ANTIGRAVITY_HOME',
  path: '/accounts/antigravity-b'
}

const makeModels = (ids: string[]): AgentSessionModelOption[] =>
  ids.map((id, index) => ({
    id,
    label: id,
    isDefault: index === 0,
    efforts: []
  }))

const makeSuccess = (ids: string[]): AgentModelCatalogSuccess => ({
  origin: 'probe',
  complete: true,
  models: makeModels(ids)
})

const accountFingerprint = (accountHome: AgentSessionAccountHome): string =>
  agentModelCatalogFingerprint({
    agent: 'antigravity',
    accountHome,
    wslDistro: null
  })

const persistedEntry = (
  accountHome: AgentSessionAccountHome,
  ids: string[],
  at = 500
): AgentModelCatalogEntry => {
  const entry = agentModelCatalogEntry(
    'antigravity',
    accountFingerprint(accountHome),
    {
      models: makeModels(ids),
      origin: 'probe',
      at,
      complete: true
    },
    null,
    null
  )
  if (!entry) {
    throw new Error('failed to construct persisted catalog entry')
  }
  return entry
}

function createMemoryPersistence(initial: AgentModelCatalogEntry[]): AgentModelCatalogPersistence {
  let saved = [...initial]
  return {
    load: async () => [...saved],
    save: (snapshot) => {
      saved = [...snapshot()]
    },
    flush: async () => {}
  }
}

function createAntigravityHarness(options: {
  initialAccount?: AgentSessionAccountHome
  now?: () => number
  runProbe: (accountHome: AgentSessionAccountHome) => Promise<AgentModelCatalogSuccess>
}) {
  let currentAccount = options.initialAccount ?? ACCOUNT_A
  const store = new AgentModelCatalogStore({ now: options.now ?? (() => 1_000) })
  const resolveAccountHome = vi.fn(async () => currentAccount)
  const probeRun = vi.fn((home: AgentSessionAccountHome) => options.runProbe(home))
  const resolve = vi.fn(async (home: AgentSessionAccountHome) => ({
    identity: { command: 'agy', account: home },
    run: async () => probeRun(home)
  }))
  const probe: AgentModelCatalogProbe = Object.assign(
    async (home: AgentSessionAccountHome) => probeRun(home),
    { resolve }
  )
  const service = createAgentModelCatalogService({
    store,
    getConversation: () => undefined,
    getRecord: () => undefined,
    drivesRecord: () => true,
    resolveAccountHome,
    recordWorkspacePath: async () => null,
    workspaceMayOverrideDefaultModel: async () => false,
    probes: { antigravity: probe }
  })
  onTestFinished(() => service.stop())
  return {
    store,
    service,
    probeRun,
    resolveAccountHome,
    setAccount(next: AgentSessionAccountHome) {
      currentAccount = next
    }
  }
}

it('serves hydrated persisted Antigravity models immediately and refreshes silently in the background', async () => {
  const gate = Promise.withResolvers<AgentModelCatalogSuccess>()
  const { store, service, probeRun } = createAntigravityHarness({
    runProbe: () => gate.promise
  })
  await store.attachPersistence(
    createMemoryPersistence([persistedEntry(ACCOUNT_A, ['gemini-cached-1', 'gemini-cached-2'])])
  )

  const instant = await service.read({ agent: 'antigravity', waitForListing: false })
  expect(instant.origin).toBe('probe')
  if (instant.origin !== 'unknown') {
    expect(instant.models.map((m) => m.id)).toEqual(['gemini-cached-1', 'gemini-cached-2'])
  }
  expect(instant.listingInProgress).toBe(true)

  await vi.waitFor(() => {
    expect(probeRun).toHaveBeenCalledTimes(1)
  })

  gate.resolve(makeSuccess(['gemini-fresh-1', 'gemini-fresh-2']))
  const settled = await service.read({ agent: 'antigravity', waitForListing: true })
  expect(settled.origin).toBe('probe')
  if (settled.origin !== 'unknown') {
    expect(settled.models.map((m) => m.id)).toEqual(['gemini-fresh-1', 'gemini-fresh-2'])
  }
  expect(settled.listingInProgress).toBeUndefined()
  expect(probeRun).toHaveBeenCalledTimes(1)
})

it('coalesces concurrent same-account reads and waitForListing calls into a single probe', async () => {
  const gate = Promise.withResolvers<AgentModelCatalogSuccess>()
  const { store, service, probeRun } = createAntigravityHarness({
    runProbe: () => gate.promise
  })
  await store.attachPersistence(
    createMemoryPersistence([persistedEntry(ACCOUNT_A, ['gemini-cached'])])
  )

  const nonBlocking = await service.read({ agent: 'antigravity', waitForListing: false })
  expect(nonBlocking.listingInProgress).toBe(true)

  const waiter1 = service.read({ agent: 'antigravity', waitForListing: true, progress: false })
  const waiter2 = service.read({ agent: 'antigravity', waitForListing: true, progress: false })
  const nonBlocking2 = await service.read({ agent: 'antigravity', waitForListing: false })
  expect(nonBlocking2.listingInProgress).toBe(true)

  await vi.waitFor(() => {
    expect(probeRun).toHaveBeenCalledTimes(1)
  })

  gate.resolve(makeSuccess(['gemini-merged-1', 'gemini-merged-2']))
  const [res1, res2] = await Promise.all([waiter1, waiter2])
  expect(probeRun).toHaveBeenCalledTimes(1)
  for (const res of [res1, res2]) {
    expect(res.origin).toBe('probe')
    if (res.origin !== 'unknown') {
      expect(res.models.map((m) => m.id)).toEqual(['gemini-merged-1', 'gemini-merged-2'])
    }
  }
})

it('ignores a late probe from a retired account so it never overwrites the new account catalog', async () => {
  const oldAccountGate = Promise.withResolvers<AgentModelCatalogSuccess>()
  const newAccountGate = Promise.withResolvers<AgentModelCatalogSuccess>()
  const { store, service, probeRun, setAccount } = createAntigravityHarness({
    initialAccount: ACCOUNT_A,
    runProbe: (home) => (home === ACCOUNT_A ? oldAccountGate.promise : newAccountGate.promise)
  })

  const staleRead = service.read({ agent: 'antigravity', waitForListing: true })
  await vi.waitFor(() => {
    expect(probeRun).toHaveBeenCalledTimes(1)
  })

  setAccount(ACCOUNT_B)
  store.expireAgent('antigravity')

  const freshReadPromise = service.read({ agent: 'antigravity', waitForListing: true })
  await vi.waitFor(() => {
    expect(probeRun).toHaveBeenCalledTimes(2)
  })

  newAccountGate.resolve(makeSuccess(['account-b-model']))
  const freshRead = await freshReadPromise
  expect(freshRead.origin).toBe('probe')
  if (freshRead.origin !== 'unknown') {
    expect(freshRead.models.map((m) => m.id)).toEqual(['account-b-model'])
  }

  // Resolve the superseded Account A probe late; it must not pollute Account B or retired Account A.
  oldAccountGate.resolve(makeSuccess(['account-a-stale-model']))
  await staleRead

  const afterLate = await service.read({ agent: 'antigravity', waitForListing: false })
  expect(afterLate.origin).toBe('probe')
  if (afterLate.origin !== 'unknown') {
    expect(afterLate.models.map((m) => m.id)).toEqual(['account-b-model'])
  }
  expect(store.trustedCachedObservation(accountFingerprint(ACCOUNT_A))).toBeNull()
})

it('surfaces notSignedIn unavailability instead of stale cached models and marks scope due for re-auth', async () => {
  const { store, service } = createAntigravityHarness({
    runProbe: async () => {
      throw new AgentModelCatalogUnavailableError({ reason: 'notSignedIn' })
    }
  })
  const fp = accountFingerprint(ACCOUNT_A)
  await store.attachPersistence(
    createMemoryPersistence([persistedEntry(ACCOUNT_A, ['gemini-stale-cached'])])
  )

  const waited = await service.read({ agent: 'antigravity', waitForListing: true })
  expect(waited).toEqual({ origin: 'unknown', unavailable: { reason: 'notSignedIn' } })
  expect(store.trustedCachedObservation(fp)).toBeNull()

  const nonBlocking = await service.read({ agent: 'antigravity', waitForListing: false })
  expect(nonBlocking).toEqual({ origin: 'unknown', unavailable: { reason: 'notSignedIn' } })

  const snap = service.snapshot({ agent: 'antigravity' })
  expect(snap).toEqual({ origin: 'unknown', unavailable: { reason: 'notSignedIn' } })

  // Direct probeFailed with notSignedIn marks the fingerprint due so re-login refreshes immediately.
  store.recordSuccess(fp, 'antigravity', makeSuccess(['gemini-reloaded']), 'discovery')
  expect(store.probeDue(fp)).toBe(false)
  store.probeFailed(
    fp,
    'antigravity',
    new AgentModelCatalogUnavailableError({ reason: 'notSignedIn' })
  )
  store.clearAgentUnavailable('antigravity', 'notSignedIn')
  expect(store.probeDue(fp)).toBe(true)
})

it('reuses the same account-level cache across different workspacePath values without polluting the key', async () => {
  const { store, service, probeRun } = createAntigravityHarness({
    runProbe: async () => makeSuccess(['gemini-account-wide'])
  })

  const first = await service.read({
    agent: 'antigravity',
    workspacePath: '/workspace/project-alpha',
    waitForListing: true
  })
  expect(first.origin).toBe('probe')
  if (first.origin !== 'unknown') {
    expect(first.models.map((m) => m.id)).toEqual(['gemini-account-wide'])
  }
  expect(probeRun).toHaveBeenCalledTimes(1)

  const second = await service.read({
    agent: 'antigravity',
    workspacePath: '/workspace/project-beta',
    waitForListing: false
  })
  expect(second.origin).toBe('probe')
  if (second.origin !== 'unknown') {
    expect(second.models.map((m) => m.id)).toEqual(['gemini-account-wide'])
  }
  expect(second.listingInProgress).toBeUndefined()
  expect(probeRun).toHaveBeenCalledTimes(1)

  // Ensure the entry is stored under the pure account fingerprint with no folder suffix.
  expect(
    store.trustedCachedObservation(accountFingerprint(ACCOUNT_A))?.models.map((m) => m.id)
  ).toEqual(['gemini-account-wide'])
  const folderPollutedKey = agentModelCatalogFingerprint({
    agent: 'antigravity',
    accountHome: ACCOUNT_A,
    wslDistro: null,
    folder: '/workspace/project-alpha'
  })
  expect(store.get(folderPollutedKey)).toBeNull()
})

it('treats entries within 24h TTL as fresh and triggers silent background refresh once 24h expires', async () => {
  let clock = 10_000
  let probeCount = 0
  const gate = Promise.withResolvers<AgentModelCatalogSuccess>()
  const { service, probeRun } = createAntigravityHarness({
    now: () => clock,
    runProbe: async () => {
      probeCount += 1
      return probeCount === 1 ? makeSuccess(['gemini-day1']) : gate.promise
    }
  })

  const day1 = await service.read({ agent: 'antigravity', waitForListing: true })
  expect(day1.origin).toBe('probe')
  expect(probeRun).toHaveBeenCalledTimes(1)

  // 23h59m 后仍命中新鲜缓存，不发起新探测
  clock += AGENT_MODEL_CATALOG_MAX_AGE_MS - 1_000
  const stillFresh = await service.read({ agent: 'antigravity', waitForListing: false })
  expect(stillFresh.origin).toBe('probe')
  expect(stillFresh.listingInProgress).toBeUndefined()
  expect(probeRun).toHaveBeenCalledTimes(1)

  // 满 24h 后立即秒出旧缓存，同时后台静默刷新
  clock += 1_000
  const staleInstant = await service.read({ agent: 'antigravity', waitForListing: false })
  expect(staleInstant.origin).toBe('probe')
  if (staleInstant.origin !== 'unknown') {
    expect(staleInstant.models.map((m) => m.id)).toEqual(['gemini-day1'])
  }
  expect(staleInstant.listingInProgress).toBe(true)
  await vi.waitFor(() => {
    expect(probeRun).toHaveBeenCalledTimes(2)
  })

  gate.resolve(makeSuccess(['gemini-day2']))
  const refreshed = await service.read({ agent: 'antigravity', waitForListing: true })
  expect(refreshed.origin).toBe('probe')
  if (refreshed.origin !== 'unknown') {
    expect(refreshed.models.map((m) => m.id)).toEqual(['gemini-day2'])
  }
})
