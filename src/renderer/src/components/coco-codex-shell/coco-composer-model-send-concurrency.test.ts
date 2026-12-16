// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionOptionDescriptor } from '../../../../shared/native-chat/input/native-chat-session-options'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { useAppStore } from '@/store/index'
import { getAgentModelCatalogSnapshot } from '@/components/team-preset/team-agent-model-catalog-store'
import {
  resetAgentModelCatalogCacheForTests,
  seedAgentModelCatalogForTests
} from '@/components/team-preset/useTeamAgentModelCatalog'
import { BUILTIN_COCO_AGENTS, useCocoCodexShellStore } from './coco-codex-shell-store'
import { useSessionDrafts } from './coco-composer-session'
import { useCocoChatSend, validateSelectedModelForSend } from './use-coco-chat-send'
import { useCocoComposerModelOptions } from './use-coco-composer-fast-mode'

vi.mock('sonner', () => ({
  toast: {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn()
  }
}))

function createMockBridge(
  overrides: Partial<NativeChatEmbeddedBridge> = {}
): NativeChatEmbeddedBridge {
  return {
    tabId: 'tab-1',
    sessionId: 'native-sess-1',
    isWorking: false,
    canStop: false,
    canSend: true,
    canCompact: false,
    sendBlockedReason: null,
    contextUsage: null,
    optionSnapshot: [],
    send: vi.fn(async () => true),
    stop: vi.fn(),
    compact: vi.fn(async () => ({ ok: true, error: null })),
    setOption: vi.fn(async () => true),
    ...overrides
  }
}

