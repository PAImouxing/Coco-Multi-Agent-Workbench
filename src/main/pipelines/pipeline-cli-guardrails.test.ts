import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  captureWorkspaceFingerprint,
  COCO_PIPELINE_ACTIVE_ENV,
  detectReadOnlyWorkspaceMutations,
  formatCliAuthBlockedMessage,
  isAuthBlockedErrorText,
  sanitizePipelineChildEnv
} from './pipeline-cli-guardrails'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('pipeline-cli-guardrails', () => {
  it('strips host agent session env vars and injects recursion sentinel', () => {
    const cleaned = sanitizePipelineChildEnv({
      PATH: 'C:\\Windows\\System32',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      CODEX_THREAD_ID: 'thr-123',
      CODEX_SANDBOX: 'workspace-write',
      ANTIGRAVITY_AGENT: '1',
      ANTIGRAVITY_CONVERSATION_ID: 'conv-1',
      CUSTOM_KEEP: 'ok'
    })
    expect(cleaned.CLAUDECODE).toBeUndefined()
    expect(cleaned.CLAUDE_CODE_ENTRYPOINT).toBeUndefined()
    expect(cleaned.CODEX_THREAD_ID).toBeUndefined()
    expect(cleaned.CODEX_SANDBOX).toBeUndefined()
    expect(cleaned.ANTIGRAVITY_AGENT).toBeUndefined()
    expect(cleaned.ANTIGRAVITY_CONVERSATION_ID).toBeUndefined()
    expect(cleaned.CUSTOM_KEEP).toBe('ok')
    expect(cleaned[COCO_PIPELINE_ACTIVE_ENV]).toBe('1')
  })

  it('detects added, modified, and deleted files after a read-only step', async () => {
    const dir = makeTempDir('coco-ro-guard-')
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'keep.ts'), 'export const a = 1\n', 'utf8')
    writeFileSync(join(dir, 'src', 'drop.ts'), 'export const b = 2\n', 'utf8')

    const before = await captureWorkspaceFingerprint(dir)
    expect(await detectReadOnlyWorkspaceMutations(dir, before)).toEqual([])

    writeFileSync(join(dir, 'src', 'keep.ts'), 'export const a = 999999\n', 'utf8')
    writeFileSync(join(dir, 'src', 'sneaky.ts'), 'added\n', 'utf8')
    unlinkSync(join(dir, 'src', 'drop.ts'))

    expect(await detectReadOnlyWorkspaceMutations(dir, before)).toEqual([
      'src/drop.ts',
      'src/keep.ts',
      'src/sneaky.ts'
    ])
  })

  it('classifies auth errors and attaches targeted CLI login guidance', () => {
    expect(isAuthBlockedErrorText('HTTP 401 Unauthorized: not logged in')).toBe(true)
    expect(isAuthBlockedErrorText('syntax error at line 10')).toBe(false)
    expect(formatCliAuthBlockedMessage('codex', 'not logged in')).toContain('codex login')
    expect(formatCliAuthBlockedMessage('kimi')).toContain('kimi login')
  })
})
