export type AntigravityOrchestratorSettings = {
  enabled?: boolean
  plannerModel?: string
  plannerEffort?: string
  executorModel?: string
  executorEffort?: string
}

export type AntigravityOrchestratorSettingKey = keyof AntigravityOrchestratorSettings

/** `null` explicitly resets/deletes that key from `orchestrator` in `settings.json`; `undefined` leaves it untouched. */
export type AntigravityOrchestratorSettingsPatch = {
  enabled?: boolean | null
  plannerModel?: string | null
  plannerEffort?: string | null
  executorModel?: string | null
  executorEffort?: string | null
}

export type AntigravityOrchestratorFieldConflict = {
  field: AntigravityOrchestratorSettingKey
  baseValue?: string | boolean
  diskValue?: string | boolean
  attemptedValue?: string | boolean | null
}

export type AntigravityOrchestratorSettingsUpdateOptions = {
  base?: AntigravityOrchestratorSettings
  force?: boolean
}

export type AntigravityOrchestratorSettingsSnapshot = {
  settingsPath: string
  exists: boolean
  orchestrator: AntigravityOrchestratorSettings
  malformed?: boolean
  revision?: string
  conflicts?: readonly AntigravityOrchestratorFieldConflict[]
}

export const ANTIGRAVITY_ORCHESTRATOR_SETTING_KEYS: readonly AntigravityOrchestratorSettingKey[] = [
  'enabled',
  'plannerModel',
  'plannerEffort',
  'executorModel',
  'executorEffort'
] as const

const STRING_KEYS = ['plannerModel', 'plannerEffort', 'executorModel', 'executorEffort'] as const

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whitelist-only normalization for persisted `orchestrator` settings fields in `antigravity-cli/settings.json`. */
export function sanitizeAntigravityOrchestratorSettings(
  raw: unknown
): AntigravityOrchestratorSettings {
  if (!isPlainRecord(raw)) {
    return {}
  }
  const clean: AntigravityOrchestratorSettings = {}
  if (typeof raw.enabled === 'boolean') {
    clean.enabled = raw.enabled
  }
  for (const key of STRING_KEYS) {
    const value = raw[key]
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (trimmed.length > 0) {
        clean[key] = trimmed
      }
    }
  }
  return clean
}

/** Whitelist-only normalization for sparse `orchestrator` patches, preserving explicit `null` resets. */
export function sanitizeAntigravityOrchestratorPatch(
  raw: unknown
): AntigravityOrchestratorSettingsPatch {
  if (!isPlainRecord(raw)) {
    return {}
  }
  const clean: AntigravityOrchestratorSettingsPatch = {}
  if (typeof raw.enabled === 'boolean' || raw.enabled === null) {
    clean.enabled = raw.enabled
  }
  for (const key of STRING_KEYS) {
    const value = raw[key]
    if (value === null) {
      clean[key] = null
      continue
    }
    if (typeof value === 'string') {
      const trimmed = value.trim()
      if (trimmed.length > 0) {
        clean[key] = trimmed
      }
    }
  }
  return clean
}

export type AntigravityOrchestratorDraft = {
  enabled: boolean | undefined
  plannerModel: string
  plannerEffort: string
  executorModel: string
  executorEffort: string
}

const FIELD_LABELS: Readonly<Record<AntigravityOrchestratorSettingKey, string>> = {
  enabled: '启用编排器模式',
  plannerModel: '规划模型',
  plannerEffort: '规划思考档位',
  executorModel: '执行器模型',
  executorEffort: '执行器思考档位'
}

export function createDraftFromOrchestratorSettings(
  settings: AntigravityOrchestratorSettings
): AntigravityOrchestratorDraft {
  return {
    enabled: settings.enabled,
    plannerModel: settings.plannerModel ?? '',
    plannerEffort: settings.plannerEffort ?? '',
    executorModel: settings.executorModel ?? '',
    executorEffort: settings.executorEffort ?? ''
  }
}

export function buildSparseOrchestratorPatch(
  draft: AntigravityOrchestratorDraft,
  baseline: AntigravityOrchestratorSettings
): AntigravityOrchestratorSettingsPatch {
  const patch: AntigravityOrchestratorSettingsPatch = {}
  if (draft.enabled !== baseline.enabled) {
    patch.enabled = draft.enabled === undefined ? null : draft.enabled
  }
  for (const field of STRING_KEYS) {
    const next = draft[field].trim() || undefined
    const prev = baseline[field]?.trim() || undefined
    if (next !== prev) {
      patch[field] = next === undefined ? null : next
    }
  }
  return patch
}

function formatConflictValue(value: string | boolean | null | undefined): string {
  if (value === undefined || value === null) {
    return '未配置（跟随默认）'
  }
  return typeof value === 'boolean' ? (value ? '开启' : '关闭') : value
}

export function formatOrchestratorConflictSummary(
  conflicts: readonly AntigravityOrchestratorFieldConflict[]
): string[] {
  return conflicts.map(
    (item) =>
      `${FIELD_LABELS[item.field]}：原值「${formatConflictValue(item.baseValue)}」→ 外部已改为「${formatConflictValue(item.diskValue)}」，你尝试保存「${formatConflictValue(item.attemptedValue)}」`
  )
}

export function sanitizeAntigravityOrchestratorUpdateOptions(
  raw: unknown
): AntigravityOrchestratorSettingsUpdateOptions | undefined {
  if (!isPlainRecord(raw)) {
    return undefined
  }
  const force = raw.force === true ? true : undefined
  const base = isPlainRecord(raw.base)
    ? sanitizeAntigravityOrchestratorSettings(raw.base)
    : undefined
  if (!base && !force) {
    return undefined
  }
  return {
    ...(base ? { base } : {}),
    ...(force ? { force } : {})
  }
}
