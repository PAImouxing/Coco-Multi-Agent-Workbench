export type ContextDiagnosticsSavings = {
  rawBytes: number
  returnedBytes: number
  savedBytes: number
  savedTokens: number
  savingsPercent: number
  indexedChunks: number
  indexedSources: number
  interceptionsCount: number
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
  inlineCapKb: number
}

export type ContextDiagnosticsSnapshot = {
  collectedAt: number
  agyDartInstalled: boolean
  savings: ContextDiagnosticsSavings | null
  safety: ContextDiagnosticsSafety | null
  storage: ContextDiagnosticsStorage | null
}
