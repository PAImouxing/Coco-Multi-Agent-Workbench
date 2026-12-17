export type AntigravityOrchestratorSettings = {
  enabled?: boolean
  plannerModel?: string
  plannerEffort?: string
  executorModel?: string
  executorEffort?: string
}

export type AntigravityOrchestratorSettingsPatch = Partial<AntigravityOrchestratorSettings>

export type AntigravityOrchestratorSettingsSnapshot = {
  settingsPath: string
  exists: boolean
  orchestrator: AntigravityOrchestratorSettings
  malformed?: boolean
}

const STRING_KEYS = ['plannerModel', 'plannerEffort', 'executorModel', 'executorEffort'] as const

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whitelist-only normalization for `orchestrator` settings fields in `antigravity-cli/settings.json`. */
export function sanitizeAntigravityOrchestratorPatch(
  raw: unknown
): AntigravityOrchestratorSettingsPatch {
  if (!isPlainRecord(raw)) {
    return {}
  }
  const clean: AntigravityOrchestratorSettingsPatch = {}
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
