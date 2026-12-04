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
})
