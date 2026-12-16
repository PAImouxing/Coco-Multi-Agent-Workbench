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
import { useCocoApiTokensStore } from './coco-api-tokens-client'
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
  syncEmbeddedFastModeOption,
  syncEmbeddedModelOption,
  syncEmbeddedThinkingOption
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
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)
  const [refreshingApiModels, setRefreshingApiModels] = useState(false)
  const isApiAgent = currentAgent.kind === 'api'

  const currentTuiAgent = useMemo(() => resolveTuiAgentForCocoEntry(currentAgent), [currentAgent])
  const isStructuredAgent =
    resolveCocoPromptDispatchMode(currentAgent) === 'structured-chat' && Boolean(currentTuiAgent)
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
    () => (isApiAgent ? resolveApiAgentModelState(currentAgent, apiTokens, rawModelId) : null),
    [isApiAgent, currentAgent, apiTokens, rawModelId]
  )
  const apiToken = apiModelState?.apiToken ?? null
  const discoveredModels = useMemo(
    () =>
      apiModelState
        ? apiModelState.models
        : mergeDiscoveredModelOptions(
            currentTuiAgent ? (modelCatalog.discoveredByAgent[currentTuiAgent] ?? []) : [],
            liveSnapshot
          ),
    [apiModelState, currentTuiAgent, liveSnapshot, modelCatalog.discoveredByAgent]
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
    agentKind: currentAgent.kind,
    currentModelId,
    discoveredModels
  })

  const refreshModels = useCallback((): void => {
    if (isApiAgent) {
      if (!apiToken || refreshingApiModels) {
        return
      }
      if (!apiToken.enabled) {
        toast.info('该 API 令牌已禁用，请先在设置中启用后再刷新模型目录')
        return
      }
      setRefreshingApiModels(true)
      void refreshCustomApiTokenModels(apiToken).finally(() => setRefreshingApiModels(false))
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
    const latestState = useCocoCodexShellStore.getState()
    const isLatestPick =
      modelSelectSeqRef.current === seq && isStillCurrentContext(agentId, targetSessionId)
    if (targetSessionId) {
      latestState.setSessionModel(targetSessionId, modelId, { syncAgentDefault: isLatestPick })
    } else if (isLatestPick) {
      latestState.setAgentModel(agentId, modelId)
    }
  }

  const handleSelectThinking = async (level: CocoThinkingLevel): Promise<void> => {
    const seq = ++thinkingSeqRef.current
    const [capturedAgentId, capturedSessionId] = [currentAgent.id, activeSession?.id ?? null]
    if (
      embeddedBridge &&
      composerCapabilities.supportsEffort &&
      !(await syncEmbeddedThinkingOption({
        embeddedBridge,
        capabilities: composerCapabilities,
        effortDisabledReason,
        level
      }))
    ) {
      return
    }
    if (
      thinkingSeqRef.current === seq &&
      isStillCurrentContext(capturedAgentId, capturedSessionId)
    ) {
      useCocoCodexShellStore.getState().setThinkingLevel(level)
    }
  }

  const handleToggleFastMode = async (): Promise<void> => {
    if (!composerCapabilities.fastMode.supported) {
      return
    }
    const seq = ++fastModeSeqRef.current
    const [agentId, sessionId] = [currentAgent.id, activeSession?.id ?? null]
    const next = !fastModeEnabled
    if (
      embeddedBridge &&
      !(await syncEmbeddedFastModeOption({
        embeddedBridge,
        capabilities: composerCapabilities,
        fastModeDisabledReason,
        next
      }))
    ) {
      return
    }
    if (fastModeSeqRef.current === seq && isStillCurrentContext(agentId, sessionId)) {
      useCocoCodexShellStore.getState().setAgentFastMode(agentId, next)
    }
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
