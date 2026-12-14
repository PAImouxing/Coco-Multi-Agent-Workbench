import { create } from 'zustand'
import {
  clampCocoSidebarWidth,
  DEFAULT_MODEL_SENTINEL,
  getAllCocoAgents,
  normalizeCustomBadge,
  persistShellSnapshot as persistSnapshot,
  type CocoAgentEntry,
  type CocoChatMessage,
  type CocoCodexShellState
} from './coco-codex-shell-types'
import { loadInitialShellSlice } from './coco-codex-shell-persistence'
import { createCocoShellSessionActions } from './coco-codex-shell-session-actions'

export * from './coco-codex-shell-types'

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
          // Why: switching agents while viewing another agent's chat should open a fresh chat for the target agent instead of locking the composer.
          const shouldClearSession = Boolean(activeSession && activeSession.agentId !== agentId)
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
  setThinkingLevel: (level) => persist(() => set({ thinkingLevel: level }), get),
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
    const allAgents = getAllCocoAgents(state.customAgents)
    const agent = allAgents.find((a) => a.id === state.activeAgentId) ?? allAgents[0]
    const model = state.selectedModelByAgent[agent.id] || DEFAULT_MODEL_SENTINEL
    let session = state.recentSessions.find((item) => item.id === state.activeSessionId) ?? null
    if (agent.kind === 'web' || agent.id !== state.activeAgentId) {
      return null
    }
    if (session && (session.agentId !== agent.id || session.worktreeId !== context?.worktreeId)) {
      session = null
    }
    if (!session) {
      session = get().createSession({
        title: Array.from(clean).slice(0, 18).join(''),
        worktreeId: context?.worktreeId,
        branch: context?.branch
      })
    }
    const sessionId = session.id
    const now = Date.now()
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
        i.id === sessionId ? { ...i, updatedAt: now } : i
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

  addCustomAgent: (input) => {
    const cleanName = input.name.trim() || '自定义代理'
    const entry: CocoAgentEntry = {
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
      customAgentModalOpen: false
    }))
    persistSnapshot(get())
    return entry
  },
  removeCustomAgent: (agentId) => {
    set((s) => ({
      customAgents: s.customAgents.filter((item) => item.id !== agentId),
      activeAgentId: s.activeAgentId === agentId ? 'claude' : s.activeAgentId
    }))
    persistSnapshot(get())
  },

  ...createCocoShellSessionActions(set, get)
}))
