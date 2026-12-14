import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  readLocalContextDiagnostics,
  toggleLocalContextGuardrail
} from './context-diagnostics-reader'

describe('readLocalContextDiagnostics', () => {
  it('filters sqlite savings strictly by sessionIds in current scope and returns global totals in global scope', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-ctx-diag-'))
    try {
      const dbPath = path.join(tmpDir, 'context.db')
      const { DatabaseSync } = (await import('node:sqlite')) as {
        DatabaseSync: new (location: string) => {
          exec: (sql: string) => void
          close: () => void
        }
      }
      const db = new DatabaseSync(dbPath)
      db.exec(`
        CREATE TABLE events (session_id TEXT, sandbox_bytes INTEGER, returned_bytes INTEGER);
        CREATE TABLE ghost_interceptions (session_id TEXT, file_size INTEGER, recall_bytes INTEGER);
        CREATE TABLE chunks (session_id TEXT);
        CREATE TABLE sources (session_id TEXT);
        INSERT INTO events VALUES ('conv-a', 40000, 4000);
        INSERT INTO events VALUES ('conv-b', 400000, 20000);
        INSERT INTO ghost_interceptions VALUES ('conv-a', 20000, 0);
        INSERT INTO ghost_interceptions VALUES ('conv-b', 100000, 0);
        INSERT INTO chunks VALUES ('conv-a'), ('conv-b'), ('conv-b');
        INSERT INTO sources VALUES ('conv-a'), ('conv-b');
      `)
      db.close()

      const now = Date.now()
      const currentBucket = Math.floor(now / 60_000)
      fs.writeFileSync(
        path.join(tmpDir, 'safety-audit-state.json'),
        JSON.stringify({
          buckets: {
            [String(currentBucket)]: {
              precheckCalls: 12,
              heavyCalls: 2,
              heavyTriggeredFalse: 2,
              heavyCharsTotal: 400_000,
              heavyDurationMs: 5000,
              streamMain: 10,
              streamPrecheck: 10,
              streamHeavy: 2
            }
          },
          recentHeavyEvents: [{ ts: now - 10_000 }]
        })
      )

      const onlyA = await readLocalContextDiagnostics(
        { scope: 'current', sessionIds: ['conv-a'] },
        now,
        tmpDir
      )
      expect(onlyA.scope).toBe('current')
      expect(onlyA.savings?.rawBytes).toBe(60_000)
      expect(onlyA.savings?.returnedBytes).toBe(4_000)
      expect(onlyA.savings?.interceptionsCount).toBe(1)
      expect(onlyA.savings?.indexedChunks).toBe(1)
      expect(onlyA.safety).toBeNull()

      const noSession = await readLocalContextDiagnostics(
        { scope: 'current', sessionIds: [] },
        now,
        tmpDir
      )
      expect(noSession.savings?.savedBytes).toBe(0)
      expect(noSession.safety).toBeNull()

      const globalSnap = await readLocalContextDiagnostics({ scope: 'global' }, now, tmpDir)
      expect(globalSnap.scope).toBe('global')
      expect(globalSnap.savings?.rawBytes).toBe(560_000)
      expect(globalSnap.savings?.indexedChunks).toBe(3)
      expect(globalSnap.safety?.precheckCalls).toBe(12)
      expect(globalSnap.safety?.heavyCalls).toBe(2)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('toggles cliFilter and readDedup in sqlite meta table across current/global scopes and enforces config locks', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-ctx-guardrail-'))
    try {
      const dbPath = path.join(tmpDir, 'context.db')
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: node:sqlite is a built-in Node runtime module exposing DatabaseSync.
      const { DatabaseSync } = (await import('node:sqlite')) as {
        DatabaseSync: new (location: string) => {
          exec: (sql: string) => void
          prepare: (sql: string) => { get: (...args: string[]) => { value?: string } | undefined }
          close: () => void
        }
      }
      const db = new DatabaseSync(dbPath)
      db.exec(`
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE events (session_id TEXT, sandbox_bytes INTEGER, returned_bytes INTEGER);
        CREATE TABLE ghost_interceptions (session_id TEXT, file_size INTEGER, recall_bytes INTEGER);
        CREATE TABLE chunks (session_id TEXT);
        CREATE TABLE sources (session_id TEXT);
        INSERT INTO events VALUES ('conv-a', 1000, 200);
        INSERT INTO meta VALUES ('cli_filter:session:app', 'false');
        INSERT INTO meta VALUES ('cli_filter:session:default', 'false');
      `)
      db.close()

      // 1. Scope isolation: toggling current session that exists in db writes session:<id> without mutating global
      const offSession = await toggleLocalContextGuardrail(
        { guardrail: 'cliFilter', enabled: false, scope: 'current', sessionId: 'conv-a' },
        tmpDir
      )
      expect(offSession.ok).toBe(true)
      expect(offSession.enabled).toBe(false)
      expect(offSession.scope).toBe('current')

      const snapA = await readLocalContextDiagnostics(
        { scope: 'current', sessionIds: ['conv-a'] },
        Date.now(),
        tmpDir
      )
      expect(snapA.storage?.cliFilterEnabled).toBe(false)
      expect(snapA.storage?.readDedupEnabled).toBe(true)
      expect(snapA.storage?.guardrailTargetScope).toBe('current')

      // 1b. Unknown sessionId must NOT write an orphan session key; falls back to global explicitly
      const fallbackGlobal = await toggleLocalContextGuardrail(
        { guardrail: 'readDedup', enabled: false, scope: 'current', sessionId: 'tab-unknown' },
        tmpDir
      )
      expect(fallbackGlobal.ok).toBe(true)
      expect(fallbackGlobal.scope).toBe('global')
      const unknownSnap = await readLocalContextDiagnostics(
        { scope: 'current', sessionIds: ['tab-unknown'] },
        Date.now(),
        tmpDir
      )
      expect(unknownSnap.storage?.guardrailTargetScope).toBe('global')
      expect(unknownSnap.storage?.readDedupEnabled).toBe(false)
      const orphanCheckDb = new DatabaseSync(dbPath)
      try {
        expect(
          orphanCheckDb
            .prepare('SELECT value FROM meta WHERE key = ?')
            .get('read_dedup:session:tab-unknown')
        ).toBeUndefined()
        expect(
          orphanCheckDb.prepare('SELECT value FROM meta WHERE key = ?').get('read_dedup:global')
            ?.value
        ).toBe('false')
      } finally {
        orphanCheckDb.close()
      }
      await toggleLocalContextGuardrail(
        { guardrail: 'readDedup', enabled: true, scope: 'global' },
        tmpDir
      )

      // Idempotent repeat toggle with same target value must succeed cleanly
      const offSessionRepeat = await toggleLocalContextGuardrail(
        { guardrail: 'cliFilter', enabled: false, scope: 'current', sessionId: 'conv-a' },
        tmpDir
      )
      expect(offSessionRepeat.ok).toBe(true)
      expect(offSessionRepeat.enabled).toBe(false)

      // 2. Global toggle writes :global and clears session:app + session:default like agy-dart
      const onGlobal = await toggleLocalContextGuardrail(
        { guardrail: 'cliFilter', enabled: true, scope: 'global' },
        tmpDir
      )
      expect(onGlobal.ok).toBe(true)
      expect(onGlobal.enabled).toBe(true)

      const verifyDb = new DatabaseSync(dbPath)
      try {
        expect(
          verifyDb.prepare('SELECT value FROM meta WHERE key = ?').get('cli_filter:global')?.value
        ).toBe('true')
        expect(
          verifyDb.prepare('SELECT value FROM meta WHERE key = ?').get('cli_filter:session:app')
        ).toBeUndefined()
        expect(
          verifyDb.prepare('SELECT value FROM meta WHERE key = ?').get('cli_filter:session:default')
        ).toBeUndefined()
      } finally {
        verifyDb.close()
      }

      // Toggle readDedup globally off and verify read-back
      const offDedup = await toggleLocalContextGuardrail(
        { guardrail: 'readDedup', enabled: false, scope: 'global' },
        tmpDir
      )
      expect(offDedup.ok).toBe(true)
      const globalSnap = await readLocalContextDiagnostics({ scope: 'global' }, Date.now(), tmpDir)
      expect(globalSnap.storage?.readDedupEnabled).toBe(false)
      expect(globalSnap.storage?.cliFilterEnabled).toBe(true)

      // 3. Config hard-disable must be reported and refuse toggle (Fail Fast)
      fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify({ cliFilter: false }))
      const lockedSnap = await readLocalContextDiagnostics({ scope: 'global' }, Date.now(), tmpDir)
      expect(lockedSnap.storage?.cliFilterEnabled).toBe(false)
      expect(lockedSnap.storage?.cliFilterLockedByConfig).toBe(true)
      expect(lockedSnap.storage?.readDedupLockedByConfig).toBe(false)

      const blockedToggle = await toggleLocalContextGuardrail(
        { guardrail: 'cliFilter', enabled: true, scope: 'global' },
        tmpDir
      )
      expect(blockedToggle.ok).toBe(false)
      expect(blockedToggle.error).toContain('config.json')

      // 4. Dirty input rejection
      const invalidInput = await toggleLocalContextGuardrail(
        {
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: deliberately passing invalid runtime string to test input validation.
          guardrail: 'unknown' as 'cliFilter',
          enabled: true,
          scope: 'global'
        },
        tmpDir
      )
      expect(invalidInput.ok).toBe(false)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('fails explicitly when context.db does not exist instead of faking success', async () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-ctx-missing-'))
    try {
      const res = await toggleLocalContextGuardrail(
        { guardrail: 'cliFilter', enabled: false, scope: 'global' },
        emptyDir
      )
      expect(res.ok).toBe(false)
      expect(res.error).toBeTruthy()
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true })
    }
  })

  it('aligns with agy-dart v1.21.25 stats: prevents double counting, excludes dedup_bypass, computes breakdown & unrecordedSources', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-ctx-v12125-'))
    try {
      const dbPath = path.join(tmpDir, 'context.db')
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: node:sqlite is a built-in Node runtime module exposing DatabaseSync.
      const { DatabaseSync } = (await import('node:sqlite')) as {
        DatabaseSync: new (location: string) => {
          exec: (sql: string) => void
          close: () => void
        }
      }
      const db = new DatabaseSync(dbPath)
      db.exec(`
        CREATE TABLE events (
          session_id TEXT,
          kind TEXT,
          key TEXT,
          tool TEXT,
          source_id INTEGER,
          sandbox_bytes INTEGER,
          bytes INTEGER,
          returned_bytes INTEGER
        );
        CREATE TABLE ghost_interceptions (
          session_id TEXT,
          file_size INTEGER,
          recall_bytes INTEGER
        );
        CREATE TABLE sources (
          id INTEGER PRIMARY KEY,
          session_id TEXT,
          kind TEXT,
          bytes_total INTEGER,
          chunk_count INTEGER
        );
        CREATE TABLE chunks (session_id TEXT);

        -- cli_filter: max(20000, 0, 2000) = 20000, ret = 2000, kept = 18000
        INSERT INTO events VALUES ('conv-1', 'cli_filter', '', 'run_cmd', NULL, 20000, 0, 2000);
        -- dedup normal: max(0, 12000, 500) = 12000, ret = 500, kept = 11500
        INSERT INTO events VALUES ('conv-1', 'dedup', 'file:/a.ts', 'read', NULL, 0, 12000, 500);
        -- dedup modified_diff: max(0, 8000, 1000) = 8000, ret = 1000, kept = 7000
        INSERT INTO events VALUES ('conv-1', 'dedup', 'modified_diff', 'read', NULL, 0, 8000, 1000);
        -- dedup_bypass: MUST be excluded from totals and readDedups
        INSERT INTO events VALUES ('conv-1', 'dedup', 'dedup_bypass', 'read', NULL, 0, 50000, 50000);
        -- fast_slice: max(0, 10000, 1000) = 10000, ret = 1000, kept = 9000
        INSERT INTO events VALUES ('conv-1', 'fast_slice', '', 'slice', NULL, 0, 10000, 1000);
        -- interception in events: max(0, 60000, 4000) = 60000, ret = 4000, kept = 56000
        INSERT INTO events VALUES ('conv-1', 'interception', '', 'ghost', NULL, 0, 60000, 4000);
        -- ctx_index recording source id=1 so source id=1 is NOT double-counted in unrecordedSources
        INSERT INTO events VALUES ('conv-1', 'index', '', 'ctx_index', 1, 0, 0, 0);

        -- Matching ghost_interceptions row MUST NOT be added again because events already has kind='interception'
        INSERT INTO ghost_interceptions VALUES ('conv-1', 60000, 4000);

        -- sources: id=1 recorded by ctx_index (ignored for unrecorded); id=2 unrecorded file (5000 bytes added); id=3 exec (excluded kind)
        INSERT INTO sources VALUES (1, 'conv-1', 'file', 30000, 10);
        INSERT INTO sources VALUES (2, 'conv-1', 'file', 5000, 4);
        INSERT INTO sources VALUES (3, 'conv-1', 'exec', 9000, 2);
      `)
      db.close()

      const snap = await readLocalContextDiagnostics(
        { scope: 'current', sessionIds: ['conv-1'] },
        Date.now(),
        tmpDir
      )
      expect(snap.agyDartInstalled).toBe(true)
      // rawBytes = 20000 + 12000 + 8000 + 10000 + 60000 + 5000 (unrecorded source id=2) = 115000
      expect(snap.savings?.rawBytes).toBe(115_000)
      // returnedBytes = 2000 + 500 + 1000 + 1000 + 4000 = 8500
      expect(snap.savings?.returnedBytes).toBe(8_500)
      expect(snap.savings?.savedBytes).toBe(106_500)
      expect(snap.savings?.indexedSources).toBe(3)
      expect(snap.savings?.indexedChunks).toBe(16)
      expect(snap.savings?.interceptionsCount).toBe(1)
      expect(snap.savings?.breakdown).toEqual({
        cliFilters: 1,
        readDedups: 1,
        diffReads: 1,
        fastTools: 1,
        interceptions: 1
      })
      expect(snap.storage?.cutoffKb).toBe(45)
      expect(snap.storage?.watchdogEnabled).toBe(true)
      expect(snap.storage?.watchdogLockedByConfig).toBe(false)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('toggles watchdog in meta, reads cutoffKb, and enforces AGY_DART_STALL_WATCHDOG env lock', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-ctx-watchdog-'))
    const prevWatchdogEnv = process.env.AGY_DART_STALL_WATCHDOG
    delete process.env.AGY_DART_STALL_WATCHDOG
    try {
      const dbPath = path.join(tmpDir, 'context.db')
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: node:sqlite is a built-in Node runtime module exposing DatabaseSync.
      const { DatabaseSync } = (await import('node:sqlite')) as {
        DatabaseSync: new (location: string) => {
          exec: (sql: string) => void
          prepare: (sql: string) => { get: (...args: string[]) => { value?: string } | undefined }
          close: () => void
        }
      }
      const db = new DatabaseSync(dbPath)
      db.exec(`
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE events (session_id TEXT, sandbox_bytes INTEGER, returned_bytes INTEGER);
        CREATE TABLE ghost_interceptions (session_id TEXT, file_size INTEGER, recall_bytes INTEGER);
        CREATE TABLE chunks (session_id TEXT);
        CREATE TABLE sources (session_id TEXT);
        INSERT INTO meta VALUES ('cutoff:global', '61440');
      `)
      db.close()

      const offRes = await toggleLocalContextGuardrail(
        { guardrail: 'watchdog', enabled: false, scope: 'current', sessionId: 'conv-1' },
        tmpDir
      )
      expect(offRes.ok).toBe(true)
      expect(offRes.scope).toBe('global')
      expect(offRes.enabled).toBe(false)

      const snapOff = await readLocalContextDiagnostics(
        { scope: 'current', sessionIds: ['conv-1'] },
        Date.now(),
        tmpDir
      )
      expect(snapOff.storage?.watchdogEnabled).toBe(false)
      expect(snapOff.storage?.watchdogLockedByConfig).toBe(false)
      expect(snapOff.storage?.cutoffKb).toBe(60)

      // Env lock overrides meta and rejects toggle
      process.env.AGY_DART_STALL_WATCHDOG = '1'
      const lockedSnap = await readLocalContextDiagnostics(
        { scope: 'current', sessionIds: ['conv-1'] },
        Date.now(),
        tmpDir
      )
      expect(lockedSnap.storage?.watchdogEnabled).toBe(true)
      expect(lockedSnap.storage?.watchdogLockedByConfig).toBe(true)

      const blocked = await toggleLocalContextGuardrail(
        { guardrail: 'watchdog', enabled: false, scope: 'global' },
        tmpDir
      )
      expect(blocked.ok).toBe(false)
      expect(blocked.error).toContain('AGY_DART_STALL_WATCHDOG')
    } finally {
      if (prevWatchdogEnv === undefined) {
        delete process.env.AGY_DART_STALL_WATCHDOG
      } else {
        process.env.AGY_DART_STALL_WATCHDOG = prevWatchdogEnv
      }
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
