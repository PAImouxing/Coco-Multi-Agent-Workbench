import type { StoreApi } from 'zustand'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { isTuiAgentEnabled } from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import {
  GEMINI_DESKTOP_AGENT_ID,
  listSupportedBuiltinCatalogAgents,
  normalizeBuiltinAgentId,
  resolveNextActiveAgentAfterRemoval,
  sanitizeAddedBuiltinAgentIds
} from './coco-agent-catalog'
import { buildApiAgentId, parseApiTokenIdFromAgentId } from './coco-api-tokens-client'
import {
  DEFAULT_MODEL_SENTINEL,
  normalizeCustomBadge,
  persistShellSnapshot as persistSnapshot,
  type CocoCodexShellState,
  type CocoCustomAgentEntry
} from './coco-codex-shell-types'

type ShellSetState = StoreApi<CocoCodexShellState>['setState']
type ShellGetState = StoreApi<CocoCodexShellState>['getState']

type CocoShellAgentActionKeys =
  | 'addBuiltinAgents'
  | 'addApiTokenAgent'
  | 'addCustomAgent'
  | 'removeAgent'
  | 'removeCustomAgent'
  | 'completeOnboardingDetect'
  | 'setOnboardingDetectModalOpen'
  | 'syncLegacyDetectedAgents'
  | 'reconcileAutoDetectedAgents'
  | 'dismissDiscoveredBuiltinAgents'

