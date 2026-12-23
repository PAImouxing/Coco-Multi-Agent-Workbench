export type ContextDiagnosticsScope = 'current' | 'global'

export type ContextReadGuardMode = 'soft' | 'strict' | 'off'

export type ContextDiagnosticsQuery = {
  scope?: ContextDiagnosticsScope
  sessionIds?: string[]
  includeSafety?: boolean
}

export type ContextDiagnosticsSavingsBreakdown = {
  cliFilters: number
  readDedups: number
  diffReads: number
  fastTools: number
  interceptions: number
  commandGuards?: number
  executions?: number
  indexes?: number
  bypasses?: number
  guardRetries?: number
  legacyCalls?: number
  requestedBytes?: number
  hintBytes?: number
  indexedBytes?: number
  retrievedBytes?: number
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
  ledgerMode?: 'v2_output_ledger' | 'legacy'
  sessionMatched?: boolean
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
  readGuardMode?: ContextReadGuardMode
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
