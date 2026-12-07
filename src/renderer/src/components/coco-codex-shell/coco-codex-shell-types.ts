import type {
  AiVaultAgent,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'

export const DEFAULT_MODEL_SENTINEL = '__cli_default__'

export type CocoShellSection = 'chat' | 'team' | 'automations' | 'customize' | 'settings'
export type CocoAgentKind = 'cli' | 'web'
export type CocoAgentIconKind = 'claude' | 'codex' | 'antigravity' | 'gemini' | 'custom'
export type CocoDrawerKind = 'diff' | 'terminal' | 'preview' | 'native-chat' | null
export type CocoThinkingLevel = '低' | '中' | '高'
export type CocoPermissionMode = 'approve' | 'auto'

export type CocoAttachedFile = {
  name: string
  path: string
  hasAbsolutePath: boolean
}

export type CocoChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  agentId: string
  model: string
  createdAt: number
}

export type CocoTeamGroup = {
  id: string
  name: string
  projectName: string
  commander: string
  advisor: string
  executor: string
  status: '并行比稿中' | '等待终审' | '已拍板'
  adoptedOption: 'A' | 'B' | null
}

export type CocoAgentEntry = {
  id: string
  name: string
  kind: CocoAgentKind
  iconKind: CocoAgentIconKind
  badgeText?: string
  commandOrUrl?: string
  builtIn: boolean
  defaultModel: string
}

export type CocoRecentSession = {
  id: string
  title: string
  agentId: string
  worktreeId?: string
  branch?: string
  nativeTabId?: string
  ptyTabId?: string
  ptyStarted?: boolean
  vaultSessionId?: string
  vaultAgent?: AiVaultAgent
  vaultFilePath?: string
  vaultExecutionHostId?: ExecutionHostId
  resumeCommand?: string
  updatedAt: number
  archived?: boolean
}

export type PersistedShellState = {
  shellEnabled: boolean
  sidebarCollapsed: boolean
  activeAgentId: string
  customAgents: CocoAgentEntry[]
  recentSessions: CocoRecentSession[]
  activeSessionId: string | null
  messagesBySession: Record<string, CocoChatMessage[]>
  selectedModelByAgent: Record<string, string>
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
}

export type CocoCodexShellState = {
  shellEnabled: boolean
  activeSection: CocoShellSection
  sidebarCollapsed: boolean
  activeAgentId: string
  customAgents: CocoAgentEntry[]
  recentSessions: CocoRecentSession[]
  activeSessionId: string | null
  activeDrawer: CocoDrawerKind
  customAgentModalOpen: boolean
  selectedModelByAgent: Record<string, string>
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
  messagesBySession: Record<string, CocoChatMessage[]>
  teamGroups: CocoTeamGroup[]
  activeTeamGroupId: string
  vaultSessions: AiVaultSession[]
  attachedFiles: CocoAttachedFile[]
  setVaultSessions: (sessions: AiVaultSession[]) => void
  addAttachedFile: (file: CocoAttachedFile) => void
  removeAttachedFile: (filePath: string) => void
  clearAttachedFiles: () => void
  setShellEnabled: (enabled: boolean) => void
  setActiveSection: (section: CocoShellSection) => void
  toggleSidebarCollapsed: () => void
  setActiveAgentId: (agentId: string) => void
  setAgentModel: (agentId: string, modelId: string) => void
  setThinkingLevel: (level: CocoThinkingLevel) => void
  togglePermissionMode: () => void
  recordUserMessage: (
    content: string,
    context?: { worktreeId?: string; branch?: string }
  ) => CocoRecentSession | null
  addTeamGroup: (input: { name: string; projectName: string }) => void
  setActiveTeamGroupId: (groupId: string) => void
  updateTeamRole: (
    groupId: string,
    role: 'commander' | 'advisor' | 'executor',
    agentName: string
  ) => void
  adoptTeamOption: (groupId: string, option: 'A' | 'B') => void
  addCustomAgent: (input: {
    name: string
    kind: CocoAgentKind
    badgeText?: string
    commandOrUrl?: string
  }) => CocoAgentEntry
  removeCustomAgent: (agentId: string) => void
  createSession: (input?: {
    title?: string
    worktreeId?: string
    branch?: string
  }) => CocoRecentSession
  openVaultSession: (session: AiVaultSession, mappedAgentId: string) => void
  selectSession: (sessionId: string) => void
  renameSession: (sessionId: string, title: string) => void
  archiveSession: (sessionId: string) => void
  restoreSession: (sessionId: string) => void
  deleteSession: (sessionId: string) => void
  removeVaultSessionById: (vaultId: string) => void
  bindSessionNativeTab: (sessionId: string, nativeTabId: string) => void
  bindSessionPtyTab: (sessionId: string, ptyTabId: string) => void
  markSessionPtyStarted: (sessionId: string) => void
  setActiveDrawer: (drawer: CocoDrawerKind) => void
  toggleDrawer: (drawer: Exclude<CocoDrawerKind, null>) => void
  setCustomAgentModalOpen: (open: boolean) => void
}

