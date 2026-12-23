import { pathExists } from '../storage/coco-async-file-io'
import type {
  ContextDiagnosticsQuery,
  ContextDiagnosticsSavings,
  ContextDiagnosticsSavingsBreakdown,
  ContextDiagnosticsScope,
  ContextDiagnosticsSnapshot
} from '../../shared/agent-usage/rate-limits/context-diagnostics-types'
import { readAgyDartConfig } from './agy-dart-config'
import {
  hasMatchedSessionInDb,
  readIndexedCounts,
  readV2OutputLedgerSavings,
  type SqliteReadOnlyConnection
} from './agy-dart-output-ledger'
import { readSafetyAudit } from './agy-dart-safety-audit'
import { readStorageAndGuardrails, toggleLocalContextGuardrail } from './context-guardrail-store'

export { toggleLocalContextGuardrail }

function emptySavings(sessionMatched?: boolean): ContextDiagnosticsSavings {
  return {
    rawBytes: 0,
    returnedBytes: 0,
    savedBytes: 0,
    savedTokens: 0,
    savingsPercent: 0,
    indexedChunks: 0,
    indexedSources: 0,
    interceptionsCount: 0,
    ...(typeof sessionMatched === 'boolean' ? { sessionMatched } : {})
  }
}

function normalizeSessionIds(sessionIds?: string[]): string[] {
  if (!Array.isArray(sessionIds)) {
    return []
  }
  const unique = new Set<string>()
  for (const raw of sessionIds) {
    if (typeof raw === 'string') {
      const trimmed = raw.trim()
      if (trimmed.length > 0) {
        unique.add(trimmed)
      }
    }
  }
  return Array.from(unique).slice(0, 16)
}

function getTableColumns(db: SqliteReadOnlyConnection, tableName: string): Set<string> {
  try {
    const rows = db.prepare(`PRAGMA table_info(${tableName})`).all()
    const cols = new Set<string>()
    for (const row of rows) {
      if (typeof row?.name === 'string') {
        cols.add(row.name)
      }
    }
    return cols
  } catch {
    return new Set<string>()
  }
}

