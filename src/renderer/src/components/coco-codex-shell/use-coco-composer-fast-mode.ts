import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTeamAgentModelCatalog } from '@/components/team-preset/useTeamAgentModelCatalog'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import {
  buildUniqueEffortOptions,
  formatCocoThinkingLabel,
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession,
  type CocoThinkingLevel
} from './coco-codex-shell-store'
import { useCocoEffectiveModelAgent } from './use-coco-composer-gemini'
import {
  formatCocoComposerModelLabel,
  refreshCustomApiTokenModels,
  resolveApiAgentModelState
} from './coco-api-direct-dispatch'
import {
  mapCocoPermissionToChatMode,
  resolveTuiAgentForCocoEntry
} from './coco-native-chat-launcher'
import { resolveCocoPromptDispatchMode } from './coco-agent-capability-routing'
import {
  pickSupportedEffort,
  readLiveEffortValue,
  readLiveFastModeActive,
  resolveCocoComposerCapabilities,
  resolveDefaultCatalogModelId
} from './coco-composer-capabilities'
import {
  formatSessionOptionDisabledReason,
  mergeDiscoveredModelOptions,
  resolveEffectiveSessionModelId
} from './coco-send-model-guard'
import {
  applySelectedModelToStore,
  runApiTokenModelRefresh,
  runComposerFastModeToggle,
  runComposerThinkingSelection,
  syncEmbeddedModelOption
} from './coco-composer-option-sync'
import type { ComposerDropdownKind } from './CocoComposerMenus'

function isStillCurrentContext(agentId: string, sessionId: string | null): boolean {
  const latest = useCocoCodexShellStore.getState()
  return latest.activeAgentId === agentId && latest.activeSessionId === sessionId
}

