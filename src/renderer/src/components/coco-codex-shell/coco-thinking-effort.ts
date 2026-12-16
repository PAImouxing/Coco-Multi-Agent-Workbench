export const COCO_CANONICAL_EFFORTS = [
  'auto',
  'none',
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra',
  'ultracode',
  'persistent'
] as const

export type CocoCanonicalEffort = (typeof COCO_CANONICAL_EFFORTS)[number]
export type CocoThinkingLevel = CocoCanonicalEffort | (string & {})

const LEGACY_THINKING_TO_EFFORT = new Map<string, CocoCanonicalEffort>([
  ['自动', 'auto'],
  ['关闭', 'off'],
  ['极低', 'minimal'],
  ['低', 'low'],
  ['中', 'medium'],
  ['高', 'high'],
  ['极高', 'xhigh'],
  ['最高', 'max'],
  ['超高', 'ultra'],
  ['极致', 'ultracode'],
  ['持久', 'persistent']
])

const EFFORT_ZH_LABELS = new Map<string, string>([
  ['auto', '自动'],
  ['none', '关闭'],
  ['off', '关闭'],
  ['minimal', '极低'],
  ['low', '低'],
  ['medium', '中'],
  ['high', '高'],
  ['xhigh', '极高'],
  ['max', '最高'],
  ['ultra', '超高'],
  ['ultracode', '极致'],
  ['persistent', '持久']
])

const EFFORT_FALLBACK_ORDER = new Map<string, readonly string[]>([
  ['auto', ['auto', 'medium', 'high', 'low']],
  ['none', ['none', 'off', 'minimal', 'low', 'medium']],
  ['off', ['off', 'none', 'minimal', 'low', 'medium']],
  ['minimal', ['minimal', 'low', 'none', 'off', 'medium', 'high']],
  ['low', ['low', 'minimal', 'none', 'off', 'medium', 'high']],
  ['medium', ['medium', 'auto', 'high', 'low', 'minimal', 'xhigh']],
  ['high', ['high', 'xhigh', 'max', 'medium', 'low']],
  ['xhigh', ['xhigh', 'max', 'high', 'ultra', 'medium', 'low']],
  ['max', ['max', 'xhigh', 'ultra', 'high', 'medium', 'low']],
  ['ultra', ['ultra', 'max', 'xhigh', 'high', 'medium']],
  ['ultracode', ['ultracode', 'ultra', 'max', 'xhigh', 'high']],
  ['persistent', ['persistent', 'ultra', 'max', 'xhigh', 'high']]
])

export function normalizeCocoThinkingLevel(raw: unknown): CocoThinkingLevel {
  if (typeof raw !== 'string') {
    return 'medium'
  }
  const clean = raw.trim()
  if (!clean) {
    return 'medium'
  }
  return LEGACY_THINKING_TO_EFFORT.get(clean) ?? clean.toLowerCase()
}

export function formatCocoThinkingLabel(level: string, fallbackLabel?: string): string {
  const normalized = normalizeCocoThinkingLevel(level)
  return EFFORT_ZH_LABELS.get(normalized) ?? (fallbackLabel?.trim() || level.trim() || '中')
}

export function buildUniqueEffortOptions(
  supportedEfforts: readonly string[],
  activeEffort?: string | null
): { value: CocoThinkingLevel; label: string }[] {
  const activeLower = activeEffort?.trim().toLowerCase() ?? ''
  const out: { value: CocoThinkingLevel; label: string }[] = []
  const indexByLabel = new Map<string, number>()
  for (const raw of supportedEfforts) {
    const value = raw.trim()
    if (!value) {
      continue
    }
    const label = formatCocoThinkingLabel(value)
    const existingIdx = indexByLabel.get(label)
    if (existingIdx === undefined) {
      indexByLabel.set(label, out.length)
      out.push({ value, label })
    } else if (activeLower && value.toLowerCase() === activeLower) {
      // Why: when both `none` and `off` render as 「关闭」, preserve the currently active protocol value.
      out[existingIdx] = { value, label }
    }
  }
  return out
}

export function pickSupportedEffort(
  level: CocoThinkingLevel,
  supportedEfforts: readonly string[],
  defaultEffort?: string
): string | null {
  if (supportedEfforts.length === 0) {
    return null
  }
  const byLower = new Map<string, string>()
  for (const effort of supportedEfforts) {
    const clean = effort.trim()
    if (clean && !byLower.has(clean.toLowerCase())) {
      byLower.set(clean.toLowerCase(), clean)
    }
  }
  const normalized = normalizeCocoThinkingLevel(level)
  const exact = byLower.get(normalized.toLowerCase())
  if (exact) {
    return exact
  }
  const fallbacks = EFFORT_FALLBACK_ORDER.get(normalized) ?? []
  for (const candidate of fallbacks) {
    const matched = byLower.get(candidate)
    if (matched) {
      return matched
    }
  }
  if (defaultEffort) {
    const matchedDefault = byLower.get(defaultEffort.trim().toLowerCase())
    if (matchedDefault) {
      return matchedDefault
    }
  }
  return supportedEfforts[0] ?? null
}
