// @vitest-environment happy-dom
import { createElement } from 'react'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelCatalogParams } from '../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-params'
import type { AgentSessionModelCatalogResult } from '../../../../shared/agent-session/agent-session-wire'
import { CocoComposerModelMenu } from '@/components/coco-codex-shell/CocoOrchestratorModelRow'

const callStructuredAgentSessionMock = vi.fn()

vi.mock('@/runtime/native-chat/session-ownership/structured-agent-session-owner', () => ({
  structuredAgentSessionTargetForHost: () => ({ kind: 'local' })
}))

vi.mock('@/runtime/native-chat/requests/structured-agent-session-call', () => ({
  callStructuredAgentSession: (...args: unknown[]) => callStructuredAgentSessionMock(...args)
}))

const agyLoginListeners = new Set<() => void>()
let mockAgyLoginSnapshot:
  | { kind: 'unknown' }
  | { kind: 'known'; state: { revision: number; login: string } } = {
  kind: 'unknown'
}

vi.mock('@/runtime/provider-accounts/sign-in/agy-login-revision-store', () => ({
  agyLoginRevisions: {
    read: () => mockAgyLoginSnapshot,
    observe: () => () => {},
    subscribe: (listener: () => void) => {
      agyLoginListeners.add(listener)
      return () => {
        agyLoginListeners.delete(listener)
      }
    }
  }
}))

import {
  getCachedAgentModelCatalog,
  getCachedAgentModelUnavailable,
  invalidateAgentModelCatalogForAgent,
  isUnsupportedRelistError,
  prewarmVisibleAgentCatalogs,
  resetAgentModelCatalogCacheForTests,
  useTeamAgentModelCatalog
} from './useTeamAgentModelCatalog'

