import type {
  AiVaultAgent,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { CocoSettingsTabId } from './coco-settings-helper'

export const DEFAULT_MODEL_SENTINEL = '__cli_default__'
export const DEFAULT_SIDEBAR_WIDTH = 224
export const MIN_SIDEBAR_WIDTH = 180
export const MAX_SIDEBAR_WIDTH = 460

export function clampCocoSidebarWidth(width: number, viewportWidth?: number): number {
  if (!Number.isFinite(width)) {
    return DEFAULT_SIDEBAR_WIDTH
  }
  const viewportMax =
    typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0
      ? Math.max(MIN_SIDEBAR_WIDTH, Math.floor(viewportWidth * 0.45))
      : MAX_SIDEBAR_WIDTH
  const upper = Math.min(MAX_SIDEBAR_WIDTH, viewportMax)
  return Math.round(Math.max(MIN_SIDEBAR_WIDTH, Math.min(upper, width)))
}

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
  sidebarWidth?: number
  activeAgentId: string
  customAgents: CocoAgentEntry[]
  recentSessions: CocoRecentSession[]
  hiddenVaultKeys?: string[]
  activeSessionId: string | null
  messagesBySession: Record<string, CocoChatMessage[]>
  selectedModelByAgent: Record<string, string>
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
}

export type CocoCodexShellState = {
  shellEnabled: boolean
  activeSection: CocoShellSection
  activeSettingsTab: CocoSettingsTabId
  sidebarCollapsed: boolean
  sidebarWidth: number
  activeAgentId: string
  customAgents: CocoAgentEntry[]
  recentSessions: CocoRecentSession[]
  hiddenVaultKeys: string[]
  activeSessionId: string | null
  activeDrawer: CocoDrawerKind
  customAgentModalOpen: boolean
  selectedModelByAgent: Record<string, string>
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
  messagesBySession: Record<string, CocoChatMessage[]>
  vaultSessions: AiVaultSession[]
  attachedFiles: CocoAttachedFile[]
  setVaultSessions: (sessions: AiVaultSession[]) => void
  addAttachedFile: (file: CocoAttachedFile) => void
  removeAttachedFile: (filePath: string) => void
  clearAttachedFiles: () => void
  setShellEnabled: (enabled: boolean) => void
  setActiveSection: (section: CocoShellSection) => void
  setActiveSettingsTab: (tab: CocoSettingsTabId) => void
  toggleSidebarCollapsed: () => void
  setSidebarWidth: (width: number) => void
  setActiveAgentId: (agentId: string) => void
  setAgentModel: (agentId: string, modelId: string) => void
  setThinkingLevel: (level: CocoThinkingLevel) => void
  togglePermissionMode: () => void
  recordUserMessage: (
    content: string,
    context?: { worktreeId?: string; branch?: string }
  ) => CocoRecentSession | null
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
  archiveVaultSession: (session: AiVaultSession, mappedAgentId: string, label: string) => void
  hideVaultSessions: (keys: readonly string[]) => void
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

export function sanitizePersistedHiddenVaultKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') {
      continue
    }
    const clean = item.trim()
    if (!clean || seen.has(clean)) {
      continue
    }
    seen.add(clean)
    out.push(clean)
    if (out.length >= 500) {
      break
    }
  }
  return out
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
    sidebarWidth: state.sidebarWidth,
    activeAgentId: state.activeAgentId,
    customAgents: state.customAgents,
    recentSessions: state.recentSessions,
    hiddenVaultKeys: state.hiddenVaultKeys,
    activeSessionId: state.activeSessionId,
    messagesBySession: state.messagesBySession,
    selectedModelByAgent: state.selectedModelByAgent,
    thinkingLevel: state.thinkingLevel,
    permissionMode: state.permissionMode
  })
}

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
