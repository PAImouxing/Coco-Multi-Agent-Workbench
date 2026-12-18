import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { AgentSessionAccountHome } from '../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import type { AgentSessionModelOption } from '../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { agentModelCatalogEntry } from './agent-model-catalog-entry'
import { agentModelCatalogFingerprint } from './agent-model-catalog-fingerprint'
import { classifyPrewarmTier, selectPrewarmAgents } from './agent-model-catalog-prewarm'
import { createAgentModelCatalogService } from './agent-model-catalog-service'
import {
  AgentModelCatalogStore,
  type AgentModelCatalogProbe,
  type AgentModelCatalogSuccess
} from './agent-model-catalog-store'

const makeHome = (agent: string, suffix = 'default'): AgentSessionAccountHome => ({
  variable: `${agent.toUpperCase()}_HOME`,
  path: `/accounts/${agent}-${suffix}`
})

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

function makeProbe(
  runImpl: (
    home: AgentSessionAccountHome,
    signal?: AbortSignal
  ) => Promise<AgentModelCatalogSuccess>
): { probe: AgentModelCatalogProbe; runSpy: ReturnType<typeof vi.fn> } {
  const runSpy = vi.fn(runImpl)
  const probe: AgentModelCatalogProbe = Object.assign(
    async (home: AgentSessionAccountHome, options?: { signal?: AbortSignal }) =>
      runSpy(home, options?.signal),
    {
      resolve: async (home: AgentSessionAccountHome) => ({
        identity: { home },
        run: async (signal?: AbortSignal) => runSpy(home, signal)
      })
    }
  )
  return { probe, runSpy }
}

