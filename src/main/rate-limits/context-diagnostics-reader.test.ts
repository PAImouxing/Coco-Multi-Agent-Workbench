import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { readLocalContextDiagnostics } from './context-diagnostics-reader'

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
})
