// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelCatalogParams } from '../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-params'
import type { AgentSessionModelCatalogResult } from '../../../../shared/agent-session/agent-session-wire'

const callStructuredAgentSessionMock = vi.fn()

vi.mock('@/runtime/native-chat/session-ownership/structured-agent-session-owner', () => ({
  structuredAgentSessionTargetForHost: () => ({ kind: 'local' })
}))

vi.mock('@/runtime/native-chat/requests/structured-agent-session-call', () => ({
  callStructuredAgentSession: (...args: unknown[]) => callStructuredAgentSessionMock(...args)
}))

import {
  getCachedAgentModelUnavailable,
  isUnsupportedRelistError,
  resetAgentModelCatalogCacheForTests,
  useTeamAgentModelCatalog
} from './useTeamAgentModelCatalog'

describe('useTeamAgentModelCatalog contract & discovery invariants', () => {
  afterEach(() => {
    resetAgentModelCatalogCacheForTests()
    callStructuredAgentSessionMock.mockReset()
  })

  it('sends strict ModelCatalogParams with `worktree` (never `cwd`) and discovers live models', async () => {
    callStructuredAgentSessionMock.mockImplementation(
      async (_target: unknown, method: string, params: Record<string, unknown>) => {
        expect(method).toBe('agentSession.modelCatalog')
        expect('cwd' in params).toBe(false)
        // Strictly validate against the real RPC Zod strictObject schema.
        ModelCatalogParams.parse(params)
        const result: AgentSessionModelCatalogResult = {
          origin: 'probe',
          fetchedAt: Date.now(),
          models: [
            {
              id: 'gpt-5.4',
              label: 'GPT-5.4',
              isDefault: true,
              defaultEffort: 'medium',
              efforts: [
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
                { value: 'xhigh', label: 'Extra high' }
              ]
            },
            {
              id: 'gpt-5.5-preview',
              label: 'GPT-5.5 Preview',
              isDefault: false,
              efforts: [{ value: 'high', label: 'High' }]
            }
          ]
        }
        return result
      }
    )

    const { result } = renderHook(() => useTeamAgentModelCatalog(['codex'], true, 'repo-1::D:/ws'))

    await waitFor(() => {
      expect(result.current.discoveredByAgent.codex).toEqual([
        { id: 'gpt-5.4', label: 'GPT-5.4' },
        { id: 'gpt-5.5-preview', label: 'GPT-5.5 Preview' }
      ])
    })

    expect(callStructuredAgentSessionMock).toHaveBeenCalledWith(
      { kind: 'local' },
      'agentSession.modelCatalog',
      { agent: 'codex', worktree: 'repo-1::D:/ws', waitForListing: true }
    )
  })

  it('never permanently locks transient listingInProgress or notSignedIn responses in negative cache', async () => {
    let phase: 'listing' | 'signed-out' | 'ready' = 'listing'
    callStructuredAgentSessionMock.mockImplementation(
      async (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        if (phase === 'listing') {
          return { origin: 'unknown', listingInProgress: true, waitExpired: true }
        }
        if (phase === 'signed-out') {
          return { origin: 'unknown', unavailable: { reason: 'notSignedIn' } }
        }
        return {
          origin: 'probe',
          fetchedAt: Date.now(),
          models: [{ id: 'gpt-5.4', label: 'GPT-5.4', isDefault: true, efforts: [] }]
        }
      }
    )

    const first = renderHook(() => useTeamAgentModelCatalog(['codex'], true, 'wt-1'))
    await waitFor(() => {
      expect(first.result.current.loadingAgents.size).toBe(0)
    })
    expect(first.result.current.discoveredByAgent.codex).toBeUndefined()
    first.unmount()

    phase = 'signed-out'
    const second = renderHook(() => useTeamAgentModelCatalog(['codex'], true, 'wt-1'))
    await waitFor(() => {
      expect(second.result.current.unavailableByAgent.codex).toEqual({ reason: 'notSignedIn' })
    })
    expect(getCachedAgentModelUnavailable('codex', 'wt-1')).toEqual({ reason: 'notSignedIn' })
    second.unmount()

    // Once signed in, the next active mount must retry instead of getting stuck in liveVerifiedKeys.
    phase = 'ready'
    const third = renderHook(() => useTeamAgentModelCatalog(['codex'], true, 'wt-1'))
    await waitFor(() => {
      expect(third.result.current.discoveredByAgent.codex).toEqual([
        { id: 'gpt-5.4', label: 'GPT-5.4' }
      ])
    })
    expect(third.result.current.unavailableByAgent.codex).toBeUndefined()
    expect(getCachedAgentModelUnavailable('codex', 'wt-1')).toBeUndefined()
  })

  it('supports manual relist refresh and degrades cleanly if an older host rejects `relist`', async () => {
    let callCount = 0
    callStructuredAgentSessionMock.mockImplementation(
      async (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        callCount += 1
        if (callCount === 1) {
          return {
            origin: 'probe',
            fetchedAt: Date.now(),
            models: [{ id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex', isDefault: true, efforts: [] }]
          }
        }
        if (params.relist === true) {
          throw new Error('Unknown key: relist')
        }
        return {
          origin: 'probe',
          fetchedAt: Date.now(),
          models: [
            { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex', isDefault: false, efforts: [] },
            { id: 'gpt-5.4-new', label: 'GPT-5.4 New', isDefault: true, efforts: [] }
          ]
        }
      }
    )

    const { result } = renderHook(() => useTeamAgentModelCatalog(['codex'], true, ''))
    await waitFor(() => {
      expect(result.current.discoveredByAgent.codex).toEqual([
        { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' }
      ])
    })

    await act(async () => {
      await result.current.refreshAgents(['codex'])
    })

    expect(result.current.discoveredByAgent.codex).toEqual([
      { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' },
      { id: 'gpt-5.4-new', label: 'GPT-5.4 New' }
    ])
  })

  it('prevents cross-workspace refresh pollution and out-of-order stale responses from overwriting newer refreshes', async () => {
    const resolvers = new Map<string, (val: AgentSessionModelCatalogResult) => void>()
    let reqId = 0
    callStructuredAgentSessionMock.mockImplementation(
      (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        const tag = `${String(params.worktree ?? '')}:${params.relist === true ? 'relist' : 'normal'}:${++reqId}`
        return new Promise<AgentSessionModelCatalogResult>((resolve) => {
          resolvers.set(tag, resolve)
        })
      }
    )

    // 1. Out-of-order refresh vs initial request in same workspace: newer forceRelist must win.
    const sameScope = renderHook(() => useTeamAgentModelCatalog(['codex'], true, 'wt-order'))
    let relistOutcome: { ok: boolean } | undefined
    const relistPromise = act(async () => {
      relistOutcome = await sameScope.result.current.refreshAgents(['codex'])
    })

    const initialKey = Array.from(resolvers.keys()).find((k) => k.startsWith('wt-order:normal:'))!
    const relistKey = Array.from(resolvers.keys()).find((k) => k.startsWith('wt-order:relist:'))!
    resolvers.get(relistKey)!({
      origin: 'probe',
      fetchedAt: Date.now(),
      models: [{ id: 'gpt-new', label: 'GPT New', isDefault: true, efforts: [] }]
    })
    await relistPromise
    expect(relistOutcome?.ok).toBe(true)
    expect(sameScope.result.current.discoveredByAgent.codex).toEqual([
      { id: 'gpt-new', label: 'GPT New' }
    ])

    // Older initial request arrives LATE and must NOT overwrite newer cache.
    await act(async () => {
      resolvers.get(initialKey)!({
        origin: 'probe',
        fetchedAt: Date.now() - 10_000,
        models: [{ id: 'gpt-stale', label: 'GPT Stale', isDefault: true, efforts: [] }]
      })
      await Promise.resolve()
    })
    expect(sameScope.result.current.discoveredByAgent.codex).toEqual([
      { id: 'gpt-new', label: 'GPT New' }
    ])
    sameScope.unmount()

    // 2. Cross-workspace pollution: refresh started in wt-A must not overwrite state after switching to wt-B.
    resolvers.clear()
    const wsHook = renderHook(
      ({ scope }: { scope: string }) => useTeamAgentModelCatalog(['codex'], true, scope),
      { initialProps: { scope: 'wt-A' } }
    )
    const refreshA = wsHook.result.current.refreshAgents(['codex'])
    wsHook.rerender({ scope: 'wt-B' })

    const keyB = Array.from(resolvers.keys()).find((k) => k.startsWith('wt-B:'))!
    const keyARelist = Array.from(resolvers.keys()).find((k) => k.startsWith('wt-A:relist:'))!
    await act(async () => {
      resolvers.get(keyB)!({
        origin: 'probe',
        fetchedAt: Date.now(),
        models: [{ id: 'model-B', label: 'Model B', isDefault: true, efforts: [] }]
      })
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(wsHook.result.current.discoveredByAgent.codex).toEqual([
        { id: 'model-B', label: 'Model B' }
      ])
    })

    // Late completion of wt-A refresh must NOT pollute wt-B's rendered state.
    await act(async () => {
      resolvers.get(keyARelist)!({
        origin: 'probe',
        fetchedAt: Date.now(),
        models: [{ id: 'model-A', label: 'Model A', isDefault: true, efforts: [] }]
      })
      await refreshA
    })
    expect(wsHook.result.current.discoveredByAgent.codex).toEqual([
      { id: 'model-B', label: 'Model B' }
    ])
    wsHook.unmount()
  })

  it('does not treat network failures on relist as legacy host incompatibility and preserves unavailable state', async () => {
    let calls = 0
    callStructuredAgentSessionMock.mockImplementation(
      async (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        calls += 1
        if (calls === 1) {
          return { origin: 'unknown', unavailable: { reason: 'notSignedIn' } }
        }
        throw new Error('network timeout')
      }
    )

    const { result } = renderHook(() => useTeamAgentModelCatalog(['codex'], true, 'wt-net'))
    await waitFor(() => {
      expect(result.current.unavailableByAgent.codex).toEqual({ reason: 'notSignedIn' })
    })

    let outcome: { ok: boolean; error?: string } | undefined
    await act(async () => {
      outcome = await result.current.refreshAgents(['codex'])
    })
    expect(outcome?.ok).toBe(false)
    expect(calls).toBe(2)
    expect(result.current.unavailableByAgent.codex).toEqual({ reason: 'notSignedIn' })
  })

  it('keeps loading true while newer forceRelist is still pending after older request finishes, and strictly scopes relist fallback errors', async () => {
    // 1. Exact relist error classifier counterexamples.
    expect(isUnsupportedRelistError(new Error('Unknown key: relist'))).toBe(true)
    expect(isUnsupportedRelistError(new Error("Unrecognized key(s) in object: 'relist'"))).toBe(
      true
    )
    expect(isUnsupportedRelistError(new Error('network timeout'))).toBe(false)
    expect(isUnsupportedRelistError(new Error('relist network timeout'))).toBe(false)
    expect(isUnsupportedRelistError(new Error('Unknown key: worktree'))).toBe(false)

    // 2. Older request finishes BEFORE newer forceRelist -> loadingAgents must stay true until relist settles.
    const resolvers = new Map<string, (val: AgentSessionModelCatalogResult) => void>()
    let reqId = 0
    callStructuredAgentSessionMock.mockImplementation(
      (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        const tag = `${params.relist === true ? 'relist' : 'normal'}:${++reqId}`
        return new Promise<AgentSessionModelCatalogResult>((resolve) => {
          resolvers.set(tag, resolve)
        })
      }
    )

    const { result } = renderHook(() => useTeamAgentModelCatalog(['codex'], true, 'wt-load'))
    const relistPromise = result.current.refreshAgents(['codex'])
    expect(result.current.loadingAgents.has('codex')).toBe(true)

    const normalKey = Array.from(resolvers.keys()).find((k) => k.startsWith('normal:'))!
    const relistKey = Array.from(resolvers.keys()).find((k) => k.startsWith('relist:'))!
    await act(async () => {
      resolvers.get(normalKey)!({
        origin: 'probe',
        fetchedAt: Date.now(),
        models: [{ id: 'old-model', label: 'Old', isDefault: true, efforts: [] }]
      })
      await Promise.resolve()
    })
    // Relist is still in-flight, so loading MUST remain true!
    expect(result.current.loadingAgents.has('codex')).toBe(true)

    await act(async () => {
      resolvers.get(relistKey)!({
        origin: 'probe',
        fetchedAt: Date.now(),
        models: [{ id: 'fresh-model', label: 'Fresh', isDefault: true, efforts: [] }]
      })
      await relistPromise
    })
    expect(result.current.loadingAgents.has('codex')).toBe(false)
    expect(result.current.discoveredByAgent.codex).toEqual([{ id: 'fresh-model', label: 'Fresh' }])
  })
})
