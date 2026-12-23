import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import {
  GEMINI_DESKTOP_AGENT_ID,
  LEGACY_DEFAULT_BUILTIN_AGENT_IDS,
  isGeminiDesktopAgentId,
  normalizeBuiltinAgentId,
  sanitizeAddedApiTokenIds,
  sanitizeAddedBuiltinAgentIds
} from './coco-agent-catalog'
import { buildApiAgentId } from './coco-api-tokens-client'
import type { CocoAgentEntry, PersistedShellState } from './coco-codex-shell-types'

export {
  mergeTeamBotAgentOptions,
  pickDefaultTeamRoles,
  planSidebarTeamCreation,
  resolveDefaultTeamBotAgentId,
  resolveSupportedNativeBotAgent,
  resolveTeamCreationPlan,
  type DefaultTeamRoles,
  type LocalInventoryOutcomeLike
} from './coco-team-agent-policy'

function isLegacyPersistedSnapshot(parsed: Partial<PersistedShellState>): boolean {
  if (
    parsed.onboardingAgentDetectDone !== undefined ||
    parsed.addedBuiltinAgentIds !== undefined ||
    (Array.isArray(parsed.addedApiTokenIds) && parsed.addedApiTokenIds.length > 0)
  ) {
    return false
  }
  return (
    parsed.shellEnabled !== undefined ||
    typeof parsed.activeAgentId === 'string' ||
    Array.isArray(parsed.customAgents) ||
    Array.isArray(parsed.recentSessions) ||
    (parsed.selectedModelByAgent !== undefined &&
      parsed.selectedModelByAgent !== null &&
      typeof parsed.selectedModelByAgent === 'object') ||
    typeof parsed.sidebarCollapsed === 'boolean' ||
    typeof parsed.thinkingLevel === 'string'
  )
}

function collectLegacyBuiltinAgentIds(params: {
  persistedGeminiChannel?: PersistedShellState['geminiChannel']
  migratedActiveAgentId?: string
  recentSessions: readonly {
    agentId: string
    geminiChannel?: PersistedShellState['geminiChannel']
  }[]
  selectedModelByAgent: Readonly<Record<string, string>>
  fastModeByAgent: Readonly<Record<string, boolean>>
  customAgentIds: ReadonlySet<string>
}): string[] {
  const candidates: string[] = [...LEGACY_DEFAULT_BUILTIN_AGENT_IDS]
  const append = (rawId: string | undefined): void => {
    const normalized = normalizeBuiltinAgentId(rawId)
    if (normalized && !params.customAgentIds.has(normalized) && !candidates.includes(normalized)) {
      candidates.push(normalized)
    }
  }
  append(params.migratedActiveAgentId)
  for (const session of params.recentSessions) {
    append(session.agentId)
  }
  for (const key of Object.keys(params.selectedModelByAgent)) {
    append(key)
  }
  for (const key of Object.keys(params.fastModeByAgent)) {
    append(key)
  }
  const hasExplicitLegacyCliIntent =
    params.persistedGeminiChannel === 'cli' ||
    params.recentSessions.some(
      (session) => session.agentId === 'gemini' && session.geminiChannel === 'cli'
    )
  // Why: avoid showing duplicate 'gemini' and 'gemini-web' entries on legacy upgrade when no explicit CLI channel intent exists.
  if (candidates.includes(GEMINI_DESKTOP_AGENT_ID) && !hasExplicitLegacyCliIntent) {
    return candidates.filter((id) => id !== 'gemini')
  }
  return candidates
}

