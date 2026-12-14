export type ContextDiagnosticsScope = 'current' | 'global'

export type ContextDiagnosticsQuery = {
  scope?: ContextDiagnosticsScope
  sessionIds?: string[]
}

export type ContextDiagnosticsSavingsBreakdown = {
  cliFilters: number
  readDedups: number
  diffReads: number
  fastTools: number
  interceptions: number
}

export type ContextDiagnosticsSavings = {
  rawBytes: number
  returnedBytes: number
  savedBytes: number
  savedTokens: number
  savingsPercent: number
  indexedChunks: number
  indexedSources: number
  interceptionsCount: number
  breakdown?: ContextDiagnosticsSavingsBreakdown
}

export type ContextDiagnosticsSafety = {
  windowHours: number
  precheckCalls: number
  precheckLimit: number
  heavyCalls: number
  heavyFalsePositiveRate: number
  heavyAvgChars: number
  heavyDurationMs: number
  recentHeavy5mCount: number
  backgroundSharePercent: number
  backgroundRequests: number
  totalRequests: number
  topReason: { name: string; count: number; sharePercent: number } | null
}

export type ContextDiagnosticsStorage = {
  engineLabel: string
  dbBytes: number
  cliFilterEnabled: boolean
  readDedupEnabled: boolean
  cliFilterLockedByConfig: boolean
  readDedupLockedByConfig: boolean
  watchdogEnabled: boolean
  watchdogLockedByConfig: boolean
  guardrailTargetScope: ContextDiagnosticsScope
  inlineCapKb: number
  cutoffKb: number
}

export type ContextGuardrailKind = 'cliFilter' | 'readDedup' | 'watchdog'

export type ContextGuardrailToggleRequest = {
  guardrail: ContextGuardrailKind
  enabled: boolean
  scope: ContextDiagnosticsScope
  sessionId?: string | null
}

export type ContextGuardrailToggleResult = {
  ok: boolean
  guardrail: ContextGuardrailKind
  enabled: boolean
  scope: ContextDiagnosticsScope
  error?: string
}

export type ContextDiagnosticsSnapshot = {
  collectedAt: number
  scope: ContextDiagnosticsScope
  agyDartInstalled: boolean
  savings: ContextDiagnosticsSavings | null
  safety: ContextDiagnosticsSafety | null
  storage: ContextDiagnosticsStorage | null
}
