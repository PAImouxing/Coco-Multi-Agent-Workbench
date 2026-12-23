import { stat } from 'node:fs/promises'
import { pathExists } from '../storage/coco-async-file-io'
import type {
  ContextDiagnosticsScope,
  ContextDiagnosticsStorage,
  ContextGuardrailKind,
  ContextGuardrailToggleRequest,
  ContextGuardrailToggleResult
} from '../../shared/agent-usage/rate-limits/context-diagnostics-types'
import {
  parseCutoffKbFromMeta,
  readAgyDartConfig,
  type AgyDartResolvedConfig
} from './agy-dart-config'

export { readAgyDartConfig, type AgyDartResolvedConfig }

async function safeStatSize(filePath: string): Promise<number> {
  try {
    return (await stat(filePath)).size
  } catch {
    return 0
  }
}

function resolveMetaBool(
  getMeta: (key: string) => string | null,
  prefix: 'cli_filter' | 'read_dedup',
  sessionId: string | null
): boolean {
  if (sessionId && sessionId !== 'all' && sessionId !== 'lifetime') {
    const sVal = getMeta(`${prefix}:session:${sessionId}`)
    if (sVal !== null) {
      return sVal !== 'false' && sVal !== '0'
    }
    if (sessionId !== 'app') {
      const aVal = getMeta(`${prefix}:session:app`)
      if (aVal !== null) {
        return aVal !== 'false' && aVal !== '0'
      }
    }
  }
  const gVal = getMeta(`${prefix}:global`)
  if (gVal !== null) {
    return gVal !== 'false' && gVal !== '0'
  }
  return true
}

type SqliteReadableDb = {
  prepare: (sql: string) => { get: (...params: string[]) => Record<string, unknown> | undefined }
}

function hasKnownSessionInDb(db: SqliteReadableDb, sessionId: string | null): boolean {
  if (!sessionId || sessionId === 'all' || sessionId === 'lifetime') {
    return false
  }
  const tableChecks = [
    'SELECT 1 AS hit FROM events WHERE session_id = ? LIMIT 1',
    'SELECT 1 AS hit FROM ghost_interceptions WHERE session_id = ? LIMIT 1',
    'SELECT 1 AS hit FROM chunks WHERE session_id = ? LIMIT 1',
    'SELECT 1 AS hit FROM sources WHERE session_id = ? LIMIT 1'
  ]
  for (const sql of tableChecks) {
    try {
      if (db.prepare(sql).get(sessionId)) {
        return true
      }
    } catch {
      // Optional table may not exist in older/minimal databases.
    }
  }
  return false
}

export async function readStorageAndGuardrails(
  config: AgyDartResolvedConfig,
  scope: ContextDiagnosticsScope,
  sessionIds: string[]
): Promise<ContextDiagnosticsStorage> {
  const {
    dbPath,
    cliFilterDisabledByConfig,
    readDedupDisabledByConfig,
    watchdogEnvOverride,
    watchdogLockedByConfig,
    watchdogConfigDefault,
    inlineCapKb
  } = config
  let cliFilterEnabled = !cliFilterDisabledByConfig
  let readDedupEnabled = !readDedupDisabledByConfig
  let watchdogEnabled = watchdogEnvOverride ?? watchdogConfigDefault
  let cutoffKb = config.cutoffKb
  const candidateSid = scope === 'current' ? (sessionIds[0] ?? null) : null
  let guardrailTargetScope: ContextDiagnosticsScope = 'global'

  if (await pathExists(dbPath)) {
    try {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: node:sqlite is a built-in Node runtime module exposing DatabaseSync.
      const sqlite = (await import('node:sqlite')) as {
        DatabaseSync: new (
          location: string,
          options?: { readOnly?: boolean }
        ) => SqliteReadableDb & {
          exec: (sql: string) => void
          close: () => void
        }
      }
      const db = new sqlite.DatabaseSync(dbPath, { readOnly: true })
      try {
        db.exec('PRAGMA busy_timeout = 3000;')
        const matchedSid = hasKnownSessionInDb(db, candidateSid) ? candidateSid : null
        guardrailTargetScope = matchedSid ? 'current' : 'global'
        const stmt = db.prepare('SELECT value FROM meta WHERE key = ?')
        const getMeta = (key: string): string | null => {
          const row = stmt.get(key)
          return typeof row?.value === 'string' ? row.value : null
        }
        if (!cliFilterDisabledByConfig) {
          cliFilterEnabled = resolveMetaBool(getMeta, 'cli_filter', matchedSid)
        }
        if (!readDedupDisabledByConfig) {
          readDedupEnabled = resolveMetaBool(getMeta, 'read_dedup', matchedSid)
        }
        if (!watchdogLockedByConfig) {
          const wVal = getMeta('watchdog:enabled')
          if (wVal !== null) {
            watchdogEnabled = wVal !== 'false' && wVal !== '0'
          }
        }
        const metaCutoff =
          (matchedSid ? parseCutoffKbFromMeta(getMeta(`cutoff:session:${matchedSid}`)) : null) ??
          parseCutoffKbFromMeta(getMeta('cutoff:global'))
        if (metaCutoff !== null) {
          cutoffKb = metaCutoff
        }
      } finally {
        db.close()
      }
    } catch {
      // Legacy context.db without meta table keeps default enabled states.
    }
  }

  const [dbSize, walSize] = await Promise.all([safeStatSize(dbPath), safeStatSize(`${dbPath}-wal`)])
  const dbBytes = dbSize + walSize
  return {
    engineLabel: 'SQLite (WAL)',
    dbBytes,
    cliFilterEnabled,
    readDedupEnabled,
    cliFilterLockedByConfig: cliFilterDisabledByConfig,
    readDedupLockedByConfig: readDedupDisabledByConfig,
    watchdogEnabled,
    watchdogLockedByConfig,
    guardrailTargetScope,
    inlineCapKb,
    cutoffKb,
    readGuardMode: config.readGuardMode
  }
}

