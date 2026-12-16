import { describe, expect, it } from 'vitest'
import type { SessionOptionDescriptor } from '../../../../shared/native-chat/input/native-chat-session-options'
import {
  getCachedAgentModelCatalog,
  resetAgentModelCatalogCacheForTests,
  seedAgentModelCatalogForTests,
  type AgentDiscoveredCatalogEntry
} from '@/components/team-preset/useTeamAgentModelCatalog'
import {
  buildUniqueEffortOptions,
  DEFAULT_MODEL_SENTINEL,
  formatCocoThinkingLabel,
  normalizeCocoThinkingLevel,
  sanitizePersistedFastModeByAgent
} from './coco-codex-shell-types'
import { buildStructuredLaunchOptions } from './coco-native-chat-launcher'
import {
  pickSupportedEffort,
  readLiveEffortValue,
  readLiveFastModeActive,
  resolveCocoComposerCapabilities,
  resolveDefaultCatalogModelId
} from './coco-composer-capabilities'
import { resolveEffectiveSessionModelId, validateSelectedModelForSend } from './use-coco-chat-send'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

describe('coco-composer-capabilities', () => {
  it('resolves Codex serviceTiers (fast / priority) from discovered catalog', () => {
    const codexCatalog: AgentDiscoveredCatalogEntry = {
      models: [
        {
          id: 'gpt-5.4',
          label: 'GPT-5.4',
          isDefault: true,
          efforts: [
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' }
          ],
          serviceTiers: [{ value: 'priority', label: 'Fast' }]
        }
      ]
    }

    const caps = resolveCocoComposerCapabilities({
      tuiAgent: 'codex',
      selectedModelId: DEFAULT_MODEL_SENTINEL,
      catalog: codexCatalog
    })

    expect(caps).toEqual({
      supportsEffort: true,
      supportedEfforts: ['low', 'medium', 'high'],
      fastMode: {
        supported: true,
        optionId: 'serviceTier',
        fastValue: 'priority',
        standardValue: 'default'
      }
    })
  })

  it('resolves Claude supportsFastMode and blocks it when fastModeSupport.supported is false', () => {
    const baseModels: AgentDiscoveredCatalogEntry['models'] = [
      {
        id: 'claude-opus-4-6',
        label: 'Claude Opus 4.6',
        isDefault: true,
        efforts: [
          { value: 'low', label: 'Low' },
          { value: 'high', label: 'High' }
        ],
        chatEfforts: [{ value: 'max', label: 'Max' }],
        supportsFastMode: true
      }
    ]

    const allowed = resolveCocoComposerCapabilities({
      tuiAgent: 'claude',
      selectedModelId: 'claude-opus-4-6',
      catalog: {
        models: baseModels,
        fastModeSupport: { supported: true }
      }
    })
    expect(allowed).toEqual({
      supportsEffort: true,
      supportedEfforts: ['low', 'high', 'max'],
      fastMode: {
        supported: true,
        optionId: 'fastMode',
        fastValue: 'true',
        standardValue: 'false'
      }
    })

    const blocked = resolveCocoComposerCapabilities({
      tuiAgent: 'claude',
      selectedModelId: 'claude-opus-4-6',
      catalog: {
        models: baseModels,
        fastModeSupport: { supported: false, reason: 'plan-ineligible' }
      }
    })
    expect(blocked.supportsEffort).toBe(true)
    expect(blocked.fastMode).toEqual({ supported: false })
  })

  it('dynamically supports Cursor ACP or any agent declaring fastMode/serviceTier in live snapshot', () => {
    const liveSnapshot: SessionOptionDescriptor[] = [
      {
        id: 'effort',
        label: 'Reasoning effort',
        kind: {
          type: 'select',
          currentValue: 'medium',
          choices: [
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' }
          ]
        },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true
      },
      {
        id: 'fastMode',
        label: 'Fast mode',
        kind: { type: 'boolean', currentValue: true },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true
      }
    ]

    const caps = resolveCocoComposerCapabilities({
      tuiAgent: 'cursor',
      selectedModelId: DEFAULT_MODEL_SENTINEL,
      liveOptionSnapshot: liveSnapshot
    })

    expect(caps).toEqual({
      supportsEffort: true,
      supportedEfforts: ['low', 'medium', 'high'],
      defaultEffort: 'medium',
      fastMode: {
        supported: true,
        optionId: 'fastMode',
        fastValue: 'true',
        standardValue: 'false'
      }
    })
    expect(readLiveFastModeActive(caps, liveSnapshot)).toBe(true)
    expect(readLiveEffortValue(liveSnapshot)).toBe('medium')
  })

  it('reads active state from live serviceTier snapshot accurately', () => {
    const snapshot: SessionOptionDescriptor[] = [
      {
        id: 'serviceTier',
        label: 'Speed',
        kind: {
          type: 'select',
          currentValue: 'fast',
          choices: [
            { value: 'default', label: 'Standard' },
            { value: 'fast', label: 'Fast' }
          ]
        },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true
      }
    ]

    const caps = resolveCocoComposerCapabilities({
      tuiAgent: 'codex',
      liveOptionSnapshot: snapshot
    })
    expect(caps.fastMode).toEqual({
      supported: true,
      optionId: 'serviceTier',
      fastValue: 'fast',
      standardValue: 'default'
    })
    expect(readLiveFastModeActive(caps, snapshot)).toBe(true)

    const standardSnapshot: SessionOptionDescriptor[] = [
      {
        ...snapshot[0]!,
        kind: {
          type: 'select',
          currentValue: 'default',
          choices: [
            { value: 'default', label: 'Standard' },
            { value: 'fast', label: 'Fast' }
          ]
        }
      }
    ]
    expect(readLiveFastModeActive(caps, standardSnapshot)).toBe(false)
  })

  it('returns unsupported for Antigravity, Gemini, unknown agents, and effortsKnown=false models', () => {
    const antigravityCaps = resolveCocoComposerCapabilities({
      tuiAgent: 'antigravity',
      selectedModelId: DEFAULT_MODEL_SENTINEL
    })
    expect(antigravityCaps.fastMode).toEqual({ supported: false })

    const geminiCaps = resolveCocoComposerCapabilities({
      tuiAgent: 'gemini',
      selectedModelId: DEFAULT_MODEL_SENTINEL
    })
    expect(geminiCaps.fastMode).toEqual({ supported: false })

    const unknownCaps = resolveCocoComposerCapabilities({
      tuiAgent: null,
      selectedModelId: DEFAULT_MODEL_SENTINEL
    })
    expect(unknownCaps).toEqual({
      supportsEffort: false,
      supportedEfforts: [],
      fastMode: { supported: false }
    })

    const unseededCaps = resolveCocoComposerCapabilities({
      tuiAgent: 'aider',
      selectedModelId: DEFAULT_MODEL_SENTINEL
    })
    expect(unseededCaps).toEqual({
      supportsEffort: false,
      supportedEfforts: [],
      fastMode: { supported: false }
    })

    const unknownEffortCatalog: AgentDiscoveredCatalogEntry = {
      models: [
        {
          id: 'pi-model',
          label: 'Pi Model',
          isDefault: true,
          effortsKnown: false,
          efforts: [{ value: 'high', label: 'High' }]
        }
      ]
    }
    const piCaps = resolveCocoComposerCapabilities({
      tuiAgent: 'pi',
      selectedModelId: DEFAULT_MODEL_SENTINEL,
      catalog: unknownEffortCatalog
    })
    expect(piCaps.supportsEffort).toBe(false)
    expect(piCaps.supportedEfforts).toEqual([])
    expect(piCaps.fastMode).toEqual({ supported: false })
  })

  it('picks supported effort gracefully and returns null when empty', () => {
    expect(pickSupportedEffort('低', ['low', 'medium', 'high'])).toBe('low')
    expect(pickSupportedEffort('中', ['low', 'medium', 'high'])).toBe('medium')
    expect(pickSupportedEffort('高', ['low', 'medium', 'high'])).toBe('high')
    expect(pickSupportedEffort('高', ['minimal', 'xhigh'])).toBe('xhigh')
    expect(pickSupportedEffort('低', ['minimal', 'xhigh'])).toBe('minimal')
    expect(pickSupportedEffort('中', [])).toBeNull()
  })

  it('sanitizes persisted fastModeByAgent keeping only strict boolean true entries', () => {
    expect(
      sanitizePersistedFastModeByAgent({
        codex: true,
        claude: false,
        gemini: 'true',
        '  ': true,
        cursor: 1
      })
    ).toEqual({ codex: true })
    expect(sanitizePersistedFastModeByAgent(null)).toEqual({})
  })

  it('never inherits default model Fast/effort capabilities when an explicit unknown model is chosen', () => {
    const catalogWithCapableDefault: AgentDiscoveredCatalogEntry = {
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
        }
      ]
    }
    const caps = resolveCocoComposerCapabilities({
      tuiAgent: 'codex',
      selectedModelId: 'model-b',
      catalog: catalogWithCapableDefault
    })
    expect(caps).toEqual({
      supportsEffort: false,
      supportedEfforts: [],
      fastMode: { supported: false }
    })

    const launchOptions = buildStructuredLaunchOptions({
      modelId: 'model-b',
      thinkingLevel: '高',
      permissionMode: 'approve',
      fastMode: true,
      capabilities: caps
    })
    expect(launchOptions).toEqual({
      permissionMode: 'ask',
      model: 'model-b'
    })
    expect('effort' in launchOptions).toBe(false)
    expect('fastMode' in launchOptions).toBe(false)
    expect('serviceTier' in launchOptions).toBe(false)
  })

  it('rejects unknown non-accelerated serviceTier values and live lists missing a standard reset tier', () => {
    const batchTierCatalog: AgentDiscoveredCatalogEntry = {
      models: [
        {
          id: 'gpt-batch',
          label: 'GPT Batch',
          isDefault: true,
          efforts: [],
          serviceTiers: [{ value: 'batch', label: 'Batch' }]
        }
      ]
    }
    expect(
      resolveCocoComposerCapabilities({
        tuiAgent: 'codex',
        selectedModelId: 'gpt-batch',
        catalog: batchTierCatalog
      }).fastMode
    ).toEqual({ supported: false })

    const missingStandardLiveSnapshot: SessionOptionDescriptor[] = [
      {
        id: 'serviceTier',
        label: 'Speed',
        kind: {
          type: 'select',
          currentValue: 'priority',
          choices: [{ value: 'priority', label: 'Priority' }]
        },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true
      }
    ]
    expect(
      resolveCocoComposerCapabilities({
        tuiAgent: 'codex',
        liveOptionSnapshot: missingStandardLiveSnapshot
      }).fastMode
    ).toEqual({ supported: false })
  })

  it('blocks seed fallback on discovered-catalog miss, ignores stale live snapshot for another model, and isolates workspace caches', () => {
    const discoveredCatalog: AgentDiscoveredCatalogEntry = {
      models: [
        {
          id: 'gpt-5.4',
          label: 'GPT-5.4',
          isDefault: true,
          efforts: [{ value: 'high', label: 'High' }],
          serviceTiers: [{ value: 'priority', label: 'Fast' }]
        }
      ]
    }
    // Even if 'claude-opus-4-6' exists in seed catalog, an explicit model absent from the live
    // discovered catalog must return unsupported instead of falling back to seed.
    expect(
      resolveCocoComposerCapabilities({
        tuiAgent: 'claude',
        selectedModelId: 'opus',
        catalog: discoveredCatalog
      })
    ).toEqual({
      supportsEffort: false,
      supportedEfforts: [],
      fastMode: { supported: false }
    })

    // Stale liveOptionSnapshot still reporting model-a must not grant Fast/effort to explicit model-b.
    const staleSnapshot: SessionOptionDescriptor[] = [
      {
        id: 'model',
        label: 'Model',
        kind: {
          type: 'select',
          currentValue: 'gpt-5.4',
          choices: [{ value: 'gpt-5.4', label: 'GPT-5.4' }]
        },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true
      },
      {
        id: 'serviceTier',
        label: 'Speed',
        kind: {
          type: 'select',
          currentValue: 'priority',
          choices: [
            { value: 'default', label: 'Standard' },
            { value: 'priority', label: 'Fast' }
          ]
        },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true
      }
    ]
    expect(
      resolveCocoComposerCapabilities({
        tuiAgent: 'codex',
        selectedModelId: 'model-b',
        catalog: discoveredCatalog,
        liveOptionSnapshot: staleSnapshot
      })
    ).toEqual({
      supportsEffort: false,
      supportedEfforts: [],
      fastMode: { supported: false }
    })

    // Live snapshot lacking a model descriptor must NOT match an explicit model or leak Fast state.
    const modellessSnapshot = staleSnapshot.filter((item) => item.id !== 'model')
    expect(
      resolveCocoComposerCapabilities({
        tuiAgent: 'codex',
        selectedModelId: 'model-b',
        catalog: discoveredCatalog,
        liveOptionSnapshot: modellessSnapshot
      })
    ).toEqual({
      supportsEffort: false,
      supportedEfforts: [],
      fastMode: { supported: false }
    })
    const capableCaps = resolveCocoComposerCapabilities({
      tuiAgent: 'codex',
      selectedModelId: 'gpt-5.4',
      catalog: discoveredCatalog
    })
    expect(readLiveFastModeActive(capableCaps, staleSnapshot, 'model-b')).toBeNull()
    expect(readLiveFastModeActive(capableCaps, modellessSnapshot, 'gpt-5.4')).toBeNull()
    expect(readLiveFastModeActive(capableCaps, staleSnapshot, 'gpt-5.4')).toBe(true)

    // A discovered empty catalog ({ models: [] }) must NOT fall back to seed capabilities.
    expect(
      resolveCocoComposerCapabilities({
        tuiAgent: 'claude',
        selectedModelId: DEFAULT_MODEL_SENTINEL,
        catalog: { models: [] }
      })
    ).toEqual({
      supportsEffort: false,
      supportedEfforts: [],
      fastMode: { supported: false }
    })

    // Strict workspace isolation: workspace A cache must never leak into workspace B.
    resetAgentModelCatalogCacheForTests()
    seedAgentModelCatalogForTests('codex', 'D:\\repo-a', discoveredCatalog)
    expect(getCachedAgentModelCatalog('codex', 'D:\\repo-a')).toBe(discoveredCatalog)
    expect(getCachedAgentModelCatalog('codex', 'D:\\repo-b')).toBeUndefined()
    expect(getCachedAgentModelCatalog('codex')).toBeUndefined()
    resetAgentModelCatalogCacheForTests()
  })

  it('migrates legacy Chinese thinking levels and renders pure-Chinese dynamic effort labels', () => {
    expect(normalizeCocoThinkingLevel('低')).toBe('low')
    expect(normalizeCocoThinkingLevel('中')).toBe('medium')
    expect(normalizeCocoThinkingLevel('高')).toBe('high')
    expect(normalizeCocoThinkingLevel('XHIGH')).toBe('xhigh')
    expect(normalizeCocoThinkingLevel('')).toBe('medium')
    expect(normalizeCocoThinkingLevel(undefined)).toBe('medium')

    expect(formatCocoThinkingLabel('none')).toBe('关闭')
    expect(formatCocoThinkingLabel('off')).toBe('关闭')
    expect(formatCocoThinkingLabel('minimal')).toBe('极低')
    expect(formatCocoThinkingLabel('low')).toBe('低')
    expect(formatCocoThinkingLabel('medium')).toBe('中')
    expect(formatCocoThinkingLabel('high')).toBe('高')
    expect(formatCocoThinkingLabel('xhigh')).toBe('极高')
    expect(formatCocoThinkingLabel('max')).toBe('最高')

    // 4-tier Codex model selects xhigh directly, and gracefully converges to high on a 3-tier model.
    expect(pickSupportedEffort('xhigh', ['low', 'medium', 'high', 'xhigh'])).toBe('xhigh')
    expect(pickSupportedEffort('xhigh', ['low', 'medium', 'high'])).toBe('high')
    expect(pickSupportedEffort('minimal', ['low', 'medium', 'high'])).toBe('low')

    const fourTierCatalog: AgentDiscoveredCatalogEntry = {
      models: [
        {
          id: 'gpt-5.4',
          label: 'GPT-5.4',
          isDefault: true,
          defaultEffort: 'xhigh',
          efforts: [
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
            { value: 'xhigh', label: 'Extra high' }
          ]
        }
      ]
    }
    const caps = resolveCocoComposerCapabilities({
      tuiAgent: 'codex',
      selectedModelId: 'gpt-5.4',
      catalog: fourTierCatalog
    })
    expect(caps.supportedEfforts).toEqual(['low', 'medium', 'high', 'xhigh'])
    expect(caps.defaultEffort).toBe('xhigh')
    expect(resolveDefaultCatalogModelId({ catalog: fourTierCatalog })).toBe('gpt-5.4')
  })

  it('enforces strict send-time model validation without silent fallback', () => {
    const catalog: AgentDiscoveredCatalogEntry = {
      models: [
        { id: 'gpt-5.4', label: 'GPT-5.4', isDefault: true, efforts: [] },
        { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex', isDefault: false, efforts: [] }
      ]
    }

    // Valid new-chat explicit model passes.
    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.3-codex',
        catalog,
        hasActiveBridge: false
      })
    ).toEqual({ ok: true })

    // Delisted or unauthorized model is strictly blocked on new chat.
    const unknownNew = validateSelectedModelForSend({
      agentName: 'Codex',
      dispatchMode: 'structured-chat',
      selectedModelId: 'gpt-deleted-model',
      catalog,
      hasActiveBridge: false
    })
    expect(unknownNew.ok).toBe(false)

    // Unsigned-in agent is blocked with clear reason.
    const unsigned = validateSelectedModelForSend({
      agentName: 'Codex',
      dispatchMode: 'structured-chat',
      selectedModelId: DEFAULT_MODEL_SENTINEL,
      catalogUnavailable: { reason: 'notSignedIn' },
      hasActiveBridge: false
    })
    expect(unsigned.ok).toBe(false)

    // Active bridge running a different model requires explicit sync before sending.
    const liveSnapshot: SessionOptionDescriptor[] = [
      {
        id: 'model',
        label: 'Model',
        kind: {
          type: 'select',
          currentValue: 'gpt-5.4',
          choices: [
            { value: 'gpt-5.4', label: 'GPT-5.4' },
            { value: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' }
          ]
        },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true
      }
    ]
    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.3-codex',
        catalog,
        liveOptionSnapshot: liveSnapshot,
        hasActiveBridge: true
      })
    ).toEqual({ ok: true, syncModelId: 'gpt-5.3-codex', verifyAfterSync: true })

    // Active bridge blocks an unavailable model outright.
    const unavailableOnBridge = validateSelectedModelForSend({
      agentName: 'Codex',
      dispatchMode: 'structured-chat',
      selectedModelId: 'claude-opus-4-6',
      catalog,
      liveOptionSnapshot: liveSnapshot,
      hasActiveBridge: true
    })
    expect(unavailableOnBridge.ok).toBe(false)

    // Pure PTY agents reject explicit model overrides honestly.
    const ptyExplicit = validateSelectedModelForSend({
      agentName: 'Custom CLI',
      dispatchMode: 'terminal-pty',
      selectedModelId: 'gpt-5.4',
      hasActiveBridge: false
    })
    expect(ptyExplicit.ok).toBe(false)
    expect(
      validateSelectedModelForSend({
        agentName: 'Custom CLI',
        dispatchMode: 'terminal-pty',
        selectedModelId: DEFAULT_MODEL_SENTINEL,
        hasActiveBridge: false
      })
    ).toEqual({ ok: true })
  })

  it('locks model independently per session and inherits latest agent model on new chats', () => {
    const store = useCocoCodexShellStore.getState()
    const snapshot = {
      activeAgentId: store.activeAgentId,
      activeSessionId: store.activeSessionId,
      recentSessions: store.recentSessions,
      selectedModelByAgent: store.selectedModelByAgent
    }
    try {
      useCocoCodexShellStore.setState({
        activeAgentId: 'codex',
        activeSessionId: null,
        recentSessions: [],
        selectedModelByAgent: { codex: 'gpt-5.4' }
      })

      const sessionA = useCocoCodexShellStore.getState().createSession({ title: 'Session A' })
      expect(sessionA.modelId).toBe('gpt-5.4')

      // Creating a second session with a different model must not overwrite session A's locked model.
      useCocoCodexShellStore.getState().setAgentModel('codex', 'gpt-5.3-codex')
      const sessionB = useCocoCodexShellStore.getState().createSession({ title: 'Session B' })
      expect(sessionB.modelId).toBe('gpt-5.3-codex')

      // Updating session B's model updates session B and the agent's latest default, leaving session A intact.
      useCocoCodexShellStore.getState().setSessionModel(sessionB.id, 'gpt-5.5-preview')
      const stateAfter = useCocoCodexShellStore.getState()
      expect(stateAfter.recentSessions.find((s) => s.id === sessionA.id)?.modelId).toBe('gpt-5.4')
      expect(stateAfter.recentSessions.find((s) => s.id === sessionB.id)?.modelId).toBe(
        'gpt-5.5-preview'
      )
      expect(stateAfter.selectedModelByAgent.codex).toBe('gpt-5.5-preview')

      // A new session automatically inherits the agent's latest selected model.
      const sessionC = useCocoCodexShellStore.getState().createSession({ title: 'Session C' })
      expect(sessionC.modelId).toBe('gpt-5.5-preview')

      // Stale async completion updating sessionA with syncAgentDefault=false must NOT overwrite agent default.
      useCocoCodexShellStore
        .getState()
        .setSessionModel(sessionA.id, 'gpt-5.4-late', { syncAgentDefault: false })
      expect(useCocoCodexShellStore.getState().selectedModelByAgent.codex).toBe('gpt-5.5-preview')
    } finally {
      useCocoCodexShellStore.setState(snapshot)
    }
  })

  it('blocks silent fallbackModel degradation, avoids guessing unnamed default, aligns legacy sessions, and dedupes effort labels', () => {
    const degradedSnapshot: SessionOptionDescriptor[] = [
      {
        id: 'model',
        label: 'Model',
        kind: {
          type: 'select',
          currentValue: 'gpt-5.4',
          choices: [{ value: 'gpt-5.4', label: 'GPT-5.4' }]
        },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: true,
        fallbackModel: 'gpt-4o-mini'
      }
    ]
    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: degradedSnapshot,
        hasActiveBridge: true
      }).ok
    ).toBe(false)

    const unknownSnapshot: SessionOptionDescriptor[] = [
      { ...degradedSnapshot[0]!, fallbackModel: undefined, valueSource: 'unknown' }
    ]
    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        liveOptionSnapshot: unknownSnapshot,
        hasActiveBridge: true
      })
    ).toEqual({ ok: true, syncModelId: 'gpt-5.4', verifyAfterSync: true })

    const unnamedDefaultCatalog: AgentDiscoveredCatalogEntry = {
      models: [
        {
          id: 'model-a',
          label: 'Model A',
          isDefault: false,
          efforts: [{ value: 'high', label: 'High' }]
        },
        { id: 'model-b', label: 'Model B', isDefault: false, efforts: [] }
      ]
    }
    expect(resolveDefaultCatalogModelId({ catalog: unnamedDefaultCatalog })).toBeNull()
    expect(
      resolveCocoComposerCapabilities({
        tuiAgent: 'codex',
        selectedModelId: DEFAULT_MODEL_SENTINEL,
        catalog: unnamedDefaultCatalog
      }).supportsEffort
    ).toBe(false)

    expect(
      resolveEffectiveSessionModelId({
        agentId: 'codex',
        activeSession: { agentId: 'codex' },
        selectedModelByAgent: { codex: 'model-global-b' },
        liveOptionSnapshot: degradedSnapshot
      })
    ).toBe('gpt-5.4')

    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        catalog: null,
        catalogLoading: true,
        hasActiveBridge: false
      }).ok
    ).toBe(false)
    expect(
      validateSelectedModelForSend({
        agentName: 'Codex',
        dispatchMode: 'structured-chat',
        selectedModelId: 'gpt-5.4',
        catalog: { models: [] },
        hasActiveBridge: false
      }).ok
    ).toBe(false)

    expect(formatCocoThinkingLabel('auto')).toBe('自动')
    expect(formatCocoThinkingLabel('persistent')).toBe('持久')
    expect(buildUniqueEffortOptions(['auto', 'none', 'off', 'high'], 'off')).toEqual([
      { value: 'auto', label: '自动' },
      { value: 'off', label: '关闭' },
      { value: 'high', label: '高' }
    ])

    const restrictedSnapshot: SessionOptionDescriptor[] = [
      {
        id: 'fastMode',
        label: 'Fast',
        kind: { type: 'boolean', currentValue: false },
        valueSource: 'reported',
        transport: 'agent-session',
        settable: false,
        disabledReason: 'available-after-session-start'
      }
    ]
    const restrictedCaps = resolveCocoComposerCapabilities({
      tuiAgent: 'claude',
      liveOptionSnapshot: restrictedSnapshot
    })
    expect(restrictedCaps.fastMode.supported).toBe(true)
    expect(restrictedCaps.fastModeSettable).toBe(false)
    expect(restrictedCaps.fastModeDisabledReason).toBe('available-after-session-start')
  })
})
