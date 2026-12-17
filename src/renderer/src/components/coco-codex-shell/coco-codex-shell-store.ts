import { create } from 'zustand'
import { getVisibleCocoAgents } from './coco-agent-catalog'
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
    if (!cleanPath) {
      return
    }
    set((s) => ({
      attachedFiles: s.attachedFiles.some((item) => item.path === cleanPath)
        ? s.attachedFiles
        : [...s.attachedFiles, { ...file, path: cleanPath }]
    }))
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
          const shouldSyncAgent = options?.syncAgentDefault !== false
          return {
            recentSessions: s.recentSessions.map((item) =>
              item.id === sessionId ? { ...item, modelId } : item
            ),
            ...(target && shouldSyncAgent
              ? {
                  selectedModelByAgent: {
                    ...s.selectedModelByAgent,
                    [target.agentId]: modelId
                  }
                }
              : {})
          }
        }),
      get
    ),
  setAgentFastMode: (agentId, enabled) =>
    persist(
      () =>
        set((s) => {
          const next = { ...s.fastModeByAgent }
          if (enabled) {
            next[agentId] = true
          } else {
            delete next[agentId]
          }
          return { fastModeByAgent: next }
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
    const agent = visibleAgents.find((a) => a.id === state.activeAgentId)
    let session = state.recentSessions.find((item) => item.id === state.activeSessionId) ?? null
    if (!agent || agent.kind === 'web') {
      return null
    }
    const isEffectiveApi =
      agent.kind === 'api' || (agent.id === 'gemini' && state.geminiChannel === 'api')
    if (
      session &&
      (session.agentId !== agent.id ||
        (!isEffectiveApi && session.worktreeId !== context?.worktreeId))
    ) {
      session = null
    }
    const existingHistoryCount = session ? (state.messagesBySession[session.id]?.length ?? 0) : 0
    const allTokens = useCocoApiTokensStore.getState().tokens
    const geminiPolicy = resolveGeminiRecordMessageMeta({
      agentId: agent.id,
      geminiChannel: state.geminiChannel,
      activeSession: session,
      existingHistoryCount,
      apiTokens: allTokens
    })
    if (geminiPolicy.blocked) {
      return null
    }
    const currentApiFingerprint = isEffectiveApi
      ? (() => {
          const matched = geminiPolicy.isGeminiApi
            ? geminiPolicy.geminiApiToken
            : (() => {
                const tokenId = agent.apiTokenId ?? parseApiTokenIdFromAgentId(agent.id)
                return tokenId ? (allTokens.find((item) => item.id === tokenId) ?? null) : null
              })()
          return matched ? buildTokenEndpointFingerprint(matched) : undefined
        })()
      : undefined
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
    const model =
      session?.modelId ||
      state.selectedModelByAgent[agent.id] ||
      agent.defaultModel ||
      DEFAULT_MODEL_SENTINEL
    if (!session) {
      session = get().createSession({
        title: Array.from(clean).slice(0, 18).join(''),
        worktreeId: context?.worktreeId,
        branch: context?.branch,
        modelId: model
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

  appendAssistantMessage: (sessionId, msg) => {
    // 防止已删除会话在迟到回调中把孤立消息写回 localStorage
    if (!get().recentSessions.some((item) => item.id === sessionId)) {
      return
    }
    const now = msg.createdAt ?? Date.now()
    const assistantMsg: CocoChatMessage = {
      id: msg.id ?? `msg-a-${now}`,
      role: 'assistant',
      content: msg.content,
      ...(msg.reasoning ? { reasoning: msg.reasoning } : {}),
      ...(msg.error ? { error: msg.error } : {}),
      agentId: msg.agentId,
      model: msg.model,
      createdAt: now
    }
    set((s) => ({
      recentSessions: s.recentSessions.map((i) =>
        i.id === sessionId ? { ...i, updatedAt: now } : i
      ),
      messagesBySession: {
        ...s.messagesBySession,
        [sessionId]: [...(s.messagesBySession[sessionId] ?? []), assistantMsg]
      }
    }))
    persistSnapshot(get())
  },

  ...createCocoShellAgentActions(set, get),
  ...createCocoShellSessionActions(set, get)
}))