describe('useTeamAgentModelCatalog contract & discovery invariants', () => {
  afterEach(() => {
    resetAgentModelCatalogCacheForTests()
    callStructuredAgentSessionMock.mockReset()
    agyLoginListeners.clear()
    mockAgyLoginSnapshot = { kind: 'unknown' }
    Reflect.deleteProperty(window, 'api')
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

  it('P1-3：Antigravity 先发非等待快读秒出持久化缓存，同时后台 waitForListing 静默刷新覆盖', async () => {
    let resolveWait!: (val: AgentSessionModelCatalogResult) => void
    callStructuredAgentSessionMock.mockImplementation(
      (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        if (!params.waitForListing && !params.savedOnly) {
          return Promise.resolve<AgentSessionModelCatalogResult>({
            origin: 'probe',
            fetchedAt: Date.now() - 5000,
            models: [{ id: 'gemini-4-neon', label: 'Gemini 4 Neon', isDefault: true, efforts: [] }]
          })
        }
        return new Promise<AgentSessionModelCatalogResult>((resolve) => {
          resolveWait = resolve
        })
      }
    )

    const { result } = renderHook(() => useTeamAgentModelCatalog(['antigravity'], true, 'wt-agy'))

    // 慢探测尚未结束时，快路径已秒出持久化缓存模型
    await waitFor(() => {
      expect(result.current.discoveredByAgent.antigravity).toEqual([
        { id: 'gemini-4-neon', label: 'Gemini 4 Neon' }
      ])
    })
    expect(callStructuredAgentSessionMock).toHaveBeenCalledWith(
      { kind: 'local' },
      'agentSession.modelCatalog',
      { agent: 'antigravity', worktree: 'wt-agy' }
    )
    expect(callStructuredAgentSessionMock).toHaveBeenCalledWith(
      { kind: 'local' },
      'agentSession.modelCatalog',
      { agent: 'antigravity', worktree: 'wt-agy', waitForListing: true }
    )

    // 后台刷新完成后静默覆盖为最新列表
    await act(async () => {
      resolveWait({
        origin: 'probe',
        fetchedAt: Date.now(),
        models: [
          { id: 'gemini-4-neon', label: 'Gemini 4 Neon', isDefault: true, efforts: [] },
          { id: 'Orchestrator (Neon)', label: 'Orchestrator (Neon)', isDefault: false, efforts: [] }
        ]
      })
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.discoveredByAgent.antigravity).toHaveLength(2)
    })
  })

  it('P1-4：Antigravity 换账号失效旧缓存并丢弃迟到响应；鉴权失败清空旧模型且菜单阻断旧选项', async () => {
    let selectedElsewhereCb: ((change: unknown) => void) | null = null
    Object.assign(window, {
      api: {
        antigravityAccounts: {
          onSelectedElsewhere: (cb: (change: unknown) => void) => {
            selectedElsewhereCb = cb
            return () => {
              selectedElsewhereCb = null
            }
          }
        }
      }
    })

    let accountStage: 'A' | 'B' | 'signed-out' = 'A'
    let resolveSlowAccountA: ((val: AgentSessionModelCatalogResult) => void) | null = null
    callStructuredAgentSessionMock.mockImplementation(
      (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        if (!params.waitForListing) {
          return Promise.resolve<AgentSessionModelCatalogResult>({ origin: 'unknown' })
        }
        if (accountStage === 'A') {
          return Promise.resolve<AgentSessionModelCatalogResult>({
            origin: 'probe',
            fetchedAt: Date.now(),
            models: [{ id: 'model-from-A', label: 'Model A', isDefault: true, efforts: [] }]
          })
        }
        if (accountStage === 'B') {
          return Promise.resolve<AgentSessionModelCatalogResult>({
            origin: 'probe',
            fetchedAt: Date.now(),
            models: [{ id: 'model-from-B', label: 'Model B', isDefault: true, efforts: [] }]
          })
        }
        return Promise.resolve<AgentSessionModelCatalogResult>({
          origin: 'unknown',
          unavailable: { reason: 'notSignedIn' }
        })
      }
    )

    const { result } = renderHook(() =>
      useTeamAgentModelCatalog(['antigravity'], true, 'wt-agy-sw')
    )
    await waitFor(() => {
      expect(result.current.discoveredByAgent.antigravity).toEqual([
        { id: 'model-from-A', label: 'Model A' }
      ])
    })

    // 模拟一次在途旧请求在切换账号前启动，切到账号 B 后迟到返回，绝不可覆盖 B
    callStructuredAgentSessionMock.mockImplementationOnce(
      () =>
        new Promise<AgentSessionModelCatalogResult>((resolve) => {
          resolveSlowAccountA = resolve
        })
    )
    const staleRefresh = result.current.refreshAgents(['antigravity'])
    accountStage = 'B'
    await act(async () => {
      selectedElsewhereCb?.({ accountId: 'acct-B' })
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.discoveredByAgent.antigravity).toEqual([
        { id: 'model-from-B', label: 'Model B' }
      ])
    })
    await act(async () => {
      resolveSlowAccountA?.({
        origin: 'probe',
        fetchedAt: Date.now(),
        models: [{ id: 'stale-A', label: 'Stale A', isDefault: true, efforts: [] }]
      })
      await staleRefresh
    })
    expect(result.current.discoveredByAgent.antigravity).toEqual([
      { id: 'model-from-B', label: 'Model B' }
    ])

    // 鉴权失败（notSignedIn）时必须立即清空旧模型而非保留 B
    accountStage = 'signed-out'
    await act(async () => {
      await result.current.refreshAgents(['antigravity'])
    })
    expect(result.current.unavailableByAgent.antigravity).toEqual({ reason: 'notSignedIn' })
    expect(result.current.discoveredByAgent.antigravity).toBeUndefined()
    expect(result.current.catalogByAgent.antigravity).toBeUndefined()

    // 登录修订变化也会触发失效并重拉
    invalidateAgentModelCatalogForAgent('antigravity')
    mockAgyLoginSnapshot = { kind: 'known', state: { revision: 1, login: 's1:1' } }
    act(() => {
      for (const listener of agyLoginListeners) {
        listener()
      }
    })

    // 菜单组件在 catalogUnavailable 存在时，即使传入旧模型数组也不渲染为可选
    render(
      createElement(CocoComposerModelMenu, {
        menuRef: { current: null },
        style: {},
        currentAgent: {
          id: 'antigravity',
          name: 'Antigravity',
          kind: 'cli',
          iconKind: 'antigravity',
          badgeText: 'CLI',
          commandOrUrl: 'agy',
          description: '',
          builtIn: true,
          defaultModel: '__cli_default__'
        },
        currentModelId: 'model-from-B',
        modelOptions: [{ id: 'model-from-B', label: 'Model B' }],
        loadingModels: false,
        isStructuredAgent: true,
        catalogUnavailable: { reason: 'notSignedIn' },
        onSelectModel: vi.fn(),
        onClose: vi.fn()
      })
    )
    expect(screen.queryByText('Model B')).toBeNull()
    expect(screen.getByText(/登录|鉴权|未登录|不可用/)).toBeTruthy()
  })

  it('ignores a late same-generation fast-path cache read after live refresh settles as notSignedIn', async () => {
    let resolveFastRead: ((val: AgentSessionModelCatalogResult) => void) | null = null
    let resolveLiveRefresh: ((val: AgentSessionModelCatalogResult) => void) | null = null
    callStructuredAgentSessionMock.mockImplementation(
      (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        return new Promise<AgentSessionModelCatalogResult>((resolve) => {
          if (params.waitForListing) {
            resolveLiveRefresh = resolve
          } else {
            resolveFastRead = resolve
          }
        })
      }
    )

    const { result } = renderHook(() =>
      useTeamAgentModelCatalog(['antigravity'], true, 'wt-agy-same-gen-race')
    )
    await waitFor(() => {
      expect(resolveFastRead).not.toBeNull()
      expect(resolveLiveRefresh).not.toBeNull()
    })

    // 后台刷新先返回 notSignedIn，清掉缓存并写入 unavailable
    await act(async () => {
      resolveLiveRefresh?.({ origin: 'unknown', unavailable: { reason: 'notSignedIn' } })
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.unavailableByAgent.antigravity).toEqual({ reason: 'notSignedIn' })
    })
    expect(result.current.discoveredByAgent.antigravity).toBeUndefined()

    // 同代次缓存快读因乱序晚到，绝不可删掉 unavailable 或写回旧模型
    await act(async () => {
      resolveFastRead?.({
        origin: 'probe',
        fetchedAt: Date.now() - 60_000,
        models: [
          { id: 'stale-fast-model', label: 'Stale Fast Model', isDefault: true, efforts: [] }
        ]
      })
      await Promise.resolve()
    })
    expect(result.current.unavailableByAgent.antigravity).toEqual({ reason: 'notSignedIn' })
    expect(getCachedAgentModelUnavailable('antigravity', 'wt-agy-same-gen-race')).toEqual({
      reason: 'notSignedIn'
    })
    expect(result.current.discoveredByAgent.antigravity).toBeUndefined()
    expect(result.current.catalogByAgent.antigravity).toBeUndefined()
  })

  it('keeps cached models visible without reverting to detecting text while refreshing in background', () => {
    const baseAgent = {
      id: 'codex',
      name: 'Codex',
      kind: 'cli' as const,
      iconKind: 'codex' as const,
      badgeText: 'CLI',
      commandOrUrl: 'codex',
      description: '',
      builtIn: true,
      defaultModel: '__cli_default__'
    }

    const { rerender } = render(
      createElement(CocoComposerModelMenu, {
        menuRef: { current: null },
        style: {},
        currentAgent: baseAgent,
        currentModelId: 'gpt-5.4',
        modelOptions: [{ id: 'gpt-5.4', label: 'GPT-5.4' }],
        loadingModels: true,
        isStructuredAgent: true,
        catalogUnavailable: null,
        onRefreshModels: vi.fn(),
        onSelectModel: vi.fn(),
        onClose: vi.fn()
      })
    )
    expect(screen.queryByText(/检测中/)).toBeNull()
    expect(screen.getByText('GPT-5.4')).toBeTruthy()

    rerender(
      createElement(CocoComposerModelMenu, {
        menuRef: { current: null },
        style: {},
        currentAgent: baseAgent,
        currentModelId: '__cli_default__',
        modelOptions: [],
        loadingModels: true,
        isStructuredAgent: true,
        catalogUnavailable: null,
        onRefreshModels: vi.fn(),
        onSelectModel: vi.fn(),
        onClose: vi.fn()
      })
    )
    expect(screen.getByText(/检测中/)).toBeTruthy()
  })

  it('prewarms detected agents with bounded concurrency and rejects stale responses after account invalidation', async () => {
    let resolveSlowCodex: ((val: AgentSessionModelCatalogResult) => void) | null = null
    const seenCalls: Record<string, unknown>[] = []
    callStructuredAgentSessionMock.mockImplementation(
      (_target: unknown, _method: string, params: Record<string, unknown>) => {
        ModelCatalogParams.parse(params)
        seenCalls.push(params)
        if (params.agent === 'codex') {
          return new Promise<AgentSessionModelCatalogResult>((resolve) => {
            resolveSlowCodex = resolve
          })
        }
        return Promise.resolve({
          origin: 'probe',
          fetchedAt: Date.now(),
          models: [
            {
              id: `${String(params.agent)}-m1`,
              label: `${String(params.agent)} M1`,
              isDefault: true,
              efforts: []
            }
          ]
        })
      }
    )

    const prewarmPromise = prewarmVisibleAgentCatalogs(['codex', 'claude'])
    await waitFor(() => {
      expect(resolveSlowCodex).not.toBeNull()
      expect(getCachedAgentModelCatalog('claude')?.models.map((m) => m.id)).toEqual(['claude-m1'])
    })

    // P1 guard: renderer auto-prewarm must ONLY hydrate saved caches (savedOnly: true), never bypass main-process prewarm guards with waitForListing: true.
    expect(seenCalls.length).toBeGreaterThanOrEqual(2)
    for (const callParams of seenCalls) {
      expect(callParams.savedOnly).toBe(true)
      expect(callParams.waitForListing).toBeUndefined()
    }

    // Invalidate codex mid-flight (account switch); late response must not pollute cache.
    invalidateAgentModelCatalogForAgent('codex')
    await act(async () => {
      resolveSlowCodex?.({
        origin: 'probe',
        fetchedAt: Date.now(),
        models: [{ id: 'stale-codex-model', label: 'Stale Codex', isDefault: true, efforts: [] }]
      })
      await prewarmPromise
    })
    expect(getCachedAgentModelCatalog('codex')).toBeUndefined()
  })
})
