import type {
  AiVaultAgent,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'

export type CocoShellSection = 'chat' | 'team' | 'automations' | 'customize' | 'settings'
export type CocoAgentKind = 'cli' | 'api' | 'web'
export type CocoAgentIconKind = 'claude' | 'codex' | 'antigravity' | 'gemini' | 'custom'
export type CocoDrawerKind = 'diff' | 'terminal' | 'preview' | null
export type CocoThinkingLevel = '低' | '中' | '高'
export type CocoPermissionMode = 'approve' | 'auto'

export type CocoChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  agentId: string
  model: string
  steps?: string[]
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
  models: string[]
  defaultModel: string
}

export type CocoRecentSession = {
  id: string
  title: string
  agentId: string
  worktreeId?: string
  branch?: string
  ptyTabId?: string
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
  localTokensByAgent: Record<
    string,
    { totalTokens: number; contextUsed: number; contextMax: number }
  >
  teamGroups: CocoTeamGroup[]
  activeTeamGroupId: string
  vaultSessions: AiVaultSession[]
  attachedFiles: string[]
  setVaultSessions: (sessions: AiVaultSession[]) => void
  addAttachedFile: (fileName: string) => void
  removeAttachedFile: (fileName: string) => void
  clearAttachedFiles: () => void
  setShellEnabled: (enabled: boolean) => void
  setActiveSection: (section: CocoShellSection) => void
  toggleSidebarCollapsed: () => void
  setActiveAgentId: (agentId: string) => void
  setAgentModel: (agentId: string, model: string) => void
  setThinkingLevel: (level: CocoThinkingLevel) => void
  togglePermissionMode: () => void
  sendMessage: (
    content: string,
    context?: { worktreeId?: string; branch?: string; projectName?: string }
  ) => void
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
  bindSessionPtyTab: (sessionId: string, ptyTabId: string) => void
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
    models: ['Claude Sonnet 4', 'Claude Opus 4.1', 'Claude Haiku 4'],
    defaultModel: 'Claude Sonnet 4'
  },
  {
    id: 'codex',
    name: 'Codex',
    kind: 'cli',
    iconKind: 'codex',
    commandOrUrl: 'codex',
    builtIn: true,
    models: ['GPT-5.4', 'GPT-5.4 Mini', 'o3'],
    defaultModel: 'GPT-5.4'
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    kind: 'cli',
    iconKind: 'antigravity',
    commandOrUrl: 'agy -p',
    builtIn: true,
    models: ['Gemini 3 Pro', 'Gemini 3 Flash'],
    defaultModel: 'Gemini 3 Pro'
  },
  {
    id: 'gemini-web',
    name: 'Gemini 网页端',
    kind: 'web',
    iconKind: 'gemini',
    commandOrUrl: 'https://gemini.google.com',
    builtIn: true,
    models: ['Gemini Web (内置浏览器)'],
    defaultModel: 'Gemini Web (内置浏览器)'
  }
]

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
    messagesBySession: state.messagesBySession
  })
}

export const DEFAULT_SELECTED_MODELS: Record<string, string> = {
  claude: 'Claude Sonnet 4',
  codex: 'GPT-5.4',
  antigravity: 'Gemini 3 Pro',
  'gemini-web': 'Gemini Web (内置浏览器)'
}

export const DEFAULT_LOCAL_TOKENS: Record<
  string,
  { totalTokens: number; contextUsed: number; contextMax: number }
> = {
  claude: { totalTokens: 0, contextUsed: 0, contextMax: 200_000 },
  codex: { totalTokens: 0, contextUsed: 0, contextMax: 512_000 },
  antigravity: { totalTokens: 0, contextUsed: 0, contextMax: 1_000_000 },
  'gemini-web': { totalTokens: 0, contextUsed: 0, contextMax: 1_000_000 }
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