const STORAGE_KEY = 'coco-codex-shell-v2'

export const BUILTIN_COCO_AGENTS: CocoAgentEntry[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    kind: 'cli',
    iconKind: 'claude',
    commandOrUrl: 'claude',
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  },
  {
    id: 'codex',
    name: 'Codex',
    kind: 'cli',
    iconKind: 'codex',
    commandOrUrl: 'codex',
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    kind: 'cli',
    iconKind: 'antigravity',
    commandOrUrl: 'agy -p',
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  },
  {
    id: 'gemini-web',
    name: 'Gemini 网页端',
    kind: 'web',
    iconKind: 'gemini',
    commandOrUrl: 'https://gemini.google.com',
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  }
]

function sanitizeCustomAgent(raw: unknown): CocoAgentEntry | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const entry = new Map<string, unknown>(Object.entries(raw))
  const id = typeof entry.get('id') === 'string' ? String(entry.get('id')).trim() : ''
  const name = typeof entry.get('name') === 'string' ? String(entry.get('name')).trim() : ''
  if (!id || !name) {
    return null
  }
  const rawKind = entry.get('kind')
  const kind: CocoAgentKind = rawKind === 'web' ? 'web' : 'cli'
  const commandOrUrl =
    typeof entry.get('commandOrUrl') === 'string' ? String(entry.get('commandOrUrl')).trim() : ''
  const badgeText =
    typeof entry.get('badgeText') === 'string' ? String(entry.get('badgeText')).trim() : undefined
  return {
    id,
    name,
    kind,
    iconKind: 'custom',
    badgeText,
    commandOrUrl: commandOrUrl || undefined,
    builtIn: false,
    defaultModel: DEFAULT_MODEL_SENTINEL
  }
}

export function sanitizePersistedCustomAgents(raw: unknown): CocoAgentEntry[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw.map(sanitizeCustomAgent).filter((item): item is CocoAgentEntry => item !== null)
}

export function readPersistedState(): Partial<PersistedShellState> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {}
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: JSON.parse output is guarded as non-null object and each field is validated at store init
    const parsed = JSON.parse(raw) as Partial<PersistedShellState>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function writePersistedState(state: PersistedShellState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // localStorage 不可用时静默降级
  }
}

export function normalizeCustomBadge(name: string, badgeInput?: string): string {
  const trimmed = (badgeInput ?? '').trim()
  if (trimmed.length > 0) {
    return Array.from(trimmed).slice(0, 2).join('')
  }
  const fallback = name.trim()
  return fallback.length > 0 ? Array.from(fallback).slice(0, 1).join('').toUpperCase() : 'A'
}

export function getAllCocoAgents(customAgents: readonly CocoAgentEntry[]): CocoAgentEntry[] {
  return [...BUILTIN_COCO_AGENTS, ...customAgents]
}

export function persistShellSnapshot(state: CocoCodexShellState): void {
  writePersistedState({
    shellEnabled: state.shellEnabled,
    sidebarCollapsed: state.sidebarCollapsed,
    activeAgentId: state.activeAgentId,
    customAgents: state.customAgents,
    recentSessions: state.recentSessions,
    activeSessionId: state.activeSessionId,
    messagesBySession: state.messagesBySession,
    selectedModelByAgent: state.selectedModelByAgent,
    thinkingLevel: state.thinkingLevel,
    permissionMode: state.permissionMode
  })
}

export const DEFAULT_TEAM_GROUPS: CocoTeamGroup[] = [
  {
    id: 'team-coco-shell',
    name: 'Coco v2 极简外壳并行群',
    projectName: 'Coco',
    commander: 'Claude Code',
    advisor: 'Antigravity',
    executor: 'Codex',
    status: '并行比稿中',
    adoptedOption: null
  }
]

export function buildSafeCliCommand(agent: CocoAgentEntry, prompt: string): string {
  const escaped = prompt.replace(/"/g, '\\"').replace(/\r?\n/g, ' ')
  if (agent.id === 'claude') {
    return `claude "${escaped}"`
  }
  if (agent.id === 'codex') {
    return `codex "${escaped}"`
  }
  if (agent.id === 'antigravity') {
    return `agy -p "${escaped}"`
  }
  const base = agent.commandOrUrl?.trim() || agent.name
  return `${base} "${escaped}"`
}
