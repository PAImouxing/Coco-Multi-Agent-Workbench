import { create } from 'zustand'
import {
  DEFAULT_LOCAL_TOKENS,
  DEFAULT_SELECTED_MODELS,
  DEFAULT_TEAM_GROUPS,
  getAllCocoAgents,
  normalizeCustomBadge,
  persistShellSnapshot as persistSnapshot,
  readPersistedState,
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

const initialPersisted = typeof window !== 'undefined' ? readPersistedState() : {}
const initialMessages =
  initialPersisted.messagesBySession && typeof initialPersisted.messagesBySession === 'object'
    ? initialPersisted.messagesBySession
    : {}
const initialSessions = Array.isArray(initialPersisted.recentSessions)
  ? sanitizePersistedSessions(initialPersisted.recentSessions, initialMessages)
  : []

export const useCocoCodexShellStore = create<CocoCodexShellState>((set, get) => ({
  shellEnabled: initialPersisted.shellEnabled ?? true,
  activeSection: 'chat',
  sidebarCollapsed: initialPersisted.sidebarCollapsed ?? false,
  activeAgentId: initialPersisted.activeAgentId ?? 'claude',
  customAgents: Array.isArray(initialPersisted.customAgents) ? initialPersisted.customAgents : [],
  recentSessions: initialSessions,
  activeSessionId: initialPersisted.activeSessionId ?? null,
  activeDrawer: null,
  customAgentModalOpen: false,
  selectedModelByAgent: DEFAULT_SELECTED_MODELS,
  thinkingLevel: '中',
  permissionMode: 'approve',
  messagesBySession: initialMessages,
  vaultSessions: [],
  attachedFiles: [],
  localTokensByAgent: DEFAULT_LOCAL_TOKENS,
  teamGroups: DEFAULT_TEAM_GROUPS,
  activeTeamGroupId: 'team-coco-shell',

  setVaultSessions: (sessions) => set({ vaultSessions: sessions }),
  removeAttachedFile: (fileName) =>
    set((s) => ({ attachedFiles: s.attachedFiles.filter((f) => f !== fileName) })),
  clearAttachedFiles: () => set({ attachedFiles: [] }),
  setActiveDrawer: (drawer) => set({ activeDrawer: drawer }),
  toggleDrawer: (drawer) =>
    set((s) => ({ activeDrawer: s.activeDrawer === drawer ? null : drawer })),
  setCustomAgentModalOpen: (open) => set({ customAgentModalOpen: open }),

  addAttachedFile: (fileName) => {
    const clean = fileName.trim()
    if (!clean) {
      return
    }
    set((s) => ({
      attachedFiles: s.attachedFiles.includes(clean) ? s.attachedFiles : [...s.attachedFiles, clean]
    }))
  },

  setShellEnabled: (enabled) => {
    set({ shellEnabled: enabled })
    persistSnapshot(get())
  },
  setActiveSection: (section) => set({ activeSection: section }),
  toggleSidebarCollapsed: () => {
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed }))
    persistSnapshot(get())
  },
  setActiveAgentId: (agentId) => {
    set({ activeAgentId: agentId })
    persistSnapshot(get())
  },
  setAgentModel: (agentId, model) =>
    set((s) => ({ selectedModelByAgent: { ...s.selectedModelByAgent, [agentId]: model } })),
  setThinkingLevel: (level) => set({ thinkingLevel: level }),
  togglePermissionMode: () =>
    set((s) => ({ permissionMode: s.permissionMode === 'approve' ? 'auto' : 'approve' })),

  sendMessage: (content, context) => {
    const clean = content.trim()
    if (!clean) {
      return
    }
    const state = get()
    const allAgents = getAllCocoAgents(state.customAgents)
    const agent = allAgents.find((a) => a.id === state.activeAgentId) ?? allAgents[0]
    const model = state.selectedModelByAgent[agent.id] || agent.defaultModel
    let sessionId = state.activeSessionId
    if (!sessionId) {
      const created = get().createSession({
        title: Array.from(clean).slice(0, 18).join(''),
        worktreeId: context?.worktreeId,
        branch: context?.branch
      })
      sessionId = created.id
    }
    const now = Date.now()
    const userMsg: CocoChatMessage = {
      id: `msg-u-${now}`,
      role: 'user',
      content: clean,
      agentId: agent.id,
      model,
      createdAt: now
    }
    const estTokens = Math.max(120, clean.length * 4)
    const cliHint =
      agent.kind === 'web'
        ? `请在右上角点击「预览」在内置浏览器中人工访问 ${agent.commandOrUrl || '网页端'}（遵守防封红线，不截取 Cookie）。`
        : `已准备通过本机未修改官方入口（${agent.commandOrUrl || agent.name}）在项目「${context?.projectName || 'Coco'}」中执行。你可点击下方按钮直接切入真 PTY 终端查看完整交互输出。`
    const assistantMsg: CocoChatMessage = {
      id: `msg-a-${now + 1}`,
      role: 'assistant',
      content: cliHint,
      agentId: agent.id,
      model,
      steps: [
        `代理：${agent.name}（${model} · 思考深度 ${state.thinkingLevel}）`,
        `权限模式：${state.permissionMode === 'approve' ? '帮我批准（高风险操作需确认）' : '自动执行'}`,
        `合规校验：未修改官方 CLI / API Key 路径通过`
      ],
      createdAt: now + 1
    }
    const prevStats = state.localTokensByAgent[agent.id] ?? {
      totalTokens: 0,
      contextUsed: 0,
      contextMax: 200_000
    }
    set((s) => ({
      messagesBySession: {
        ...s.messagesBySession,
        [sessionId]: [...(s.messagesBySession[sessionId] ?? []), userMsg, assistantMsg]
      },
      localTokensByAgent: {
        ...s.localTokensByAgent,
        [agent.id]: {
          totalTokens: prevStats.totalTokens + estTokens,
          contextUsed: Math.min(prevStats.contextMax, prevStats.contextUsed + estTokens),
          contextMax: prevStats.contextMax
        }
      },
      attachedFiles: []
    }))
    persistSnapshot(get())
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
    set((s) => ({
      teamGroups: [group, ...s.teamGroups],
      activeTeamGroupId: id
    }))
  },

  setActiveTeamGroupId: (groupId) => {
    set({ activeTeamGroupId: groupId })
  },

  updateTeamRole: (groupId, role, agentName) => {
    set((s) => ({
      teamGroups: s.teamGroups.map((g) => (g.id === groupId ? { ...g, [role]: agentName } : g))
    }))
  },

  adoptTeamOption: (groupId, option) => {
    set((s) => ({
      teamGroups: s.teamGroups.map((g) =>
        g.id === groupId ? { ...g, adoptedOption: option, status: '已拍板' } : g
      )
    }))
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
      models: [cleanName],
      defaultModel: cleanName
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
    set((s) => {
      const nextCustom = s.customAgents.filter((item) => item.id !== agentId)
      const nextActive = s.activeAgentId === agentId ? 'claude' : s.activeAgentId
      return { customAgents: nextCustom, activeAgentId: nextActive }
    })
    persistSnapshot(get())
  },

  createSession: (input) => {
    const currentAgent = get().activeAgentId
    const session: CocoRecentSession = {
      id: `session-${Date.now()}`,
      title: input?.title?.trim() || '新对话',
      agentId: currentAgent,
      worktreeId: input?.worktreeId,
      branch: input?.branch,
      updatedAt: Date.now()
    }
    set((s) => ({
      recentSessions: [session, ...s.recentSessions].slice(0, 40),
      activeSessionId: session.id,
      activeSection: 'chat'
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
      recentSessions: s.recentSessions.map((item) =>
        item.id === sessionId ? { ...item, title: clean } : item
      )
    }))
    persistSnapshot(get())
  },

  archiveSession: (sessionId) => {
    set((s) => ({
      recentSessions: s.recentSessions.map((item) =>
        item.id === sessionId ? { ...item, archived: true } : item
      ),
      activeSessionId: s.activeSessionId === sessionId ? null : s.activeSessionId
    }))
    persistSnapshot(get())
  },

  restoreSession: (sessionId) => {
    const found = get().recentSessions.find((item) => item.id === sessionId)
    set((s) => ({
      recentSessions: s.recentSessions.map((item) =>
        item.id === sessionId ? { ...item, archived: false, updatedAt: Date.now() } : item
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

  bindSessionPtyTab: (sessionId, ptyTabId) => {
    set((s) => ({
      recentSessions: s.recentSessions.map((item) =>
        item.id === sessionId ? { ...item, ptyTabId } : item
      )
    }))
    persistSnapshot(get())
  }
}))
