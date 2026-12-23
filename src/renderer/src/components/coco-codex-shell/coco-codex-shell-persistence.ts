import {
  DEFAULT_MODEL_SENTINEL,
  GEMINI_DESKTOP_AGENT_ID,
  isGeminiDesktopAgentId,
  sanitizeAddedApiTokenIds
} from './coco-agent-catalog'
import { resolveOnboardingMigrationSlice } from './coco-agent-migration'
import {
  clampCocoSidebarWidth,
  DEFAULT_SIDEBAR_WIDTH,
  normalizeCocoThinkingLevel,
  type CocoAgentEntry,
  type CocoCodexShellState,
  type CocoCustomAgentEntry,
  type PersistedShellState
} from './coco-codex-shell-types'
import {
  MAX_HIDDEN_VAULT_KEYS,
  pruneOrphanVaultMessages,
  sanitizePersistedSessions
} from './coco-vault-session-actions'
import {
  migrateLegacyGeminiPersistedState,
  normalizeCocoGeminiChannel,
  sanitizeGeminiDesktopBridgeConsent
} from './coco-gemini-channels'

const STORAGE_KEY = 'coco-codex-shell-v2'

function sanitizeCustomAgent(raw: unknown): CocoCustomAgentEntry | null {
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
  const kind: 'cli' | 'web' = rawKind === 'web' ? 'web' : 'cli'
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

export function sanitizePersistedCustomAgents(raw: unknown): CocoCustomAgentEntry[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw.map(sanitizeCustomAgent).filter((item): item is CocoCustomAgentEntry => item !== null)
}

export function sanitizePersistedFastModeByAgent(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object') {
    return {}
  }
  const out: Record<string, boolean> = {}
  for (const [key, value] of Object.entries(raw)) {
    const cleanKey = key.trim()
    if (cleanKey && value === true) {
      out[cleanKey] = true
    }
  }
  return out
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
  return isGeminiDesktopAgentId(clean) ? GEMINI_DESKTOP_AGENT_ID : clean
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
    addedBuiltinAgentIds: state.addedBuiltinAgentIds,
    removedBuiltinAgentIds: state.removedBuiltinAgentIds,
    addedApiTokenIds: state.addedApiTokenIds,
    onboardingAgentDetectDone: state.onboardingAgentDetectDone,
    ...(state.pendingLegacyDetectedSync ? { pendingLegacyDetectedSync: true } : {}),
    customAgents: state.customAgents,
    recentSessions: state.recentSessions,
    hiddenVaultKeys: state.hiddenVaultKeys,
    showExternalVaultHistory: state.showExternalVaultHistory,
    activeSessionId: state.activeSessionId,
    messagesBySession: state.messagesBySession,
    selectedModelByAgent: state.selectedModelByAgent,
    fastModeByAgent: state.fastModeByAgent,
    thinkingLevel: state.thinkingLevel,
    permissionMode: state.permissionMode,
    crossReviewGuardMode: state.crossReviewGuardMode,
    geminiChannel: state.geminiChannel,
    geminiDesktopBridgeConsent: state.geminiDesktopBridgeConsent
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

export function resolveInitialShellSliceFromPersisted(rawPersisted: Partial<PersistedShellState>) {
  const persisted = migrateLegacyGeminiPersistedState(rawPersisted)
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
  const fastModeByAgent = sanitizePersistedFastModeByAgent(persisted.fastModeByAgent)
  const thinkingLevel: CocoCodexShellState['thinkingLevel'] = normalizeCocoThinkingLevel(
    persisted.thinkingLevel
  )
  const permissionMode: CocoCodexShellState['permissionMode'] =
    persisted.permissionMode === 'auto' ? 'auto' : 'approve'
  const crossReviewGuardMode: CocoCodexShellState['crossReviewGuardMode'] =
    persisted.crossReviewGuardMode === 'manual' ||
    persisted.crossReviewGuardMode === 'auto-repair' ||
    persisted.crossReviewGuardMode === 'smart-guard'
      ? persisted.crossReviewGuardMode
      : 'smart-guard'
  const geminiChannel = normalizeCocoGeminiChannel(persisted.geminiChannel)
  const geminiDesktopBridgeConsent = sanitizeGeminiDesktopBridgeConsent(
    persisted.geminiDesktopBridgeConsent
  )
  const customAgents = sanitizePersistedCustomAgents(persisted.customAgents)
  const addedApiTokenIds = sanitizeAddedApiTokenIds(persisted.addedApiTokenIds)
  const onboardingSlice = resolveOnboardingMigrationSlice({
    persisted,
    migratedActiveAgentId: migratePersistedAgentId(persisted.activeAgentId),
    activeSessionId,
    addedApiTokenIds,
    customAgents,
    recentSessions,
    selectedModelByAgent,
    fastModeByAgent
  })

  return {
    sidebarCollapsed: persisted.sidebarCollapsed ?? false,
    sidebarWidth:
      typeof persisted.sidebarWidth === 'number'
        ? clampCocoSidebarWidth(persisted.sidebarWidth)
        : DEFAULT_SIDEBAR_WIDTH,
    ...onboardingSlice,
    addedApiTokenIds,
    customAgents,
    recentSessions,
    hiddenVaultKeys,
    showExternalVaultHistory: persisted.showExternalVaultHistory === true,
    activeSessionId,
    selectedModelByAgent,
    fastModeByAgent,
    thinkingLevel,
    permissionMode,
    crossReviewGuardMode,
    geminiChannel,
    geminiDesktopBridgeConsent,
    messagesBySession
  }
}

export function loadInitialShellSlice() {
  const persisted = typeof window !== 'undefined' ? readPersistedState() : {}
  return resolveInitialShellSliceFromPersisted(persisted)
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
