import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  ContextDiagnosticsQuery,
  ContextDiagnosticsSafety,
  ContextDiagnosticsSavings,
  ContextDiagnosticsScope,
  ContextDiagnosticsSnapshot,
  ContextDiagnosticsStorage
} from '../../shared/agent-usage/rate-limits/context-diagnostics-types'

type SafetyBucket = {
  precheckCalls?: number
  heavyCalls?: number
  heavyTriggeredFalse?: number
  heavyCharsTotal?: number
  heavyDurationMs?: number
  streamMain?: number
  streamPrecheck?: number
  streamHeavy?: number
  reasons?: Record<string, number>
}

type SafetyAuditStateFile = {
  buckets?: Record<string, SafetyBucket>
  recentHeavyEvents?: { ts?: number }[]
}

const SAFETY_WINDOW_HOURS = 5
const SAFETY_PRECHECK_LIMIT = 4400

function safeStatSize(filePath: string): number {
  try {
    return fs.statSync(filePath).size
  } catch {
    return 0
  }
}

function readSafetyAudit(statePath: string, nowMs: number): ContextDiagnosticsSafety | null {
  if (!fs.existsSync(statePath)) {
    return null
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8')) as SafetyAuditStateFile
    const minBucket = Math.floor((nowMs - SAFETY_WINDOW_HOURS * 3600 * 1000) / 60_000)
    let precheckCalls = 0
    let heavyCalls = 0
    let heavyFalse = 0
    let heavyCharsTotal = 0
    let heavyDurationMs = 0
    let streamMain = 0
    let streamBg = 0
    const reasonTotals = new Map<string, number>()

    for (const [key, bucket] of Object.entries(parsed.buckets ?? {})) {
      const minuteId = Number.parseInt(key, 10)
      if (!Number.isFinite(minuteId) || minuteId < minBucket || !bucket) {
        continue
      }
      precheckCalls += bucket.precheckCalls ?? 0
      heavyCalls += bucket.heavyCalls ?? 0
      heavyFalse += bucket.heavyTriggeredFalse ?? 0
      heavyCharsTotal += bucket.heavyCharsTotal ?? 0
      heavyDurationMs += bucket.heavyDurationMs ?? 0
      streamMain += bucket.streamMain ?? 0
      streamBg += (bucket.streamPrecheck ?? 0) + (bucket.streamHeavy ?? 0)
      for (const [reason, count] of Object.entries(bucket.reasons ?? {})) {
        if (typeof count === 'number' && count > 0) {
          reasonTotals.set(reason, (reasonTotals.get(reason) ?? 0) + count)
        }
      }
    }

    const fiveMinAgo = nowMs - 5 * 60 * 1000
    const recentHeavy5mCount = (parsed.recentHeavyEvents ?? []).filter(
      (ev) => typeof ev?.ts === 'number' && ev.ts >= fiveMinAgo
    ).length
    const totalRequests = streamMain + streamBg
    const reasonSum = Array.from(reasonTotals.values()).reduce((sum, n) => sum + n, 0)
    let topReason: ContextDiagnosticsSafety['topReason'] = null
    for (const [name, count] of reasonTotals.entries()) {
      if (!topReason || count > topReason.count) {
        topReason = {
          name,
          count,
          sharePercent: reasonSum > 0 ? Math.round((count / reasonSum) * 1000) / 10 : 0
        }
      }
    }

    return {
      windowHours: SAFETY_WINDOW_HOURS,
      precheckCalls,
      precheckLimit: SAFETY_PRECHECK_LIMIT,
      heavyCalls,
      heavyFalsePositiveRate: heavyCalls > 0 ? Math.round((heavyFalse / heavyCalls) * 100) : 0,
      heavyAvgChars: heavyCalls > 0 ? Math.round(heavyCharsTotal / heavyCalls) : 0,
      heavyDurationMs: Math.round(heavyDurationMs),
      recentHeavy5mCount,
      backgroundSharePercent:
        totalRequests > 0 ? Math.round((streamBg / totalRequests) * 1000) / 10 : 0,
      backgroundRequests: streamBg,
      totalRequests,
      topReason
    }
  } catch {
    return null
  }
}