describe('agent-model-catalog-prewarm', () => {
  it('lifts listsOnDemand on win32 into session-guarded tier while keeping linux blocked', () => {
    const store = new AgentModelCatalogStore()
    const { probe } = makeProbe(async () => makeSuccess(['m1']))
    const baseDeps = {
      store,
      probes: { codex: probe, antigravity: probe, kilo: probe },
      listsOnDemand: new Set(['antigravity']),
      listsInChatFolder: new Set(['kilo'])
    }

    expect(classifyPrewarmTier({ ...baseDeps, platform: 'win32' }, 'codex')).toBe('lightweight')
    expect(classifyPrewarmTier({ ...baseDeps, platform: 'win32' }, 'antigravity')).toBe(
      'session-guarded'
    )
    expect(classifyPrewarmTier({ ...baseDeps, platform: 'win32' }, 'kilo')).toBe('blocked')
    expect(classifyPrewarmTier({ ...baseDeps, platform: 'linux' }, 'antigravity')).toBe('blocked')

    const ordered = selectPrewarmAgents({ ...baseDeps, platform: 'win32' }, [
      'antigravity',
      'kilo',
      'codex'
    ])
    expect(ordered).toEqual([
      { agent: 'codex', tier: 'lightweight' },
      { agent: 'antigravity', tier: 'session-guarded' }
    ])
  })

  it('spawns zero probes on a clean Windows machine with no detected CLIs and no history', async () => {
    const store = new AgentModelCatalogStore()
    const codex = makeProbe(async () => makeSuccess(['gpt-5.4']))
    const agy = makeProbe(async () => makeSuccess(['gemini-3-pro']))
    const service = createAgentModelCatalogService({
      store,
      platform: 'win32',
      getConversation: () => undefined,
      getRecord: () => undefined,
      drivesRecord: () => true,
      resolveAccountHome: async (agent) => makeHome(agent),
      recordWorkspacePath: async () => null,
      workspaceMayOverrideDefaultModel: async () => false,
      listInstalledAgents: () => [],
      hasChatRecords: () => false,
      listsOnDemand: new Set(['antigravity']),
      hasLocalPrewarmCredential: async () => true,
      probes: { codex: codex.probe, antigravity: agy.probe }
    })
    onTestFinished(() => service.stop())

    await service.prewarm()
    expect(codex.runSpy).not.toHaveBeenCalled()
    expect(agy.runSpy).not.toHaveBeenCalled()
  })

  it('prewarms detected installed agents on clean Windows and blocks session-guarded agents without local credentials', async () => {
    const store = new AgentModelCatalogStore({ now: () => 2_000 })
    const codex = makeProbe(async () => makeSuccess(['gpt-5.4']))
    const agy = makeProbe(async () => makeSuccess(['gemini-3-pro']))
    const copilot = makeProbe(async () => makeSuccess(['gpt-4.1']))
    const hasLocalPrewarmCredential = vi.fn(async (agent: string) => agent === 'antigravity')

    const service = createAgentModelCatalogService({
      store,
      platform: 'win32',
      getConversation: () => undefined,
      getRecord: () => undefined,
      drivesRecord: () => true,
      resolveAccountHome: async (agent) => makeHome(agent),
      recordWorkspacePath: async () => null,
      workspaceMayOverrideDefaultModel: async () => false,
      hasChatRecords: () => false,
      listsOnDemand: new Set(['antigravity', 'copilot']),
      hasLocalPrewarmCredential,
      probes: { codex: codex.probe, antigravity: agy.probe, copilot: copilot.probe }
    })
    onTestFinished(() => service.stop())

    await service.prewarm(['codex', 'antigravity', 'copilot'])

    expect(codex.runSpy).toHaveBeenCalledTimes(1)
    expect(agy.runSpy).toHaveBeenCalledTimes(1)
    expect(copilot.runSpy).not.toHaveBeenCalled()
    expect(hasLocalPrewarmCredential).toHaveBeenCalledWith('antigravity', makeHome('antigravity'))
    expect(hasLocalPrewarmCredential).toHaveBeenCalledWith('copilot', makeHome('copilot'))

    // Trusted cached observation serves immediately without waiting or reverting to unknown.
    const cachedCodex = await service.read({ agent: 'codex' })
    expect(cachedCodex.origin).toBe('probe')
    expect('models' in cachedCodex ? cachedCodex.models.map((m) => m.id) : []).toEqual(['gpt-5.4'])

    const cachedAgy = await service.read({ agent: 'antigravity' })
    expect(cachedAgy.origin).toBe('probe')
    expect('models' in cachedAgy ? cachedAgy.models.map((m) => m.id) : []).toEqual(['gemini-3-pro'])
  })

  it('skips redundant prewarm probes when a fresh trusted cache already exists', async () => {
    const now = 5_000
    const store = new AgentModelCatalogStore({ now: () => now })
    const home = makeHome('codex')
    const codex = makeProbe(async () => makeSuccess(['gpt-5.4']))
    const service = createAgentModelCatalogService({
      store,
      platform: 'win32',
      getConversation: () => undefined,
      getRecord: () => undefined,
      drivesRecord: () => true,
      resolveAccountHome: async () => home,
      recordWorkspacePath: async () => null,
      workspaceMayOverrideDefaultModel: async () => false,
      probes: { codex: codex.probe }
    })
    onTestFinished(() => service.stop())

    await service.prewarm(['codex'])
    expect(codex.runSpy).toHaveBeenCalledTimes(1)

    // Second prewarm immediately sees the fresh trusted cache and does not respawn the probe.
    await service.prewarm(['codex'])
    expect(codex.runSpy).toHaveBeenCalledTimes(1)
  })

  it('keeps hydrated trusted cache usable when an offline background refresh fails', async () => {
    const now = 5_000
    const store = new AgentModelCatalogStore({ now: () => now })
    const home = makeHome('codex')
    const fp = agentModelCatalogFingerprint({ agent: 'codex', accountHome: home, wslDistro: null })
    const hydrated = agentModelCatalogEntry(
      'codex',
      fp,
      { models: makeModels(['gpt-5.4']), origin: 'probe', at: now - 1_000, complete: true },
      null,
      null
    )
    expect(hydrated).not.toBeNull()
    await store.attachPersistence({
      load: async () => (hydrated ? [hydrated] : []),
      save: () => {},
      flush: async () => {}
    })

    const codex = makeProbe(async () => {
      throw new Error('network offline')
    })
    const service = createAgentModelCatalogService({
      store,
      platform: 'win32',
      getConversation: () => undefined,
      getRecord: () => undefined,
      drivesRecord: () => true,
      resolveAccountHome: async () => home,
      recordWorkspacePath: async () => null,
      workspaceMayOverrideDefaultModel: async () => false,
      probes: { codex: codex.probe }
    })
    onTestFinished(() => service.stop())

    const first = await service.read({ agent: 'codex' })
    expect('models' in first ? first.models.map((m) => m.id) : []).toEqual(['gpt-5.4'])

    await service.prewarm(['codex'])
    const afterOffline = await service.read({ agent: 'codex' })
    expect('models' in afterOffline ? afterOffline.models.map((m) => m.id) : []).toEqual([
      'gpt-5.4'
    ])
  })

  it('immediately yields queued prewarm when a user chat starts for that agent', async () => {
    const store = new AgentModelCatalogStore({ now: () => 1_000 })
    const gate = Promise.withResolvers<AgentModelCatalogSuccess>()
    const first = makeProbe(async () => gate.promise)
    const second = makeProbe(async () => gate.promise)
    const third = makeProbe(async () => makeSuccess(['should-not-run']))

    const service = createAgentModelCatalogService({
      store,
      platform: 'win32',
      getConversation: () => undefined,
      getRecord: () => undefined,
      drivesRecord: () => true,
      resolveAccountHome: async (agent) => makeHome(agent),
      recordWorkspacePath: async () => null,
      workspaceMayOverrideDefaultModel: async () => false,
      probes: { a1: first.probe, a2: second.probe, a3: third.probe }
    })
    onTestFinished(() => service.stop())

    const prewarmTask = service.prewarm(['a1', 'a2', 'a3'])
    await vi.waitFor(() => {
      expect(first.runSpy).toHaveBeenCalledTimes(1)
      expect(second.runSpy).toHaveBeenCalledTimes(1)
    })

    // User starts a real chat on `a3` before the bounded queue reaches it.
    service.yieldPrewarm('a3')
    gate.resolve(makeSuccess(['m1']))
    await prewarmTask

    expect(third.runSpy).not.toHaveBeenCalled()
  })

  it('rejects late prewarm results after account switch retires the agent scope', async () => {
    const store = new AgentModelCatalogStore({ now: () => 1_000 })
    let currentHome = makeHome('antigravity', 'account-a')
    const accountAGate = Promise.withResolvers<AgentModelCatalogSuccess>()
    const agy = makeProbe(async (home) => {
      if ('path' in home && home.path.endsWith('account-a')) {
        return accountAGate.promise
      }
      return makeSuccess(['account-b-model'])
    })

    const service = createAgentModelCatalogService({
      store,
      platform: 'win32',
      getConversation: () => undefined,
      getRecord: () => undefined,
      drivesRecord: () => true,
      resolveAccountHome: async () => currentHome,
      recordWorkspacePath: async () => null,
      workspaceMayOverrideDefaultModel: async () => false,
      listsOnDemand: new Set(['antigravity']),
      hasLocalPrewarmCredential: async () => true,
      probes: { antigravity: agy.probe }
    })
    onTestFinished(() => service.stop())

    const prewarmA = service.prewarm(['antigravity'])
    await vi.waitFor(() => expect(agy.runSpy).toHaveBeenCalledTimes(1))

    // Account switches to B and retires old listings before A resolves.
    currentHome = makeHome('antigravity', 'account-b')
    store.expireAgent('antigravity')

    accountAGate.resolve(makeSuccess(['stale-account-a-model']))
    await prewarmA

    const fpA = agentModelCatalogFingerprint({
      agent: 'antigravity',
      accountHome: makeHome('antigravity', 'account-a'),
      wslDistro: null
    })
    expect(store.trustedCachedObservation(fpA)).toBeNull()

    await service.prewarm(['antigravity'])
    const currentResult = await service.read({ agent: 'antigravity' })
    expect('models' in currentResult ? currentResult.models.map((m) => m.id) : []).toEqual([
      'account-b-model'
    ])
  })

  it('classifies sessionProbes agents (e.g. auggie) as session-guarded instead of lightweight', () => {
    const auggie = makeProbe(async () => makeSuccess(['auggie-1']))
    expect(
      classifyPrewarmTier(
        {
          probes: { auggie: auggie.probe },
          sessionProbes: new Set(['auggie']),
          platform: 'win32'
        },
        'auggie'
      )
    ).toBe('session-guarded')
  })

  it('aborts an already-admitted background prewarm probe immediately when yieldPrewarm fires', async () => {
    const store = new AgentModelCatalogStore({ now: () => 1_000 })
    let observedSignal: AbortSignal | undefined
    const probeGate = Promise.withResolvers<AgentModelCatalogSuccess>()
    const slow = makeProbe(async (_home, signal) => {
      observedSignal = signal
      return new Promise<AgentModelCatalogSuccess>((resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        void probeGate.promise.then(resolve, reject)
      })
    })

    const service = createAgentModelCatalogService({
      store,
      platform: 'win32',
      getConversation: () => undefined,
      getRecord: () => undefined,
      drivesRecord: () => true,
      resolveAccountHome: async () => makeHome('codex'),
      recordWorkspacePath: async () => null,
      workspaceMayOverrideDefaultModel: async () => false,
      probes: { codex: slow.probe }
    })
    onTestFinished(() => service.stop())

    const prewarmTask = service.prewarm(['codex'])
    await vi.waitFor(() => {
      expect(slow.runSpy).toHaveBeenCalledTimes(1)
      expect(observedSignal).toBeDefined()
    })
    expect(observedSignal?.aborted).toBe(false)

    // User starts a chat while the probe is already admitted and running.
    service.yieldPrewarm('codex')
    await vi.waitFor(() => {
      expect(observedSignal?.aborted).toBe(true)
    })
    await prewarmTask
  })

  it('refuses probing account B if account switches during async credential check for account A', async () => {
    const store = new AgentModelCatalogStore({ now: () => 1_000 })
    let currentHome = makeHome('antigravity', 'account-a')
    const credGate = Promise.withResolvers<boolean>()
    const checkedHomes: string[] = []
    const agy = makeProbe(async () => makeSuccess(['should-not-run']))

    const service = createAgentModelCatalogService({
      store,
      platform: 'win32',
      getConversation: () => undefined,
      getRecord: () => undefined,
      drivesRecord: () => true,
      resolveAccountHome: async () => currentHome,
      recordWorkspacePath: async () => null,
      workspaceMayOverrideDefaultModel: async () => false,
      listsOnDemand: new Set(['antigravity']),
      hasLocalPrewarmCredential: async (_agent, home) => {
        checkedHomes.push('path' in home ? home.path : 'unknown')
        return credGate.promise
      },
      probes: { antigravity: agy.probe }
    })
    onTestFinished(() => service.stop())

    const prewarmTask = service.prewarm(['antigravity'])
    await vi.waitFor(() => {
      expect(checkedHomes).toEqual(['/accounts/antigravity-account-a'])
    })

    // User switches to account B BEFORE account A's credential check resolves.
    currentHome = makeHome('antigravity', 'account-b')
    store.expireAgent('antigravity')
    credGate.resolve(true)
    await prewarmTask

    expect(agy.runSpy).not.toHaveBeenCalled()
  })
})
