import type {
  ContextDiagnosticsSavings,
  ContextDiagnosticsSavingsBreakdown,
  ContextDiagnosticsScope
} from '../../shared/agent-usage/rate-limits/context-diagnostics-types'

export type SqliteReadOnlyConnection = {
  exec: (sql: string) => void
  prepare: (sql: string) => {
    get: (...params: string[]) => Record<string, number | string | null> | undefined
    all: (...params: string[]) => Record<string, number | string | null>[]
  }
  close: () => void
}

export function byteBalance(
  totalRawBytes: number,
  totalReturnedBytes: number
): {
  keptOutBytes: number
  savingsPercent: number
  savedTokens: number
} {
  const keptOutBytes = Math.max(0, totalRawBytes - totalReturnedBytes)
  const pct = totalRawBytes > 0 ? Math.round((1000 * keptOutBytes) / totalRawBytes) / 10 : 0
  // Cap at 99.9% whenever any bytes were delivered so non-empty responses never claim 100% kept out.
  const savingsPercent = totalReturnedBytes > 0 ? Math.min(99.9, pct) : pct
  return {
    keptOutBytes,
    savingsPercent,
    savedTokens: Math.round(keptOutBytes / 4)
  }
}

export function hasMatchedSessionInDb(
  db: SqliteReadOnlyConnection,
  sessionIds: string[],
  placeholders: string
): boolean {
  if (sessionIds.length === 0) {
    return false
  }
  const tables = ['events', 'sources', 'chunks', 'ghost_interceptions']
  for (const table of tables) {
    try {
      const row = db
        .prepare(`SELECT 1 AS hit FROM ${table} WHERE session_id IN (${placeholders}) LIMIT 1`)
        .get(...sessionIds)
      if (row) {
        return true
      }
    } catch {
      // Optional table may not exist in older or minimal databases.
    }
  }
  return false
}

export function readIndexedCounts(
  db: SqliteReadOnlyConnection,
  sourceCols: Set<string>,
  scopeWhere: string,
  params: string[]
): { indexedSources: number; indexedChunks: number } {
  if (sourceCols.has('chunk_count')) {
    const srcRow = db
      .prepare(
        `SELECT COUNT(*) AS src_cnt, COALESCE(SUM(chunk_count), 0) AS chunk_cnt FROM sources${scopeWhere}`
      )
      .get(...params)
    return {
      indexedSources: Number(srcRow?.src_cnt ?? 0),
      indexedChunks: Number(srcRow?.chunk_cnt ?? 0)
    }
  }
  const sourcesRow = db.prepare(`SELECT COUNT(*) AS c FROM sources${scopeWhere}`).get(...params)
  const chunksRow = db.prepare(`SELECT COUNT(*) AS c FROM chunks${scopeWhere}`).get(...params)
  return {
    indexedSources: Number(sourcesRow?.c ?? 0),
    indexedChunks: Number(chunksRow?.c ?? 0)
  }
}

export function readV2OutputLedgerSavings(
  db: SqliteReadOnlyConnection,
  options: {
    hasKey: boolean
    sourceCols: Set<string>
    scope: ContextDiagnosticsScope
    scopeWhere: string
    params: string[]
    sessionMatched?: boolean
  }
): ContextDiagnosticsSavings {
  const { hasKey, sourceCols, scope, scopeWhere, params, sessionMatched } = options
  const categoryExpr = hasKey
    ? `CASE
         WHEN output_bytes IS NULL THEN 'legacy'
         WHEN kind = 'dedup' AND COALESCE(key, '') IN ('dedup_bypass', 'modified_diff') THEN key
         WHEN kind = 'interception' AND key = 'command_guard' THEN key
         ELSE kind
       END`
    : `CASE
         WHEN output_bytes IS NULL THEN 'legacy'
         ELSE kind
       END`

  const rows = db
    .prepare(
      `SELECT
         ${categoryExpr} AS category,
         COUNT(*) AS calls,
         COALESCE(SUM(sandbox_bytes), 0) AS volume,
         COALESCE(SUM(output_bytes), 0) AS delivered
       FROM events${scopeWhere}
       GROUP BY category`
    )
    .all(...params)

  let totalRawBytes = 0
  let totalReturnedBytes = 0
  const breakdown: Required<ContextDiagnosticsSavingsBreakdown> = {
    cliFilters: 0,
    readDedups: 0,
    diffReads: 0,
    fastTools: 0,
    interceptions: 0,
    commandGuards: 0,
    executions: 0,
    indexes: 0,
    bypasses: 0,
    guardRetries: 0,
    legacyCalls: 0,
    requestedBytes: 0,
    hintBytes: 0,
    indexedBytes: 0,
    retrievedBytes: 0
  }

  for (const row of rows) {
    const category = typeof row.category === 'string' ? row.category : ''
    const calls = Number(row.calls ?? 0)
    const volume = Number(row.volume ?? 0)
    const delivered = Number(row.delivered ?? 0)

    switch (category) {
      case 'dedup_bypass':
        breakdown.bypasses += calls
        break
      case 'guard_retry':
        breakdown.guardRetries += calls
        break
      case 'legacy':
        breakdown.legacyCalls += calls
        break
      case 'execution':
      case 'batch':
        breakdown.executions += calls
        totalRawBytes += volume
        totalReturnedBytes += delivered
        break
      case 'cli_filter':
        breakdown.cliFilters += calls
        totalRawBytes += volume
        totalReturnedBytes += delivered
        break
      case 'fast_search':
      case 'fast_check':
        breakdown.fastTools += calls
        totalRawBytes += volume
        totalReturnedBytes += delivered
        break
      case 'interception':
        breakdown.interceptions += calls
        breakdown.requestedBytes += volume
        breakdown.hintBytes += delivered
        break
      case 'command_guard':
        breakdown.interceptions += calls
        breakdown.commandGuards += calls
        breakdown.requestedBytes += volume
        breakdown.hintBytes += delivered
        break
      case 'dedup':
        breakdown.readDedups += calls
        breakdown.requestedBytes += volume
        breakdown.hintBytes += delivered
        break
      case 'modified_diff':
        breakdown.diffReads += calls
        breakdown.requestedBytes += volume
        breakdown.hintBytes += delivered
        break
      case 'fast_slice':
      case 'fast_edit':
        breakdown.fastTools += calls
        totalReturnedBytes += delivered
        break
      case 'index':
        breakdown.indexes += calls
        breakdown.indexedBytes += volume
        totalReturnedBytes += delivered
        break
      case 'retrieval':
        breakdown.retrievedBytes += delivered
        totalReturnedBytes += delivered
        break
      default:
        break
    }
  }

  const { keptOutBytes, savingsPercent, savedTokens } = byteBalance(
    totalRawBytes,
    totalReturnedBytes
  )
  const { indexedSources, indexedChunks } = readIndexedCounts(db, sourceCols, scopeWhere, params)

  return {
    rawBytes: totalRawBytes,
    returnedBytes: totalReturnedBytes,
    savedBytes: keptOutBytes,
    savedTokens,
    savingsPercent,
    indexedChunks,
    indexedSources,
    interceptionsCount: breakdown.interceptions,
    breakdown,
    ledgerMode: 'v2_output_ledger',
    ...(scope === 'current' ? { sessionMatched: Boolean(sessionMatched) } : {})
  }
}