function emptySavings(): ContextDiagnosticsSavings {
  return {
    rawBytes: 0,
    returnedBytes: 0,
    savedBytes: 0,
    savedTokens: 0,
    savingsPercent: 0,
    indexedChunks: 0,
    indexedSources: 0,
    interceptionsCount: 0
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

async function readSqliteSavings(
  dbPath: string,
  scope: ContextDiagnosticsScope,
  sessionIds: string[]
): Promise<ContextDiagnosticsSavings | null> {
  if (!fs.existsSync(dbPath)) {
    return null
  }
  if (scope === 'current' && sessionIds.length === 0) {
    return emptySavings()
  }
  try {
    const sqlite = (await import('node:sqlite')) as {
      DatabaseSync: new (
        location: string,
        options?: { readOnly?: boolean }
      ) => {
        prepare: (sql: string) => {
          get: (...params: string[]) => Record<string, number | null> | undefined
        }
        close: () => void
      }
    }
    const db = new sqlite.DatabaseSync(dbPath, { readOnly: true })
    try {
      const whereClause =
        scope === 'current' ? ` WHERE session_id IN (${sessionIds.map(() => '?').join(', ')})` : ''
      const params = scope === 'current' ? sessionIds : []
      const ev = db
        .prepare(
          `SELECT COALESCE(SUM(sandbox_bytes), 0) AS raw_b, COALESCE(SUM(returned_bytes), 0) AS ret_b FROM events${whereClause}`
        )
        .get(...params)
      const gh = db
        .prepare(
          `SELECT COUNT(*) AS cnt, COALESCE(SUM(file_size), 0) AS fs_b, COALESCE(SUM(recall_bytes), 0) AS rc_b FROM ghost_interceptions${whereClause}`
        )
        .get(...params)
      const chunks = db.prepare(`SELECT COUNT(*) AS c FROM chunks${whereClause}`).get(...params)
      const sources = db.prepare(`SELECT COUNT(*) AS c FROM sources${whereClause}`).get(...params)
      const rawBytes = Number(ev?.raw_b ?? 0) + Number(gh?.fs_b ?? 0)
      const returnedBytes = Number(ev?.ret_b ?? 0) + Number(gh?.rc_b ?? 0)
      const savedBytes = Math.max(0, rawBytes - returnedBytes)
      return {
        rawBytes,
        returnedBytes,
        savedBytes,
        savedTokens: Math.round(savedBytes / 4),
        savingsPercent: rawBytes > 0 ? Math.round((savedBytes / rawBytes) * 1000) / 10 : 0,
        indexedChunks: Number(chunks?.c ?? 0),
        indexedSources: Number(sources?.c ?? 0),
        interceptionsCount: Number(gh?.cnt ?? 0)
      }
    } finally {
      db.close()
    }
  } catch {
    return null
  }
}

function readStorageAndGuardrails(dartDir: string, dbPath: string): ContextDiagnosticsStorage {
  let cliFilterEnabled = true
  let readDedupEnabled = true
  let inlineCapKb = 7.9
  try {
    const cfgPath = path.join(dartDir, 'config.json')
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Record<string, unknown>
      if (typeof cfg.cliFilter === 'boolean') {
        cliFilterEnabled = cfg.cliFilter
      }
      if (typeof cfg.readDedup === 'boolean') {
        readDedupEnabled = cfg.readDedup
      }
      if (typeof cfg.maxOutputBytes === 'number' && cfg.maxOutputBytes > 0) {
        inlineCapKb = Math.round((cfg.maxOutputBytes / 1024) * 10) / 10
      }
    }
  } catch {
    // Keep defaults on malformed optional config.
  }
  const dbBytes = safeStatSize(dbPath) + safeStatSize(`${dbPath}-wal`)
  return {
    engineLabel: 'SQLite (WAL)',
    dbBytes,
    cliFilterEnabled,
    readDedupEnabled,
    inlineCapKb
  }
}

export async function readLocalContextDiagnostics(
  query?: ContextDiagnosticsQuery,
  nowMs = Date.now(),
  dartDirOverride?: string
): Promise<ContextDiagnosticsSnapshot> {
  const scope: ContextDiagnosticsScope = query?.scope === 'global' ? 'global' : 'current'
  const sessionIds = normalizeSessionIds(query?.sessionIds)
  const dartDir = dartDirOverride ?? path.join(os.homedir(), '.agy-dart')
  const dbPath = path.join(dartDir, 'context.db')
  const safetyPath = path.join(dartDir, 'safety-audit-state.json')
  const installed = fs.existsSync(dartDir) && (fs.existsSync(dbPath) || fs.existsSync(safetyPath))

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

  const [savings, safety] = await Promise.all([
    readSqliteSavings(dbPath, scope, sessionIds),
    scope === 'global' ? Promise.resolve(readSafetyAudit(safetyPath, nowMs)) : Promise.resolve(null)
  ])
  return {
    collectedAt: nowMs,
    scope,
    agyDartInstalled: true,
    savings,
    safety,
    storage: readStorageAndGuardrails(dartDir, dbPath)
  }
}
