import {
  clampCocoSidebarWidth,
  DEFAULT_MODEL_SENTINEL,
  DEFAULT_SIDEBAR_WIDTH,
  type CocoAgentEntry,
  type CocoAgentKind,
  type CocoCodexShellState,
  type PersistedShellState
} from './coco-codex-shell-types'
import {
  MAX_HIDDEN_VAULT_KEYS,
  pruneOrphanVaultMessages,
  sanitizePersistedSessions
} from './coco-vault-session-actions'

const STORAGE_KEY = 'coco-codex-shell-v2'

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
    if (out.length >= MAX_HIDDEN_VAULT_KEYS) {
      break
    }
  }
  return out
}

export function migratePersistedAgentId(agentId: unknown): string | undefined {
  if (typeof agentId !== 'string' || !agentId.trim()) {
    return undefined
  }
  const clean = agentId.trim()
  return clean === 'gemini-web' ? 'gemini' : clean
}

export function readPersistedState(): Partial<PersistedShellState> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {}
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: JSON.parse output is guarded as non-null object and each field is validated at store init
    const parsed = JSON.parse(raw) as Partial<PersistedShellState>
    if (!parsed || typeof parsed !== 'object') {
      return {}
    }
    const migratedAgentId = migratePersistedAgentId(parsed.activeAgentId)
    return migratedAgentId ? { ...parsed, activeAgentId: migratedAgentId } : parsed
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

export function persistShellSnapshot(state: CocoCodexShellState): void {
  writePersistedState({
    shellEnabled: state.shellEnabled,
    sidebarCollapsed: state.sidebarCollapsed,
    sidebarWidth: state.sidebarWidth,
    activeAgentId: state.activeAgentId,
    customAgents: state.customAgents,
    recentSessions: state.recentSessions,
    hiddenVaultKeys: state.hiddenVaultKeys,
    showExternalVaultHistory: state.showExternalVaultHistory,
    activeSessionId: state.activeSessionId,
    messagesBySession: state.messagesBySession,
    selectedModelByAgent: state.selectedModelByAgent,
    thinkingLevel: state.thinkingLevel,
    permissionMode: state.permissionMode,
    crossReviewGuardMode: state.crossReviewGuardMode
  })
}

export function hasPersistedActiveAgentId(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  const persisted = readPersistedState()
  return typeof persisted.activeAgentId === 'string' && persisted.activeAgentId.trim().length > 0
}

export function resolveCocoAgentIdFromDefaultTuiAgent(
  defaultTuiAgent: string | null | undefined,
  availableIds: ReadonlySet<string>
): string | null {
  const normalized = (defaultTuiAgent ?? '').trim().toLowerCase()
  if (!normalized || normalized === 'blank') {
    return null
  }
  if (availableIds.has(normalized)) {
    return normalized
  }
  if (normalized === 'claude-code' && availableIds.has('claude')) {
    return 'claude'
  }
  return null
}

export function formatCocoProjectDisplayName(name: string | null | undefined): string {
  const clean = (name ?? '').trim()
  if (!clean) {
    return '选择项目'
  }
  if (clean === '~') {
    return '主目录 (~)'
  }
  return clean
}

export function loadInitialShellSlice() {
  const persisted = typeof window !== 'undefined' ? readPersistedState() : {}
  const rawInitialMessages =
    persisted.messagesBySession && typeof persisted.messagesBySession === 'object'
      ? persisted.messagesBySession
      : {}
  const recentSessions = Array.isArray(persisted.recentSessions)
    ? sanitizePersistedSessions(persisted.recentSessions, rawInitialMessages)
    : []
  const messagesBySession = pruneOrphanVaultMessages(recentSessions, rawInitialMessages)
  const hiddenVaultKeys = sanitizePersistedHiddenVaultKeys(persisted.hiddenVaultKeys)
  const activeSessionId =
    persisted.activeSessionId &&
    (recentSessions.some((item) => item.id === persisted.activeSessionId) ||
      !persisted.activeSessionId.startsWith('vault:'))
      ? persisted.activeSessionId
      : null
  const selectedModelByAgent =
    persisted.selectedModelByAgent && typeof persisted.selectedModelByAgent === 'object'
      ? persisted.selectedModelByAgent
      : {}
  const thinkingLevel: CocoCodexShellState['thinkingLevel'] =
    persisted.thinkingLevel === '低' || persisted.thinkingLevel === '高'
      ? persisted.thinkingLevel
      : '中'
  const permissionMode: CocoCodexShellState['permissionMode'] =
    persisted.permissionMode === 'auto' ? 'auto' : 'approve'
  const crossReviewGuardMode: CocoCodexShellState['crossReviewGuardMode'] =
    persisted.crossReviewGuardMode === 'manual' ||
    persisted.crossReviewGuardMode === 'auto-repair' ||
    persisted.crossReviewGuardMode === 'smart-guard'
      ? persisted.crossReviewGuardMode
      : 'smart-guard'
  return {
    sidebarCollapsed: persisted.sidebarCollapsed ?? false,
    sidebarWidth:
      typeof persisted.sidebarWidth === 'number'
        ? clampCocoSidebarWidth(persisted.sidebarWidth)
        : DEFAULT_SIDEBAR_WIDTH,
    activeAgentId: persisted.activeAgentId ?? 'claude',
    customAgents: sanitizePersistedCustomAgents(persisted.customAgents),
    recentSessions,
    hiddenVaultKeys,
    showExternalVaultHistory: persisted.showExternalVaultHistory === true,
    activeSessionId,
    selectedModelByAgent,
    thinkingLevel,
    permissionMode,
    crossReviewGuardMode,
    messagesBySession
  }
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