async function readSqliteSavings(
  dbPath: string,
  scope: ContextDiagnosticsScope,
  sessionIds: string[]
): Promise<ContextDiagnosticsSavings | null> {
  if (!(await pathExists(dbPath))) {
    return null
  }
  if (scope === 'current' && sessionIds.length === 0) {
    return emptySavings(false)
  }
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: node:sqlite is a built-in Node runtime module exposing DatabaseSync.
    const sqlite = (await import('node:sqlite')) as {
      DatabaseSync: new (
        location: string,
        options?: { readOnly?: boolean }
      ) => SqliteReadOnlyConnection
    }
    const db = new sqlite.DatabaseSync(dbPath, { readOnly: true })
    try {
      db.exec('PRAGMA busy_timeout = 3000;')
      const placeholders = sessionIds.map(() => '?').join(', ')
      const scopeWhere = scope === 'current' ? ` WHERE session_id IN (${placeholders})` : ''
      const params = scope === 'current' ? sessionIds : []

      const eventCols = getTableColumns(db, 'events')
      const sourceCols = getTableColumns(db, 'sources')
      const sessionMatched =
        scope === 'current' ? hasMatchedSessionInDb(db, sessionIds, placeholders) : undefined
      const hasBytes = eventCols.has('bytes')
      const hasKey = eventCols.has('key')
      const hasKind = eventCols.has('kind')
      const hasOutputBytes = eventCols.has('output_bytes')
      const hasTool = eventCols.has('tool')
      const hasSourceId = eventCols.has('source_id')

      // agy-dart v1.22.11+ tracks per-event delivered bytes in output_bytes; fall back to legacy SQL on older DBs.
      if (hasOutputBytes && hasKind) {
        return readV2OutputLedgerSavings(db, {
          hasKey,
          sourceCols,
          scope,
          scopeWhere,
          params,
          sessionMatched
        })
      }

      const eventWhereParts: string[] = []
      if (scope === 'current') {
        eventWhereParts.push(`session_id IN (${placeholders})`)
      }
      if (hasKey) {
        eventWhereParts.push(`COALESCE(key, '') != 'dedup_bypass'`)
      }
      const eventWhere = eventWhereParts.length > 0 ? ` WHERE ${eventWhereParts.join(' AND ')}` : ''

      const evSql = hasBytes
        ? `SELECT
             COALESCE(SUM(MAX(COALESCE(sandbox_bytes, 0), COALESCE(bytes, 0), COALESCE(returned_bytes, 0))), 0) AS raw_b,
             COALESCE(SUM(COALESCE(returned_bytes, 0)), 0) AS ret_b,
             COALESCE(SUM(MAX(0, MAX(COALESCE(sandbox_bytes, 0), COALESCE(bytes, 0), COALESCE(returned_bytes, 0)) - COALESCE(returned_bytes, 0))), 0) AS kept_b
           FROM events${eventWhere}`
        : `SELECT
             COALESCE(SUM(COALESCE(sandbox_bytes, 0)), 0) AS raw_b,
             COALESCE(SUM(COALESCE(returned_bytes, 0)), 0) AS ret_b,
             COALESCE(SUM(MAX(0, COALESCE(sandbox_bytes, 0) - COALESCE(returned_bytes, 0))), 0) AS kept_b
           FROM events${eventWhere}`
      const ev = db.prepare(evSql).get(...params)

      let breakdown: ContextDiagnosticsSavingsBreakdown | undefined
      let eventInterceptions = 0
      if (hasKind) {
        const bdSql = hasKey
          ? `SELECT
               COALESCE(SUM(CASE WHEN kind = 'cli_filter' THEN 1 ELSE 0 END), 0) AS cli_filters,
               COALESCE(SUM(CASE WHEN kind = 'dedup' AND COALESCE(key, '') NOT IN ('dedup_bypass', 'modified_diff') THEN 1 ELSE 0 END), 0) AS read_dedups,
               COALESCE(SUM(CASE WHEN kind = 'dedup' AND key = 'modified_diff' THEN 1 ELSE 0 END), 0) AS diff_reads,
               COALESCE(SUM(CASE WHEN kind IN ('fast_slice', 'fast_check', 'fast_search') THEN 1 ELSE 0 END), 0) AS fast_tools,
               COALESCE(SUM(CASE WHEN kind = 'interception' THEN 1 ELSE 0 END), 0) AS interceptions
             FROM events${scopeWhere}`
          : `SELECT
               COALESCE(SUM(CASE WHEN kind = 'cli_filter' THEN 1 ELSE 0 END), 0) AS cli_filters,
               COALESCE(SUM(CASE WHEN kind = 'dedup' THEN 1 ELSE 0 END), 0) AS read_dedups,
               0 AS diff_reads,
               COALESCE(SUM(CASE WHEN kind IN ('fast_slice', 'fast_check', 'fast_search') THEN 1 ELSE 0 END), 0) AS fast_tools,
               COALESCE(SUM(CASE WHEN kind = 'interception' THEN 1 ELSE 0 END), 0) AS interceptions
             FROM events${scopeWhere}`
        const bdRow = db.prepare(bdSql).get(...params)
        eventInterceptions = Number(bdRow?.interceptions ?? 0)
        breakdown = {
          cliFilters: Number(bdRow?.cli_filters ?? 0),
          readDedups: Number(bdRow?.read_dedups ?? 0),
          diffReads: Number(bdRow?.diff_reads ?? 0),
          fastTools: Number(bdRow?.fast_tools ?? 0),
          interceptions: eventInterceptions
        }
      }

      let ghCount = 0
      let ghFileBytes = 0
      let ghRecallBytes = 0
      try {
        const gh = db
          .prepare(
            `SELECT COUNT(*) AS cnt, COALESCE(SUM(file_size), 0) AS fs_b, COALESCE(SUM(recall_bytes), 0) AS rc_b FROM ghost_interceptions${scopeWhere}`
          )
          .get(...params)
        ghCount = Number(gh?.cnt ?? 0)
        ghFileBytes = Number(gh?.fs_b ?? 0)
        ghRecallBytes = Number(gh?.rc_b ?? 0)
      } catch {
        // Optional legacy table may be absent in minimal schemas.
      }

      let rawBytes = Number(ev?.raw_b ?? 0)
      let returnedBytes = Number(ev?.ret_b ?? 0)
      let keptBytes = Number(ev?.kept_b ?? 0)

      // Align with agy-dart v1.21.25: avoid double-counting ghost_interceptions when events already log interceptions.
      if (eventInterceptions === 0 && ghCount > 0) {
        rawBytes += ghFileBytes
        returnedBytes += ghRecallBytes
        keptBytes += Math.max(0, ghFileBytes - ghRecallBytes)
      }

      if (sourceCols.has('kind') && sourceCols.has('bytes_total')) {
        try {
          const unrecWhereParts = [
            `s.kind NOT IN ('execution', 'batch', 'tool_output', 'exec', 'memory')`
          ]
          if (sourceCols.has('id') && hasTool && hasSourceId) {
            unrecWhereParts.push(
              `NOT EXISTS (SELECT 1 FROM events e WHERE e.tool = 'ctx_index' AND e.source_id = s.id)`
            )
          }
          if (scope === 'current') {
            unrecWhereParts.push(`s.session_id IN (${placeholders})`)
          }
          const unrec = db
            .prepare(
              `SELECT COALESCE(SUM(s.bytes_total), 0) AS unrec_b FROM sources s WHERE ${unrecWhereParts.join(' AND ')}`
            )
            .get(...params)
          const unrecordedBytes = Number(unrec?.unrec_b ?? 0)
          if (unrecordedBytes > 0) {
            rawBytes += unrecordedBytes
            keptBytes += unrecordedBytes
          }
        } catch {
          // Skip unrecordedSources fallback if schema lacks expected columns.
        }
      }

      const { indexedSources, indexedChunks } = readIndexedCounts(
        db,
        sourceCols,
        scopeWhere,
        params
      )

      const savedBytes = Math.max(0, keptBytes)
      return {
        rawBytes,
        returnedBytes,
        savedBytes,
        savedTokens: Math.round(savedBytes / 4),
        savingsPercent: rawBytes > 0 ? Math.round((savedBytes / rawBytes) * 1000) / 10 : 0,
        indexedChunks,
        indexedSources,
        interceptionsCount: Math.max(eventInterceptions, ghCount),
        ...(breakdown ? { breakdown } : {}),
        ledgerMode: 'legacy',
        ...(scope === 'current' ? { sessionMatched: Boolean(sessionMatched) } : {})
      }
    } finally {
      db.close()
    }
  } catch {
    return null
  }
}

