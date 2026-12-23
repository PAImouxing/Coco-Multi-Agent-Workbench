import { create } from 'zustand'
import {
  GEMINI_DESKTOP_BUILTIN_AGENT,
  getVisibleCocoAgents,
  isGeminiDesktopAgentId
} from './coco-agent-catalog'
import {
  buildTokenEndpointFingerprint,
  parseApiTokenIdFromAgentId,
  useCocoApiTokensStore
} from './coco-api-tokens-client'
import {
  clampCocoSidebarWidth,
  DEFAULT_MODEL_SENTINEL,
  normalizeCocoThinkingLevel,
  persistShellSnapshot as persistSnapshot,
  type CocoChatMessage,
  type CocoCodexShellState
} from './coco-codex-shell-types'
import { loadInitialShellSlice } from './coco-codex-shell-persistence'
import { createCocoShellAgentActions } from './coco-codex-shell-agent-actions'
import { createCocoShellMessageActions } from './coco-codex-shell-message-actions'
import { createCocoShellSessionActions } from './coco-codex-shell-session-actions'
import { resolveGeminiRecordMessageMeta } from './coco-gemini-channels'

export * from './coco-codex-shell-types'
export * from './coco-agent-catalog'
export { pickDefaultTeamRoles, resolveSupportedNativeBotAgent } from './coco-agent-migration'

const initial = loadInitialShellSlice()

const persist = (fn: () => void, get: () => CocoCodexShellState): void => {
  fn()
  persistSnapshot(get())
}

