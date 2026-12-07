import { create } from 'zustand'
import {
  DEFAULT_MODEL_SENTINEL,
  DEFAULT_TEAM_GROUPS,
  getAllCocoAgents,
  normalizeCustomBadge,
  persistShellSnapshot as persistSnapshot,
  readPersistedState,
  sanitizePersistedCustomAgents,
  type CocoAgentEntry,
  type CocoChatMessage,
  type CocoCodexShellState,
  type CocoRecentSession,
  type CocoTeamGroup
} from './coco-codex-shell-types'
import {
  applyDeleteSession,
  applyOpenVaultSession,
  sanitizePersistedSessions
} from './coco-vault-session-actions'

export * from './coco-codex-shell-types'

const persisted = typeof window !== 'undefined' ? readPersistedState() : {}
const initialMessages =
  persisted.messagesBySession && typeof persisted.messagesBySession === 'object'
    ? persisted.messagesBySession
    : {}
const initialSessions = Array.isArray(persisted.recentSessions)
  ? sanitizePersistedSessions(persisted.recentSessions, initialMessages)
  : []
const initialModels =
  persisted.selectedModelByAgent && typeof persisted.selectedModelByAgent === 'object'
    ? persisted.selectedModelByAgent
    : {}

export const useCocoCodexShellStore = create<CocoCodexShellState>((set, get) => ({
  shellEnabled: persisted.shellEnabled ?? true,
  activeSection: 'chat',
  sidebarCollapsed: persisted.sidebarCollapsed ?? false,
  activeAgentId: persisted.activeAgentId ?? 'claude',
  customAgents: sanitizePersistedCustomAgents(persisted.customAgents),
  recentSessions: initialSessions,
  activeSessionId: persisted.activeSessionId ?? null,
  activeDrawer: null,
  customAgentModalOpen: false,
  selectedModelByAgent: initialModels,
  thinkingLevel:
    persisted.thinkingLevel === '低' || persisted.thinkingLevel === '高'
      ? persisted.thinkingLevel
      : '中',
  permissionMode: persisted.permissionMode === 'auto' ? 'auto' : 'approve',
  messagesBySession: initialMessages,
  vaultSessions: [],
  attachedFiles: [],
  teamGroups: DEFAULT_TEAM_GROUPS,
  activeTeamGroupId: 'team-coco-shell',

  setVaultSessions: (sessions) => set({ vaultSessions: sessions }),
  removeAttachedFile: (filePath) =>
    set((s) => ({ attachedFiles: s.attachedFiles.filter((f) => f.path !== filePath) })),
  clearAttachedFiles: () => set({ attachedFiles: [] }),
  setActiveDrawer: (drawer) => set({ activeDrawer: drawer }),
  toggleDrawer: (drawer) =>
    set((s) => ({ activeDrawer: s.activeDrawer === drawer ? null : drawer })),
  setCustomAgentModalOpen: (open) => set({ customAgentModalOpen: open }),
  setActiveSection: (section) => set({ activeSection: section }),
  setActiveTeamGroupId: (groupId) => set({ activeTeamGroupId: groupId }),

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
  setShellEnabled: (enabled) => {
    set({ shellEnabled: enabled })
    persistSnapshot(get())
  },
  toggleSidebarCollapsed: () => {
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed }))
    persistSnapshot(get())
  },
  setActiveAgentId: (agentId) => {
    set({ activeAgentId: agentId })
    persistSnapshot(get())
  },
  setAgentModel: (agentId, modelId) => {
    set((s) => ({ selectedModelByAgent: { ...s.selectedModelByAgent, [agentId]: modelId } }))
    persistSnapshot(get())
  },
  setThinkingLevel: (level) => {
    set({ thinkingLevel: level })
    persistSnapshot(get())
  },
  togglePermissionMode: () => {
    set((s) => ({ permissionMode: s.permissionMode === 'approve' ? 'auto' : 'approve' }))
    persistSnapshot(get())
  },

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

  addTeamGroup: (input) => {
    const id = `team-${Date.now()}`
    const group: CocoTeamGroup = {
      id,
      name: input.name.trim() || '新并行协同群',
      projectName: input.projectName.trim() || 'Coco',
      commander: 'Claude Code',
      advisor: 'Antigravity',
      executor: 'Codex',
      status: '并行比稿中',
      adoptedOption: null
    }
    set((s) => ({ teamGroups: [group, ...s.teamGroups], activeTeamGroupId: id }))
  },
  updateTeamRole: (groupId, role, agentName) =>
    set((s) => ({
      teamGroups: s.teamGroups.map((g) => (g.id === groupId ? { ...g, [role]: agentName } : g))
    })),
  adoptTeamOption: (groupId, option) =>
    set((s) => ({
      teamGroups: s.teamGroups.map((g) =>
        g.id === groupId ? { ...g, adoptedOption: option, status: '已拍板' } : g
      )
    })),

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

  createSession: (input) => {
    const session: CocoRecentSession = {
      id: `session-${Date.now()}`,
      title: input?.title?.trim() || '新对话',
      agentId: get().activeAgentId,
      worktreeId: input?.worktreeId,
      branch: input?.branch,
      updatedAt: Date.now()
    }
    set((s) => ({
      recentSessions: [session, ...s.recentSessions].slice(0, 40),
      activeSessionId: session.id,
      activeSection: 'chat',
      activeDrawer: null
    }))
    persistSnapshot(get())
    return session
  },
  openVaultSession: (vaultSession, mappedAgentId) => {
    set((s) =>
      applyOpenVaultSession(s.recentSessions, s.messagesBySession, vaultSession, mappedAgentId)
    )
    persistSnapshot(get())
  },
  selectSession: (sessionId) => {
    const found = get().recentSessions.find((item) => item.id === sessionId)
    set((s) => ({
      activeSessionId: sessionId,
      activeSection: 'chat',
      activeAgentId: found ? found.agentId : s.activeAgentId
    }))
    persistSnapshot(get())
  },
  renameSession: (sessionId, title) => {
    const clean = title.trim()
    if (!clean) {
      return
    }
    set((s) => ({
      recentSessions: s.recentSessions.map((i) => (i.id === sessionId ? { ...i, title: clean } : i))
    }))
    persistSnapshot(get())
  },
  archiveSession: (sessionId) => {
    set((s) => ({
      recentSessions: s.recentSessions.map((i) =>
        i.id === sessionId ? { ...i, archived: true } : i
      ),
      activeSessionId: s.activeSessionId === sessionId ? null : s.activeSessionId,
      activeDrawer: s.activeSessionId === sessionId ? null : s.activeDrawer
    }))
    persistSnapshot(get())
  },
  restoreSession: (sessionId) => {
    const found = get().recentSessions.find((item) => item.id === sessionId)
    set((s) => ({
      recentSessions: s.recentSessions.map((i) =>
        i.id === sessionId ? { ...i, archived: false, updatedAt: Date.now() } : i
      ),
      activeSessionId: sessionId,
      activeAgentId: found ? found.agentId : s.activeAgentId,
      activeSection: 'chat'
    }))
    persistSnapshot(get())
  },
  deleteSession: (sessionId) => {
    set((s) =>
      applyDeleteSession(s.recentSessions, s.messagesBySession, s.activeSessionId, sessionId)
    )
    persistSnapshot(get())
  },
  removeVaultSessionById: (vaultId) =>
    set((s) => ({
      vaultSessions: s.vaultSessions.filter((vs) => (vs.id || vs.sessionId) !== vaultId)
    })),
  bindSessionNativeTab: (sessionId, nativeTabId) => {
    set((s) => ({
      recentSessions: s.recentSessions.map((i) => (i.id === sessionId ? { ...i, nativeTabId } : i))
    }))
    persistSnapshot(get())
  },
  bindSessionPtyTab: (sessionId, ptyTabId) => {
    set((s) => ({
      recentSessions: s.recentSessions.map((i) => (i.id === sessionId ? { ...i, ptyTabId } : i))
    }))
    persistSnapshot(get())
  },
  markSessionPtyStarted: (sessionId) => {
    set((s) => ({
      recentSessions: s.recentSessions.map((i) =>
        i.id === sessionId ? { ...i, ptyStarted: true } : i
      )
    }))
    persistSnapshot(get())
  }
}))