export async function readLocalContextDiagnostics(
  query?: ContextDiagnosticsQuery,
  nowMs = Date.now(),
  dartDirOverride?: string
): Promise<ContextDiagnosticsSnapshot> {
  const scope: ContextDiagnosticsScope = query?.scope === 'global' ? 'global' : 'current'
  const sessionIds = normalizeSessionIds(query?.sessionIds)
  const config = await readAgyDartConfig(dartDirOverride)
  const [dbExists, safetyExists] = await Promise.all([
    pathExists(config.dbPath),
    pathExists(config.safetyPath)
  ])
  const installed = dbExists || safetyExists

  if (!installed) {
    return {
      collectedAt: nowMs,
      scope,
      agyDartInstalled: false,
      savings: null,
      safety: null,
      storage: null
    }
  }

  const shouldReadSafety = scope === 'global' || query?.includeSafety === true
  const [savings, safety, storage] = await Promise.all([
    readSqliteSavings(config.dbPath, scope, sessionIds),
    shouldReadSafety
      ? readSafetyAudit(
          config.safetyPath,
          nowMs,
          config.safetyWindowHours,
          config.safetyPrecheckLimit
        )
      : Promise.resolve(null),
    readStorageAndGuardrails(config, scope, sessionIds)
  ])
  return {
    collectedAt: nowMs,
    scope,
    agyDartInstalled: true,
    savings,
    safety,
    storage
  }
}