/** 严格区分全新安装、老用户升级平滑保留与新版手动删空三种持久化形态。 */
export function resolveOnboardingMigrationSlice(params: {
  persisted: Partial<PersistedShellState>
  migratedActiveAgentId?: string
  activeSessionId?: string | null
  addedApiTokenIds?: readonly string[]
  customAgents: readonly CocoAgentEntry[]
  recentSessions: readonly {
    id?: string
    agentId: string
    geminiChannel?: PersistedShellState['geminiChannel']
  }[]
  selectedModelByAgent: Readonly<Record<string, string>>
  fastModeByAgent: Readonly<Record<string, boolean>>
}): {
  addedBuiltinAgentIds: string[]
  removedBuiltinAgentIds: string[]
  onboardingAgentDetectDone: boolean
  onboardingDetectModalOpen: boolean
  pendingLegacyDetectedSync: boolean
  activeAgentId: string
} {
  const { persisted, migratedActiveAgentId, activeSessionId, customAgents } = params
  const normalizedApiTokenIds =
    params.addedApiTokenIds !== undefined
      ? sanitizeAddedApiTokenIds(params.addedApiTokenIds)
      : sanitizeAddedApiTokenIds(persisted.addedApiTokenIds)
  const hasV2Fields =
    typeof persisted.onboardingAgentDetectDone === 'boolean' ||
    Array.isArray(persisted.addedBuiltinAgentIds) ||
    normalizedApiTokenIds.length > 0
  const legacyUpgrade = !hasV2Fields && isLegacyPersistedSnapshot(persisted)

  let addedBuiltinAgentIds: string[]
  let onboardingAgentDetectDone: boolean
  let pendingLegacyDetectedSync: boolean

  if (hasV2Fields) {
    addedBuiltinAgentIds = sanitizeAddedBuiltinAgentIds(persisted.addedBuiltinAgentIds)
    onboardingAgentDetectDone =
      typeof persisted.onboardingAgentDetectDone === 'boolean'
        ? persisted.onboardingAgentDetectDone
        : true
    // Why: persist pending legacy sync across restarts until a verified detection completes or the user edits agents.
    pendingLegacyDetectedSync = persisted.pendingLegacyDetectedSync === true
  } else if (legacyUpgrade) {
    addedBuiltinAgentIds = collectLegacyBuiltinAgentIds({
      persistedGeminiChannel: persisted.geminiChannel,
      migratedActiveAgentId,
      recentSessions: params.recentSessions,
      selectedModelByAgent: params.selectedModelByAgent,
      fastModeByAgent: params.fastModeByAgent,
      customAgentIds: new Set(customAgents.map((item) => item.id))
    })
    onboardingAgentDetectDone = true
    pendingLegacyDetectedSync = true
  } else {
    addedBuiltinAgentIds = []
    onboardingAgentDetectDone = false
    pendingLegacyDetectedSync = false
  }

  const availableIds = [
    ...addedBuiltinAgentIds,
    ...normalizedApiTokenIds.map(buildApiAgentId),
    ...customAgents.map((item) => item.id)
  ]
  const activeSession = activeSessionId
    ? params.recentSessions.find((item) => item.id === activeSessionId)
    : undefined
  const rawActiveSessionAgentId = activeSession?.agentId?.trim() ?? ''
  const activeSessionAgentId = rawActiveSessionAgentId
    ? isGeminiDesktopAgentId(rawActiveSessionAgentId)
      ? GEMINI_DESKTOP_AGENT_ID
      : rawActiveSessionAgentId
    : ''
  // Why: keep a persisted removed-agent history session bound to its own agent so restart renders the read-only restore bar instead of misbinding another agent's composer.
  const activeAgentId = activeSessionAgentId
    ? activeSessionAgentId
    : migratedActiveAgentId && availableIds.includes(migratedActiveAgentId)
      ? migratedActiveAgentId
      : (availableIds[0] ?? '')

  const addedBuiltinSet = new Set(addedBuiltinAgentIds)
  const removedBuiltinAgentIds = sanitizeAddedBuiltinAgentIds(
    persisted.removedBuiltinAgentIds
  ).filter((id) => !addedBuiltinSet.has(id))

  return {
    addedBuiltinAgentIds,
    removedBuiltinAgentIds,
    onboardingAgentDetectDone,
    onboardingDetectModalOpen: !onboardingAgentDetectDone,
    pendingLegacyDetectedSync,
    activeAgentId
  }
}

/** 解析外部 Vault 原始代理 ID：优先保留合法 TUI 代理，未知来源保留只读身份，不再强制回退 claude。 */
export function mapVaultAgentToCocoAgentId(vaultAgent: string): string {
  const lower = vaultAgent.trim().toLowerCase()
  if (!lower) {
    return 'unknown'
  }
  if (isTuiAgent(lower)) {
    return lower
  }
  if (lower.includes('claude') || lower.includes('anthropic')) {
    return 'claude'
  }
  if (lower.includes('codex') || lower.includes('openai')) {
    return 'codex'
  }
  if (lower.includes('antigravity') || lower.includes('agy')) {
    return 'antigravity'
  }
  if (lower.includes('gemini')) {
    return 'gemini'
  }
  if (lower.includes('opencode') || lower.includes('open-code')) {
    return 'opencode'
  }
  if (lower.includes('kimi')) {
    return 'kimi'
  }
  if (lower.includes('qwen')) {
    return 'qwen-code'
  }
  if (lower.includes('cursor')) {
    return 'cursor'
  }
  return lower
}