export async function toggleLocalContextGuardrail(
  request: ContextGuardrailToggleRequest,
  dartDirOverride?: string
): Promise<ContextGuardrailToggleResult> {
  const guardrail: ContextGuardrailKind | null =
    request?.guardrail === 'cliFilter' ||
    request?.guardrail === 'readDedup' ||
    request?.guardrail === 'watchdog'
      ? request.guardrail
      : null
  const scope: ContextDiagnosticsScope = request?.scope === 'global' ? 'global' : 'current'
  if (!guardrail || typeof request?.enabled !== 'boolean') {
    return {
      ok: false,
      guardrail: guardrail ?? 'cliFilter',
      enabled: false,
      scope,
      error: '无效的护栏开关参数。'
    }
  }

  const config = await readAgyDartConfig(dartDirOverride)
  const { dbPath } = config
  if (!(await pathExists(dbPath))) {
    return {
      ok: false,
      guardrail,
      enabled: false,
      scope,
      error: '未找到本地 agy-dart 数据库（context.db）。'
    }
  }

  if (
    (guardrail === 'cliFilter' && config.cliFilterDisabledByConfig) ||
    (guardrail === 'readDedup' && config.readDedupDisabledByConfig)
  ) {
    return {
      ok: false,
      guardrail,
      enabled: false,
      scope,
      error: '该护栏已在 ~/.agy-dart/config.json 或环境变量中硬禁用，无法通过开关开启。'
    }
  }
  if (guardrail === 'watchdog' && config.watchdogLockedByConfig) {
    return {
      ok: false,
      guardrail,
      enabled: Boolean(config.watchdogEnvOverride),
      scope: 'global',
      error: '看门狗已通过环境变量 AGY_DART_STALL_WATCHDOG 锁定，无法通过开关修改。'
    }
  }

  const strVal = request.enabled ? 'true' : 'false'
  const trimmedSid = typeof request.sessionId === 'string' ? request.sessionId.trim() : ''

  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: node:sqlite is a built-in Node runtime module exposing DatabaseSync.
    const sqlite = (await import('node:sqlite')) as {
      DatabaseSync: new (location: string) => {
        exec: (sql: string) => void
        prepare: (sql: string) => {
          get: (...params: string[]) => Record<string, unknown> | undefined
          run: (...params: string[]) => void
        }
        close: () => void
      }
    }
    const db = new sqlite.DatabaseSync(dbPath)
    let writtenScope: ContextDiagnosticsScope = 'global'
    try {
      db.exec('PRAGMA busy_timeout = 3000;')
      db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);')
      const upsert = db.prepare(
        'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      if (guardrail === 'watchdog') {
        upsert.run('watchdog:enabled', strVal)
        writtenScope = 'global'
      } else {
        const prefix = guardrail === 'cliFilter' ? 'cli_filter' : 'read_dedup'
        const useSessionKey =
          scope === 'current' && hasKnownSessionInDb(db, trimmedSid.length > 0 ? trimmedSid : null)
        if (useSessionKey) {
          upsert.run(`${prefix}:session:${trimmedSid}`, strVal)
          writtenScope = 'current'
        } else {
          upsert.run(`${prefix}:global`, strVal)
          db.prepare('DELETE FROM meta WHERE key IN (?, ?)').run(
            `${prefix}:session:app`,
            `${prefix}:session:default`
          )
          writtenScope = 'global'
        }
      }
    } finally {
      db.close()
    }
    return {
      ok: true,
      guardrail,
      enabled: request.enabled,
      scope: writtenScope
    }
  } catch (err) {
    return {
      ok: false,
      guardrail,
      enabled: false,
      scope,
      error: err instanceof Error ? err.message : '写入 agy-dart 数据库失败。'
    }
  }
}