export const useCocoCodexShellStore = create<CocoCodexShellState>((set, get) => ({
  // 永久锁定纯净 Coco v2 外壳（彻底移除经典外壳单向死锁）
  shellEnabled: true,
  activeSection: 'chat',
  activeCustomizeTab: 'skills',
  activeSettingsTab: 'network',
  activeTeamArea: 'group',
  activePipelineId: null,
  botPipelines: [],
  newBotTeamModalOpen: false,
  selectedTeamMemberId: null,
  ...initial,
  discoveredBuiltinAgentIds: [],
  activeDrawer: null,
  customAgentModalOpen: false,
  customAgentModalInitialTab: 'builtin',
  pendingComposerDraft: null,
  vaultSessions: [],
  attachedFiles: [],

  setVaultSessions: (sessions) => set({ vaultSessions: sessions }),
  removeAttachedFile: (filePath) =>
    set((s) => ({ attachedFiles: s.attachedFiles.filter((f) => f.path !== filePath) })),
  clearAttachedFiles: () => set({ attachedFiles: [] }),
  setActiveDrawer: (drawer) => set({ activeDrawer: drawer }),
  toggleDrawer: (drawer) =>
    set((s) => ({ activeDrawer: s.activeDrawer === drawer ? null : drawer })),
  setCustomAgentModalOpen: (open) => set({ customAgentModalOpen: open }),
  openAddAgentModal: (tab = 'builtin') =>
    set({ customAgentModalInitialTab: tab, customAgentModalOpen: true }),
  setActiveSection: (section) => set({ activeSection: section }),
  setActiveCustomizeTab: (tab) => set({ activeCustomizeTab: tab }),
  setActiveSettingsTab: (tab) => set({ activeSettingsTab: tab }),
  setActiveTeamArea: (area) => set({ activeTeamArea: area }),
  setActivePipelineId: (id) => set({ activePipelineId: id }),
  setBotPipelines: (pipelines) =>
    set((s) => ({
      botPipelines: pipelines,
      activePipelineId:
        s.activePipelineId && pipelines.some((item) => item.id === s.activePipelineId)
          ? s.activePipelineId
          : (pipelines[0]?.id ?? null)
    })),
  setNewBotTeamModalOpen: (open) => set({ newBotTeamModalOpen: open }),
  setSelectedTeamMemberId: (memberId) => set({ selectedTeamMemberId: memberId }),

  addAttachedFile: (file) => {
    const cleanPath = file.path.trim()
    if (cleanPath) {
      set((s) => ({
        attachedFiles: s.attachedFiles.some((item) => item.path === cleanPath)
          ? s.attachedFiles
          : [...s.attachedFiles, { ...file, path: cleanPath }]
      }))
    }
  },
  setShellEnabled: (_enabled) => persist(() => set({ shellEnabled: true }), get),
  toggleSidebarCollapsed: () =>
    persist(() => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })), get),
  setSidebarWidth: (width) =>
    persist(() => set({ sidebarWidth: clampCocoSidebarWidth(width) }), get),
  setActiveAgentId: (agentId) =>
    persist(
      () =>
        set((s) => {
          const activeSession = s.recentSessions.find((item) => item.id === s.activeSessionId)
          // Why: switching agents while viewing another agent's chat (including raw vault previews not in recentSessions) should open a fresh chat for the target agent instead of locking or misbinding the composer.
          const shouldClearSession = Boolean(
            s.activeSessionId &&
            (activeSession ? activeSession.agentId !== agentId : s.activeAgentId !== agentId)
          )
          return {
            activeAgentId: agentId,
            ...(shouldClearSession ? { activeSessionId: null, activeDrawer: null } : {})
          }
        }),
      get
    ),
  setAgentModel: (agentId, modelId) =>
    persist(
      () =>
        set((s) => ({ selectedModelByAgent: { ...s.selectedModelByAgent, [agentId]: modelId } })),
      get
    ),
  setSessionModel: (sessionId, modelId, options) =>
    persist(
      () =>
        set((s) => {
          const target = s.recentSessions.find((item) => item.id === sessionId)
          return {
            recentSessions: s.recentSessions.map((item) =>
              item.id === sessionId ? { ...item, modelId } : item
            ),
            ...(target && options?.syncAgentDefault !== false
              ? { selectedModelByAgent: { ...s.selectedModelByAgent, [target.agentId]: modelId } }
              : {})
          }
        }),
      get
    ),
  setAgentFastMode: (agentId, enabled) =>
    persist(
      () =>
        set((s) => {
          const { [agentId]: _removed, ...rest } = s.fastModeByAgent
          return { fastModeByAgent: enabled ? { ...rest, [agentId]: true } : rest }
        }),
      get
    ),
  setThinkingLevel: (level) =>
    persist(() => set({ thinkingLevel: normalizeCocoThinkingLevel(level) }), get),
  togglePermissionMode: () =>
    persist(
      () => set((s) => ({ permissionMode: s.permissionMode === 'approve' ? 'auto' : 'approve' })),
      get
    ),
  setCrossReviewGuardMode: (mode) => persist(() => set({ crossReviewGuardMode: mode }), get),
  setPendingComposerDraft: (text, key) =>
    set({ pendingComposerDraft: { id: Date.now(), text, key } }),
  consumePendingComposerDraft: (id) =>
    set((s) => (s.pendingComposerDraft?.id === id ? { pendingComposerDraft: null } : s)),

  // 仅记录真实用户发送消息并确保会话存在，绝不伪造假助手回复、假步骤或假 Token 估算
  recordUserMessage: (content, context) => {
    const clean = content.trim()
    if (!clean) {
      return null
    }
    const state = get()
    const visibleAgents = getVisibleCocoAgents({
      addedBuiltinAgentIds: state.addedBuiltinAgentIds,
      addedApiTokenIds: state.addedApiTokenIds,
      apiTokens: useCocoApiTokensStore.getState().tokens,
      customAgents: state.customAgents
    })
    const targetAgentId = context?.agentId ?? state.activeAgentId
    const targetGeminiChannel = context?.geminiChannel ?? state.geminiChannel
    const agent =
      visibleAgents.find((a) => a.id === targetAgentId) ??
      (isGeminiDesktopAgentId(targetAgentId) ? GEMINI_DESKTOP_BUILTIN_AGENT : undefined)
    const lookupSessionId = context?.strictSessionTarget ? context.sessionId : state.activeSessionId
    let session = state.recentSessions.find((item) => item.id === lookupSessionId) ?? null
    if (context?.strictSessionTarget && context.expectExistingSession && !session) {
      return null
    }
    if (!agent || agent.kind === 'web') {
      return null
    }
    const isEffectiveApi =
      agent.kind === 'api' || (agent.id === 'gemini' && targetGeminiChannel === 'api')
    const isGeminiDesktopBridge =
      isGeminiDesktopAgentId(agent.id) ||
      agent.kind === 'desktop' ||
      (agent.id === 'gemini' && targetGeminiChannel === 'desktop-bridge')
    if (
      session &&
      (session.agentId !== agent.id ||
        (!isEffectiveApi && !isGeminiDesktopBridge && session.worktreeId !== context?.worktreeId))
    ) {
      if (context?.strictSessionTarget) {
        return null
      }
      session = null
    }
    const existingHistoryCount = session ? (state.messagesBySession[session.id]?.length ?? 0) : 0
    const allTokens = useCocoApiTokensStore.getState().tokens
    const geminiPolicy = resolveGeminiRecordMessageMeta({
      agentId: agent.id,
      geminiChannel: targetGeminiChannel,
      activeSession: session,
      existingHistoryCount,
      apiTokens: allTokens,
      desktopBridgeConsentAccepted: state.geminiDesktopBridgeConsent.accepted
    })
    if (geminiPolicy.blocked) {
      return null
    }
    const tokenId = agent.apiTokenId ?? parseApiTokenIdFromAgentId(agent.id)
    const matchedToken = geminiPolicy.isGeminiApi
      ? geminiPolicy.geminiApiToken
      : tokenId
        ? (allTokens.find((item) => item.id === tokenId) ?? null)
        : null
    const currentApiFingerprint =
      isEffectiveApi && matchedToken ? buildTokenEndpointFingerprint(matchedToken) : undefined
    if (
      isEffectiveApi &&
      session &&
      ((existingHistoryCount > 0 && !session.apiEndpointFingerprint) ||
        (session.apiEndpointFingerprint &&
          currentApiFingerprint &&
          session.apiEndpointFingerprint !== currentApiFingerprint))
    ) {
      return null
    }
    const model = isGeminiDesktopBridge
      ? '跟随网页端当前模型'
      : session?.modelId ||
        state.selectedModelByAgent[agent.id] ||
        agent.defaultModel ||
        DEFAULT_MODEL_SENTINEL
    if (!session) {
      session = get().createSession({
        id: context?.sessionId,
        title: Array.from(clean).slice(0, 18).join(''),
        worktreeId: context?.worktreeId,
        branch: context?.branch,
        modelId: model,
        agentId: agent.id,
        geminiChannel: targetGeminiChannel,
        activate: context?.activateOnCreate
      })
    }
    const sessionId = session.id
    const now = Date.now()
    const apiFingerprint =
      isEffectiveApi && !session.apiEndpointFingerprint && existingHistoryCount === 0
        ? currentApiFingerprint
        : undefined
    const userMsg: CocoChatMessage = {
      id: `msg-u-${now}`,
      role: 'user',
      content: clean,
      agentId: agent.id,
      model,
      createdAt: now
    }
    set((s) => ({
      recentSessions: s.recentSessions.map((i) =>
        i.id === sessionId
          ? {
              ...i,
              updatedAt: now,
              ...(apiFingerprint ? { apiEndpointFingerprint: apiFingerprint } : {}),
              ...(geminiPolicy.geminiChannel && !i.geminiChannel
                ? { geminiChannel: geminiPolicy.geminiChannel }
                : {}),
              ...(geminiPolicy.geminiAccountRef &&
              (!i.geminiAccountRef || existingHistoryCount === 0)
                ? { geminiAccountRef: geminiPolicy.geminiAccountRef }
                : {})
            }
          : i
      ),
      messagesBySession: {
        ...s.messagesBySession,
        [sessionId]: [...(s.messagesBySession[sessionId] ?? []), userMsg]
      },
      attachedFiles: []
    }))
    persistSnapshot(get())
    return get().recentSessions.find((item) => item.id === sessionId) ?? session
  },

  ...createCocoShellMessageActions(set, get),
  ...createCocoShellAgentActions(set, get),
  ...createCocoShellSessionActions(set, get)
}))