describe('behavioral concurrency & send-time model lock invariants', () => {
  const initialShell = useCocoCodexShellStore.getState()
  const initialApp = useAppStore.getState()

  afterEach(() => {
    useCocoCodexShellStore.setState(initialShell)
    useAppStore.setState({
      activeWorktreeId: initialApp.activeWorktreeId,
      unifiedTabsByWorktree: initialApp.unifiedTabsByWorktree
    })
    useSessionDrafts.setState({})
    resetAgentModelCatalogCacheForTests()
    vi.clearAllMocks()
  })

  it('blocks send() if post-sync snapshot still fails to confirm locked model, and never backfills legacy session with global default', async () => {
    const codex = BUILTIN_COCO_AGENTS[1]!
    const draftKey = 'wt-1:sess-legacy:codex'
    useSessionDrafts.setState({
      [draftKey]: { text: 'hello world', files: [] }
    })

    // Legacy session without persisted modelId while global preference is gpt-5.4
    useCocoCodexShellStore.setState({
      activeSection: 'chat',
      activeAgentId: 'codex',
      activeSessionId: 'sess-legacy',
      selectedModelByAgent: { codex: 'gpt-5.4' },
      recentSessions: [
        {
          id: 'sess-legacy',
          title: 'Legacy',
          agentId: 'codex',
          worktreeId: 'wt-1',
          nativeTabId: 'tab-1',
          updatedAt: Date.now()
        }
      ]
    })
    useAppStore.setState({
      activeWorktreeId: 'wt-1',
      unifiedTabsByWorktree: {
        'wt-1': [
          {
            id: 'tab-1',
            entityId: 'native-sess-1',
            groupId: 'group-1',
            worktreeId: 'wt-1',
            contentType: 'agent-session',
            label: 'Codex',
            customLabel: null,
            color: null,
            sortOrder: 0,
            createdAt: 1,
            agentSessionAgent: 'codex'
          }
        ]
      }
    })

    // Bridge has unknown valueSource and setOption returns true WITHOUT updating snapshot -> postSync still requests syncModelId -> MUST block send!
    const sendSpy = vi.fn(async () => true)
    const setOptionSpy = vi.fn(async () => true)
    const unconfirmedSnapshot: SessionOptionDescriptor[] = [
      {
        id: 'model',
        label: 'Model',
        kind: {
          type: 'select',
          currentValue: 'gpt-5.3-codex',
          choices: [
            { value: 'gpt-5.4', label: 'GPT-5.4' },
            { value: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' }
          ]
        },
        valueSource: 'unknown',
        transport: 'agent-session',
        settable: true
      }
    ]
    const bridge = createMockBridge({
      optionSnapshot: unconfirmedSnapshot,
      send: sendSpy,
      setOption: setOptionSpy
    })

    const { result } = renderHook(() =>
      useCocoChatSend(
        {
          projectName: 'Coco',
          branchName: 'main',
          worktreeId: 'wt-1',
          workDir: 'D:/ws',
          embeddedBridge: bridge,
          onOpenTerminal: vi.fn(),
          onOpenDiff: vi.fn(),
          onOpenPreview: vi.fn(),
          onUserMessageSent: vi.fn(),
          onExecuteAgentPrompt: vi.fn()
        },
        codex,
        draftKey
      )
    )

    await act(async () => {
      await result.current()
    })

    expect(setOptionSpy).toHaveBeenCalledWith('model', 'gpt-5.4')
    // Must NEVER call send() when post-sync confirmation did not observe the locked model!
    expect(sendSpy).not.toHaveBeenCalled()
    // Draft must be preserved on block.
    expect(useSessionDrafts.getState()[draftKey]?.text).toBe('hello world')
    // Legacy session without trusted live report must NOT be wrongly backfilled with global default.
    const legacyAfter = useCocoCodexShellStore
      .getState()
      .recentSessions.find((s) => s.id === 'sess-legacy')
    expect(legacyAfter?.modelId).toBeUndefined()
  })

  it('prefers live choices over stale cached catalog on conflict and separates empty vs unknown catalog states', () => {
    const staleCatalog = {
      models: [
        { id: 'model-a', label: 'Model A', isDefault: true, efforts: [] },
        { id: 'model-b', label: 'Model B', isDefault: false, efforts: [] }
      ]
    }
    const liveOnlyB: SessionOptionDescriptor[] = [
      {
        id: 'model',
        label: 'Model',
        kind: {
          type: 'select',
          currentValue: 'model-b',
          choices: [{ value: 'model-b', label: 'Model B' }]
        },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true
      }
    ]
    // Live session only lists model-b; stale cache listing model-a must NOT allow model-a.
    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'model-a',
        catalog: staleCatalog,
        liveOptionSnapshot: liveOnlyB,
        hasActiveBridge: true
      }).ok
    ).toBe(false)

    // Unknown catalog vs confirmed empty catalog produce distinct messages.
    const unknownRes = validateSelectedModelForSend({
      agentName: 'Codex',
      dispatchMode: 'structured-chat',
      selectedModelId: 'model-a',
      catalog: null,
      catalogLoading: false,
      hasActiveBridge: false
    })
    const emptyRes = validateSelectedModelForSend({
      agentName: 'Codex',
      dispatchMode: 'structured-chat',
      selectedModelId: 'model-a',
      catalog: { models: [] },
      catalogLoading: false,
      hasActiveBridge: false
    })
    expect(unknownRes.ok).toBe(false)
    expect(emptyRes.ok).toBe(false)
    if (!unknownRes.ok && !emptyRes.ok) {
      expect(unknownRes.reason).not.toBe(emptyRes.reason)
    }
  })

  it('prevents out-of-order model/thinking/fastMode async replies in the same or switched session from overwriting newer choices', async () => {
    const codex = BUILTIN_COCO_AGENTS[1]!
    seedAgentModelCatalogForTests('codex', 'wt-1', {
      models: [
        {
          id: 'model-a',
          label: 'Model A',
          isDefault: true,
          efforts: [
            { value: 'low', label: 'Low' },
            { value: 'high', label: 'High' }
          ],
          serviceTiers: [{ value: 'priority', label: 'Fast' }]
        },
        {
          id: 'model-b',
          label: 'Model B',
          isDefault: false,
          efforts: [
            { value: 'low', label: 'Low' },
            { value: 'high', label: 'High' }
          ],
          serviceTiers: [{ value: 'priority', label: 'Fast' }]
        }
      ]
    })

    useCocoCodexShellStore.setState({
      activeAgentId: 'codex',
      activeSessionId: 'sess-1',
      thinkingLevel: 'medium',
      fastModeByAgent: {},
      selectedModelByAgent: { codex: 'model-a' },
      recentSessions: [
        { id: 'sess-1', title: 'S1', agentId: 'codex', modelId: 'model-a', updatedAt: 1 },
        { id: 'sess-2', title: 'S2', agentId: 'codex', modelId: 'model-a', updatedAt: 2 }
      ]
    })

    const deferreds: Record<string, (ok: boolean) => void> = {}
    let seq = 0
    const bridge = createMockBridge({
      setOption: vi.fn((id: string, value: string | boolean) => {
        const key = `${id}:${String(value)}:${++seq}`
        return new Promise<boolean>((resolve) => {
          deferreds[key] = resolve
        })
      })
    })

    const activeSession = useCocoCodexShellStore
      .getState()
      .recentSessions.find((s) => s.id === 'sess-1')!
    const { result } = renderHook(() =>
      useCocoComposerModelOptions({
        currentAgent: codex,
        activeSession,
        worktreeId: 'wt-1',
        openMenu: null,
        embeddedBridge: bridge
      })
    )

    // Same session picks A then B; B resolves first, A resolves late -> session MUST remain B!
    const pickA = result.current.handleSelectModel('codex', 'model-a')
    const pickB = result.current.handleSelectModel('codex', 'model-b')
    const keyA = Object.keys(deferreds).find((k) => k.startsWith('model:model-a:'))!
    const keyB = Object.keys(deferreds).find((k) => k.startsWith('model:model-b:'))!

    await act(async () => {
      deferreds[keyB]!(true)
      await pickB
    })
    expect(
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === 'sess-1')?.modelId
    ).toBe('model-b')

    await act(async () => {
      deferreds[keyA]!(true)
      await pickA
    })
    expect(
      useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === 'sess-1')?.modelId
    ).toBe('model-b')
    expect(useCocoCodexShellStore.getState().selectedModelByAgent.codex).toBe('model-b')

    // Thinking level changed in sess-1, user switches to sess-2 before reply lands -> stale reply must NOT mutate global thinkingLevel!
    const thinkPick = result.current.handleSelectThinking('high')
    const thinkKey = Object.keys(deferreds).find((k) => k.startsWith('effort:high:'))!
    useCocoCodexShellStore.setState({ activeSessionId: 'sess-2' })
    await act(async () => {
      deferreds[thinkKey]!(true)
      await thinkPick
    })
    expect(useCocoCodexShellStore.getState().thinkingLevel).toBe('medium')

    // FastMode toggled twice in same session (off->on, then back) with out-of-order replies, plus cross-session stale reply -> must NOT corrupt fastModeByAgent!
    useCocoCodexShellStore.setState({ activeSessionId: 'sess-1', fastModeByAgent: {} })
    const fastOn = result.current.handleToggleFastMode()
    const fastOnKey = Object.keys(deferreds).find((k) => k.startsWith('serviceTier:priority:'))!
    // Switch away to sess-2 before fastOn resolves -> stale reply must be ignored!
    useCocoCodexShellStore.setState({ activeSessionId: 'sess-2' })
    await act(async () => {
      deferreds[fastOnKey]!(true)
      await fastOn
    })
    expect(useCocoCodexShellStore.getState().fastModeByAgent.codex).toBeUndefined()

    // Same session rapid double toggle (req1 then req2): req2 settles first, req1 settles late -> final state must match req2!
    useCocoCodexShellStore.setState({ activeSessionId: 'sess-1', fastModeByAgent: {} })
    const toggle1 = result.current.handleToggleFastMode()
    const toggle2 = result.current.handleToggleFastMode()
    const fastKeys = Object.keys(deferreds).filter((k) => k.startsWith('serviceTier:priority:'))
    const key1 = fastKeys.at(-2)!
    const key2 = fastKeys.at(-1)!
    await act(async () => {
      deferreds[key2]!(true)
      await toggle2
    })
    expect(useCocoCodexShellStore.getState().fastModeByAgent.codex).toBe(true)
    useCocoCodexShellStore.getState().setAgentFastMode('codex', false)
    await act(async () => {
      deferreds[key1]!(true)
      await toggle1
    })
    // Stale toggle1 reply must NOT flip codex back to true!
    expect(useCocoCodexShellStore.getState().fastModeByAgent.codex).toBeUndefined()
  })

  it('enforces valueSource whitelist: rejects default/dispatched for pre-send & legacy backfill, allows reported/applied and post-sync agent-session dispatched', () => {
    const makeSnapshot = (
      valueSource: SessionOptionDescriptor['valueSource'],
      transport: SessionOptionDescriptor['transport'] = 'agent-session'
    ): SessionOptionDescriptor[] => [
      {
        id: 'model',
        label: 'Model',
        kind: {
          type: 'select',
          currentValue: 'gpt-5.4',
          choices: [{ value: 'gpt-5.4', label: 'GPT-5.4' }]
        },
        valueSource,
        transport,
        settable: true
      }
    ]

    // pre-send: `default` and `dispatched` must demand explicit sync, while `reported` and `applied` pass directly.
    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('default'),
        hasActiveBridge: true,
        phase: 'pre-send'
      })
    ).toEqual({ ok: true, syncModelId: 'gpt-5.4', verifyAfterSync: true })

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('dispatched'),
        hasActiveBridge: true,
        phase: 'pre-send'
      })
    ).toEqual({ ok: true, syncModelId: 'gpt-5.4', verifyAfterSync: true })

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('dispatched', 'catalog'),
        hasActiveBridge: true,
        phase: 'pre-send'
      })
    ).toEqual({ ok: true, syncModelId: 'gpt-5.4', verifyAfterSync: true })

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('reported'),
        hasActiveBridge: true,
        phase: 'pre-send'
      })
    ).toEqual({ ok: true })

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('applied'),
        hasActiveBridge: true,
        phase: 'pre-send'
      })
    ).toEqual({ ok: true })

    // post-sync: `default` and catalog-transport `dispatched` fail confirmation; `reported`, `applied`, and structured `agent-session` dispatched pass.
    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('reported'),
        hasActiveBridge: true,
        phase: 'post-sync'
      })
    ).toEqual({ ok: true })

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('applied'),
        hasActiveBridge: true,
        phase: 'post-sync'
      })
    ).toEqual({ ok: true })

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('default'),
        hasActiveBridge: true,
        phase: 'post-sync'
      })
    ).toEqual({ ok: true, syncModelId: 'gpt-5.4', verifyAfterSync: true })

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('dispatched', 'catalog'),
        hasActiveBridge: true,
        phase: 'post-sync'
      })
    ).toEqual({ ok: true, syncModelId: 'gpt-5.4', verifyAfterSync: true })

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: makeSnapshot('dispatched', 'agent-session'),
        hasActiveBridge: true,
        phase: 'post-sync'
      })
    ).toEqual({ ok: true })

    // Published catalog snapshots remain immutable after subsequent store writes.
    const snapBefore = getAgentModelCatalogSnapshot()
    seedAgentModelCatalogForTests('codex', 'wt-immut', {
      models: [{ id: 'gpt-5.4', label: 'GPT-5.4', isDefault: true, efforts: [] }]
    })
    const snapAfter = getAgentModelCatalogSnapshot()
    expect(snapBefore).not.toBe(snapAfter)
    expect(snapBefore.catalogByKey.has('wt-immut::codex')).toBe(false)
    expect(snapAfter.catalogByKey.has('wt-immut::codex')).toBe(true)
  })
})