export function createCocoShellAgentActions(
  set: ShellSetState,
  get: ShellGetState
): Pick<CocoCodexShellState, CocoShellAgentActionKeys> {
  return {
    addBuiltinAgents: (agentIds, options) => {
      const cleanIds = sanitizeAddedBuiltinAgentIds(agentIds)
      let newlyAdded: string[] = []
      set((s) => {
        const existingSet = new Set(s.addedBuiltinAgentIds)
        newlyAdded = cleanIds.filter((id) => !existingSet.has(id))
        const nextAdded = [...s.addedBuiltinAgentIds, ...newlyAdded]
        const allIds = [
          ...nextAdded,
          ...s.addedApiTokenIds.map(buildApiAgentId),
          ...s.customAgents.map((item) => item.id)
        ]
        const keepActive = Boolean(
          !options?.activateFirst && s.activeAgentId && allIds.includes(s.activeAgentId)
        )
        const nextActiveAgentId = keepActive
          ? s.activeAgentId
          : (cleanIds[0] ?? newlyAdded[0] ?? allIds[0] ?? '')
        const activeSession = s.recentSessions.find((item) => item.id === s.activeSessionId)
        const shouldClearSession = Boolean(
          s.activeSessionId &&
          nextActiveAgentId &&
          (activeSession
            ? activeSession.agentId !== nextActiveAgentId
            : s.activeAgentId !== nextActiveAgentId)
        )
        const cleanSet = new Set<string>(cleanIds)
        return {
          addedBuiltinAgentIds: nextAdded,
          removedBuiltinAgentIds: s.removedBuiltinAgentIds.filter((id) => !cleanSet.has(id)),
          discoveredBuiltinAgentIds: s.discoveredBuiltinAgentIds.filter((id) => !cleanSet.has(id)),
          activeAgentId: nextActiveAgentId,
          onboardingAgentDetectDone: true,
          onboardingDetectModalOpen: false,
          pendingLegacyDetectedSync: false,
          ...(shouldClearSession ? { activeSessionId: null, activeDrawer: null } : {})
        }
      })
      persistSnapshot(get())
      return newlyAdded
    },
    addApiTokenAgent: (tokenId, options) => {
      const cleanTokenId = tokenId.trim()
      if (!cleanTokenId) {
        return ''
      }
      const agentId = buildApiAgentId(cleanTokenId)
      const defaultModel = options?.defaultModel?.trim()
      const shouldActivate = options?.activate !== false
      set((s) => {
        const nextAddedApi = s.addedApiTokenIds.includes(cleanTokenId)
          ? s.addedApiTokenIds
          : [...s.addedApiTokenIds, cleanTokenId]
        const nextModels = defaultModel
          ? { ...s.selectedModelByAgent, [agentId]: defaultModel }
          : s.selectedModelByAgent
        return {
          addedApiTokenIds: nextAddedApi,
          selectedModelByAgent: nextModels,
          onboardingAgentDetectDone: true,
          onboardingDetectModalOpen: false,
          pendingLegacyDetectedSync: false,
          ...(shouldActivate
            ? {
                activeAgentId: agentId,
                activeSessionId: null,
                activeDrawer: null,
                customAgentModalOpen: false
              }
            : {})
        }
      })
      persistSnapshot(get())
      return agentId
    },
    addCustomAgent: (input) => {
      const cleanName = input.name.trim() || '自定义代理'
      const entry: CocoCustomAgentEntry = {
        id: `custom-${Date.now()}`,
        name: cleanName,
        kind: input.kind,
        iconKind: 'custom',
        badgeText: normalizeCustomBadge(cleanName, input.badgeText),
        commandOrUrl: input.commandOrUrl?.trim() || undefined,
        builtIn: false,
        defaultModel: DEFAULT_MODEL_SENTINEL
      }
      set((s) => ({
        customAgents: [...s.customAgents, entry],
        activeAgentId: entry.id,
        // Why: activating a newly created custom agent must leave any unrelated historical/raw-vault session instead of binding the new composer to old messages.
        activeSessionId: null,
        activeDrawer: null,
        customAgentModalOpen: false,
        onboardingAgentDetectDone: true,
        onboardingDetectModalOpen: false,
        pendingLegacyDetectedSync: false
      }))
      persistSnapshot(get())
      return entry
    },
    removeAgent: (agentId, visibleOrderIds) => {
      let nextActiveAgentId = ''
      set((s) => {
        const currentIds = [
          ...s.addedBuiltinAgentIds,
          ...s.addedApiTokenIds.map(buildApiAgentId),
          ...s.customAgents.map((item) => item.id)
        ]
        // Why: when callers provide the currently visible sidebar order, never append disabled/hidden agents into fallback selection.
        const orderedBefore = visibleOrderIds !== undefined ? [...visibleOrderIds] : currentIds
        nextActiveAgentId = resolveNextActiveAgentAfterRemoval({
          removedId: agentId,
          currentActiveAgentId: s.activeAgentId,
          orderedVisibleIds: orderedBefore
        })
        const activeSession = s.recentSessions.find((item) => item.id === s.activeSessionId)
        const shouldClearSession = Boolean(
          nextActiveAgentId === '' ||
          s.activeAgentId === agentId ||
          (activeSession &&
            (activeSession.agentId === agentId || activeSession.agentId !== nextActiveAgentId))
        )
        const apiTokenId = parseApiTokenIdFromAgentId(agentId)
        const removedBuiltinId = apiTokenId ? null : normalizeBuiltinAgentId(agentId)
        const nextRemovedBuiltinIds =
          removedBuiltinId && !s.removedBuiltinAgentIds.includes(removedBuiltinId)
            ? [...s.removedBuiltinAgentIds, removedBuiltinId]
            : s.removedBuiltinAgentIds
        return {
          ...(apiTokenId
            ? { addedApiTokenIds: s.addedApiTokenIds.filter((id) => id !== apiTokenId) }
            : {
                addedBuiltinAgentIds: s.addedBuiltinAgentIds.filter((id) => id !== agentId),
                removedBuiltinAgentIds: nextRemovedBuiltinIds,
                discoveredBuiltinAgentIds: removedBuiltinId
                  ? s.discoveredBuiltinAgentIds.filter((id) => id !== removedBuiltinId)
                  : s.discoveredBuiltinAgentIds,
                customAgents: s.customAgents.filter((item) => item.id !== agentId)
              }),
          activeAgentId: nextActiveAgentId,
          pendingLegacyDetectedSync: false,
          ...(shouldClearSession ? { activeSessionId: null, activeDrawer: null } : {})
        }
      })
      persistSnapshot(get())
      return nextActiveAgentId
    },
    removeCustomAgent: (agentId) => {
      get().removeAgent(agentId)
    },
    completeOnboardingDetect: () => {
      set({ onboardingAgentDetectDone: true, onboardingDetectModalOpen: false })
      persistSnapshot(get())
    },
    setOnboardingDetectModalOpen: (open) => {
      if (open) {
        set({ onboardingDetectModalOpen: true })
        return
      }
      if (!get().onboardingAgentDetectDone) {
        set({ onboardingAgentDetectDone: true, onboardingDetectModalOpen: false })
        persistSnapshot(get())
        return
      }
      set({ onboardingDetectModalOpen: false })
    },
    syncLegacyDetectedAgents: (detectedIds, disabledTuiAgents) => {
      const state = get()
      if (!state.pendingLegacyDetectedSync) {
        return
      }
      const existingSet = new Set(state.addedBuiltinAgentIds)
      const removedSet = new Set(state.removedBuiltinAgentIds)
      const hasExplicitLegacyCliIntent =
        state.geminiChannel === 'cli' ||
        state.recentSessions.some((s) => s.agentId === 'gemini' && s.geminiChannel === 'cli')
      const normalizedDetected = detectedIds
        .map((raw) => normalizeBuiltinAgentId(raw))
        .filter((id): id is NonNullable<typeof id> => id !== null)
      const skipLegacyGeminiCli =
        !hasExplicitLegacyCliIntent &&
        (existingSet.has(GEMINI_DESKTOP_AGENT_ID) ||
          normalizedDetected.includes(GEMINI_DESKTOP_AGENT_ID))
      const extras: string[] = []
      for (const id of normalizedDetected) {
        if (id === 'gemini' && skipLegacyGeminiCli) {
          continue
        }
        if (
          !existingSet.has(id) &&
          !removedSet.has(id) &&
          (!isTuiAgent(id) || isTuiAgentEnabled(id, disabledTuiAgents))
        ) {
          existingSet.add(id)
          extras.push(id)
        }
      }
      set((s) => {
        const base = skipLegacyGeminiCli
          ? s.addedBuiltinAgentIds.filter((id) => id !== 'gemini')
          : s.addedBuiltinAgentIds
        return {
          addedBuiltinAgentIds: extras.length > 0 ? [...base, ...extras] : base,
          activeAgentId:
            skipLegacyGeminiCli && s.activeAgentId === 'gemini' && !s.activeSessionId
              ? GEMINI_DESKTOP_AGENT_ID
              : s.activeAgentId,
          pendingLegacyDetectedSync: false
        }
      })
      persistSnapshot(get())
    },
    reconcileAutoDetectedAgents: (detectedIds, disabledTuiAgents, platform) => {
      const state = get()
      const supportedSet = new Set<string>(listSupportedBuiltinCatalogAgents(platform))
      const existingSet = new Set<string>(state.addedBuiltinAgentIds)
      const removedSet = new Set<string>(state.removedBuiltinAgentIds)
      const seen = new Set<string>()
      const candidates: string[] = []
      for (const rawId of detectedIds) {
        const id = normalizeBuiltinAgentId(rawId)
        if (
          !id ||
          seen.has(id) ||
          !supportedSet.has(id) ||
          existingSet.has(id) ||
          removedSet.has(id) ||
          (isTuiAgent(id) && !isTuiAgentEnabled(id, disabledTuiAgents))
        ) {
          continue
        }
        seen.add(id)
        candidates.push(id)
      }

      const isFreshUnconfigured =
        !state.onboardingAgentDetectDone &&
        state.addedBuiltinAgentIds.length === 0 &&
        state.addedApiTokenIds.length === 0 &&
        state.customAgents.length === 0 &&
        state.removedBuiltinAgentIds.length === 0

      if (isFreshUnconfigured) {
        // Why: v1.2.33 restores the first-launch detection checklist modal so fresh installs
        // always let the user review and confirm detected agents instead of silently mutating the sidebar.
        return []
      }

      const unchanged =
        candidates.length === state.discoveredBuiltinAgentIds.length &&
        candidates.every((id, idx) => state.discoveredBuiltinAgentIds[idx] === id)
      if (!unchanged) {
        set({ discoveredBuiltinAgentIds: candidates })
      }
      return candidates
    },
    dismissDiscoveredBuiltinAgents: (agentIds) => {
      const cleanIds = sanitizeAddedBuiltinAgentIds(agentIds)
      if (cleanIds.length === 0) {
        return
      }
      const cleanSet = new Set<string>(cleanIds)
      set((s) => ({
        removedBuiltinAgentIds: [...new Set([...s.removedBuiltinAgentIds, ...cleanIds])],
        discoveredBuiltinAgentIds: s.discoveredBuiltinAgentIds.filter((id) => !cleanSet.has(id))
      }))
      persistSnapshot(get())
    }
  }
}