export function useCocoComposerModelOptions(params: {
  currentAgent: CocoAgentEntry
  activeSession: CocoRecentSession | null
  worktreeId?: string
  openMenu: ComposerDropdownKind
  embeddedBridge: NativeChatEmbeddedBridge | null
}) {
  const { currentAgent, activeSession, worktreeId, openMenu, embeddedBridge } = params
  const selectedModelByAgent = useCocoCodexShellStore((s) => s.selectedModelByAgent)
  const fastModeByAgent = useCocoCodexShellStore((s) => s.fastModeByAgent)
  const thinkingLevel = useCocoCodexShellStore((s) => s.thinkingLevel)
  const permissionMode = useCocoCodexShellStore((s) => s.permissionMode)
  const [refreshingApiModels, setRefreshingApiModels] = useState(false)
  const { apiTokens, isGeminiApiChannel, effectiveAgentForModel } = useCocoEffectiveModelAgent(
    currentAgent,
    activeSession
  )
  const isApiAgent = effectiveAgentForModel.kind === 'api'

  const currentTuiAgent = useMemo(
    () => (isGeminiApiChannel ? null : resolveTuiAgentForCocoEntry(currentAgent)),
    [currentAgent, isGeminiApiChannel]
  )
  const isStructuredAgent =
    !isGeminiApiChannel &&
    resolveCocoPromptDispatchMode(currentAgent) === 'structured-chat' &&
    Boolean(currentTuiAgent)
  const catalogIds = useMemo(
    () => (isStructuredAgent && currentTuiAgent ? [currentTuiAgent] : []),
    [currentTuiAgent, isStructuredAgent]
  )
  const modelCatalog = useTeamAgentModelCatalog(catalogIds, isStructuredAgent, worktreeId ?? '')
  const currentCatalogEntry = currentTuiAgent
    ? modelCatalog.catalogByAgent[currentTuiAgent]
    : undefined
  const catalogUnavailable = currentTuiAgent
    ? (modelCatalog.unavailableByAgent[currentTuiAgent] ?? currentCatalogEntry?.unavailable ?? null)
    : null
  const loadingModels = isApiAgent
    ? refreshingApiModels
    : currentTuiAgent
      ? modelCatalog.loadingAgents.has(currentTuiAgent)
      : false
  const prevOpenMenuRef = useRef<ComposerDropdownKind>(null)
  const modelSelectSeqRef = useRef(0)
  const modelTargetSeqRef = useRef(new Map<string, number>())
  const thinkingSeqRef = useRef(0)
  const fastModeSeqRef = useRef(0)

  useEffect(() => {
    const opened = openMenu === 'model' && prevOpenMenuRef.current !== 'model'
    prevOpenMenuRef.current = openMenu
    if (
      opened &&
      isStructuredAgent &&
      currentTuiAgent &&
      !loadingModels &&
      (Boolean(catalogUnavailable) ||
        !currentCatalogEntry ||
        currentCatalogEntry.models.length === 0)
    ) {
      void modelCatalog.refreshAgents([currentTuiAgent], { forceRelist: false })
    }
  }, [
    catalogUnavailable,
    currentCatalogEntry,
    currentTuiAgent,
    isStructuredAgent,
    loadingModels,
    modelCatalog,
    openMenu
  ])

  const liveSnapshot = embeddedBridge?.optionSnapshot
  const rawModelId = resolveEffectiveSessionModelId({
    agentId: currentAgent.id,
    activeSession,
    selectedModelByAgent,
    liveOptionSnapshot: liveSnapshot
  })
  const apiModelState = useMemo(
    () =>
      isApiAgent ? resolveApiAgentModelState(effectiveAgentForModel, apiTokens, rawModelId) : null,
    [isApiAgent, effectiveAgentForModel, apiTokens, rawModelId]
  )
  const apiToken = apiModelState?.apiToken ?? null
  const discoveredModels = useMemo(
    () =>
      apiModelState
        ? apiModelState.models
        : catalogUnavailable
          ? []
          : mergeDiscoveredModelOptions(
              currentTuiAgent ? (modelCatalog.discoveredByAgent[currentTuiAgent] ?? []) : [],
              liveSnapshot
            ),
    [
      apiModelState,
      catalogUnavailable,
      currentTuiAgent,
      liveSnapshot,
      modelCatalog.discoveredByAgent
    ]
  )
  const currentModelId = apiModelState ? apiModelState.currentModelId : rawModelId
  const defaultModelId = apiModelState
    ? apiModelState.defaultModelId
    : resolveDefaultCatalogModelId({ catalog: currentCatalogEntry })
  const composerCapabilities = useMemo(
    () =>
      resolveCocoComposerCapabilities({
        tuiAgent: currentTuiAgent,
        selectedModelId: currentModelId,
        catalog: currentCatalogEntry,
        liveOptionSnapshot: liveSnapshot
      }),
    [currentTuiAgent, currentModelId, currentCatalogEntry, liveSnapshot]
  )

  const supportsEffort = !isApiAgent && composerCapabilities.supportsEffort
  const effortDisabledReason = formatSessionOptionDisabledReason(
    composerCapabilities.effortDisabledReason
  )
  const effectiveEffort = supportsEffort
    ? pickSupportedEffort(
        readLiveEffortValue(liveSnapshot, currentModelId) ?? thinkingLevel,
        composerCapabilities.supportedEfforts,
        composerCapabilities.defaultEffort
      )
    : null
  const supportedEffortOptions = useMemo(
    () => buildUniqueEffortOptions(composerCapabilities.supportedEfforts, effectiveEffort),
    [composerCapabilities.supportedEfforts, effectiveEffort]
  )
  const fastModeSupported = !isApiAgent && composerCapabilities.fastMode.supported
  const fastModeDisabledReason = formatSessionOptionDisabledReason(
    composerCapabilities.fastModeDisabledReason
  )
  const fastModeEnabled =
    fastModeSupported &&
    (readLiveFastModeActive(composerCapabilities, liveSnapshot, currentModelId) ??
      fastModeByAgent[currentAgent.id] === true)
  const currentModelLabel = formatCocoComposerModelLabel({
    agentKind: effectiveAgentForModel.kind,
    currentModelId,
    discoveredModels
  })

  const refreshModels = useCallback((): void => {
    if (isApiAgent) {
      runApiTokenModelRefresh({
        apiToken,
        refreshing: refreshingApiModels,
        setRefreshing: setRefreshingApiModels,
        refresh: () => (apiToken ? refreshCustomApiTokenModels(apiToken) : Promise.resolve())
      })
      return
    }
    if (!currentTuiAgent || !isStructuredAgent) {
      return
    }
    void modelCatalog.refreshAgents([currentTuiAgent]).then((res) => {
      if (!res.ok) {
        toast.error('刷新模型目录失败，已保留当前列表')
      }
    })
  }, [apiToken, currentTuiAgent, isApiAgent, isStructuredAgent, modelCatalog, refreshingApiModels])

  const handleTogglePermissionMode = (): void => {
    const next = permissionMode === 'approve' ? 'auto' : 'approve'
    useCocoCodexShellStore.getState().togglePermissionMode()
    void embeddedBridge?.setOption('permissionMode', mapCocoPermissionToChatMode(next))
  }

  const handleSelectModel = async (agentId: string, modelId: string): Promise<void> => {
    const seq = ++modelSelectSeqRef.current
    const targetSessionId =
      activeSession && activeSession.agentId === agentId ? activeSession.id : null
    const targetKey = targetSessionId ? `session:${targetSessionId}` : `agent:${agentId}`
    modelTargetSeqRef.current.set(targetKey, seq)
    if (embeddedBridge && agentId === currentAgent.id) {
      const ok = await syncEmbeddedModelOption({
        embeddedBridge,
        agentId,
        modelId,
        defaultModelId,
        discoveredModels,
        isCurrentSeq: () => modelSelectSeqRef.current === seq
      })
      if (!ok) {
        return
      }
    }
    if (modelTargetSeqRef.current.get(targetKey) !== seq) {
      return
    }
    applySelectedModelToStore({
      agentId,
      modelId,
      targetSessionId,
      isLatestPick:
        modelSelectSeqRef.current === seq && isStillCurrentContext(agentId, targetSessionId)
    })
  }

  const handleSelectThinking = async (level: CocoThinkingLevel): Promise<void> => {
    const seq = ++thinkingSeqRef.current
    const [capturedAgentId, capturedSessionId] = [currentAgent.id, activeSession?.id ?? null]
    await runComposerThinkingSelection({
      embeddedBridge,
      capabilities: composerCapabilities,
      effortDisabledReason,
      level,
      isStillCurrent: () =>
        thinkingSeqRef.current === seq && isStillCurrentContext(capturedAgentId, capturedSessionId)
    })
  }

  const handleToggleFastMode = async (): Promise<void> => {
    const seq = ++fastModeSeqRef.current
    const [agentId, sessionId] = [currentAgent.id, activeSession?.id ?? null]
    await runComposerFastModeToggle({
      embeddedBridge,
      capabilities: composerCapabilities,
      fastModeDisabledReason,
      agentId,
      next: !fastModeEnabled,
      isStillCurrent: () =>
        fastModeSeqRef.current === seq && isStillCurrentContext(agentId, sessionId)
    })
  }

  return {
    discoveredModels,
    loadingModels,
    isStructuredAgent,
    catalogUnavailable,
    currentCatalogEntry,
    currentModelId,
    currentModelLabel,
    supportsEffort,
    effortSettable: composerCapabilities.effortSettable !== false,
    effortDisabledReason,
    supportedEffortOptions,
    effectiveEffort,
    effectiveThinkingLabel: effectiveEffort ? formatCocoThinkingLabel(effectiveEffort) : null,
    thinkingLevel,
    permissionMode,
    fastModeSupported,
    fastModeSettable: composerCapabilities.fastModeSettable !== false,
    fastModeDisabledReason,
    fastModeEnabled,
    refreshModels,
    handleTogglePermissionMode,
    handleSelectModel,
    handleSelectThinking,
    handleToggleFastMode
  }
}
