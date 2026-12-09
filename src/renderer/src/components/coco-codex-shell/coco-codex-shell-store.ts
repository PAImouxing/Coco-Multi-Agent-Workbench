import { create } from 'zustand'
import {
  clampCocoSidebarWidth,
  DEFAULT_MODEL_SENTINEL,
  DEFAULT_SIDEBAR_WIDTH,
  getAllCocoAgents,
  normalizeCustomBadge,
  persistShellSnapshot as persistSnapshot,
  readPersistedState,
  sanitizePersistedCustomAgents,
  sanitizePersistedHiddenVaultKeys,
  type CocoAgentEntry,
  type CocoChatMessage,
  type CocoCodexShellState,
  type CocoRecentSession
} from './coco-codex-shell-types'
import {
  applyArchiveVaultSession,
  applyDeleteSession,
  applyHideVaultSessions,
  applyOpenVaultSession,
  filterVaultSessionsById,
  pruneOrphanVaultMessages,
  sanitizePersistedSessions
} from './coco-vault-session-actions'

export * from './coco-codex-shell-types'

const persisted = typeof window !== 'undefined' ? readPersistedState() : {}
const rawInitialMessages =
  persisted.messagesBySession && typeof persisted.messagesBySession === 'object'
    ? persisted.messagesBySession
    : {}
const initialSessions = Array.isArray(persisted.recentSessions)
  ? sanitizePersistedSessions(persisted.recentSessions, rawInitialMessages)
  : []
const initialMessages = pruneOrphanVaultMessages(initialSessions, rawInitialMessages)
const initialHiddenVaultKeys = sanitizePersistedHiddenVaultKeys(persisted.hiddenVaultKeys)
const initialActiveSessionId =
  persisted.activeSessionId &&
  (initialSessions.some((item) => item.id === persisted.activeSessionId) ||
    !persisted.activeSessionId.startsWith('vault:'))
    ? persisted.activeSessionId
    : null
const initialModels =
  persisted.selectedModelByAgent && typeof persisted.selectedModelByAgent === 'object'
    ? persisted.selectedModelByAgent
    : {}

const persist = (fn: () => void, get: () => CocoCodexShellState): void => {
  fn()
  persistSnapshot(get())
}

export const useCocoCodexShellStore = create<CocoCodexShellState>((set, get) => ({
  // 永久锁定纯净 Coco v2 外壳（彻底移除经典外壳单向死锁）
  shellEnabled: true,
  activeSection: 'chat',
  activeSettingsTab: 'network',
  sidebarCollapsed: persisted.sidebarCollapsed ?? false,
  sidebarWidth:
    typeof persisted.sidebarWidth === 'number'
      ? clampCocoSidebarWidth(persisted.sidebarWidth)
      : DEFAULT_SIDEBAR_WIDTH,
  activeAgentId: persisted.activeAgentId ?? 'claude',
  customAgents: sanitizePersistedCustomAgents(persisted.customAgents),
  recentSessions: initialSessions,
  hiddenVaultKeys: initialHiddenVaultKeys,
  activeSessionId: initialActiveSessionId,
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

  setVaultSessions: (sessions) => set({ vaultSessions: sessions }),
  removeAttachedFile: (filePath) =>
    set((s) => ({ attachedFiles: s.attachedFiles.filter((f) => f.path !== filePath) })),
  clearAttachedFiles: () => set({ attachedFiles: [] }),
  setActiveDrawer: (drawer) => set({ activeDrawer: drawer }),
  toggleDrawer: (drawer) =>
    set((s) => ({ activeDrawer: s.activeDrawer === drawer ? null : drawer })),
  setCustomAgentModalOpen: (open) => set({ customAgentModalOpen: open }),
  setActiveSection: (section) => set({ activeSection: section }),
  setActiveSettingsTab: (tab) => set({ activeSettingsTab: tab }),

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
  setActiveAgentId: (agentId) => persist(() => set({ activeAgentId: agentId }), get),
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
    set(() => applyOpenVaultSession(vaultSession, mappedAgentId))
    persistSnapshot(get())
  },
  archiveVaultSession: (vaultSession, mappedAgentId, label) => {
    set((s) =>
      applyArchiveVaultSession(
        s.recentSessions,
        s.activeSessionId,
        s.activeDrawer,
        vaultSession,
        mappedAgentId,
        label
      )
    )
    persistSnapshot(get())
  },
  hideVaultSessions: (keys) => {
    const next = applyHideVaultSessions(
      get().hiddenVaultKeys,
      get().vaultSessions,
      get().activeSessionId,
      get().activeDrawer,
      keys
    )
    if (!next) {
      return
    }
    set(next)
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
    set((s) => ({ vaultSessions: filterVaultSessionsById(s.vaultSessions, vaultId) })),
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
