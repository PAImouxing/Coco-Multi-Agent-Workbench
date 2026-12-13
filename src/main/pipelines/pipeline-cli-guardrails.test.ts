import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  captureWorkspaceFingerprint,
  COCO_PIPELINE_ACTIVE_ENV,
  decodeBoundedWindowsOutput,
  detectReadOnlyWorkspaceMutations,
  formatCliAuthBlockedMessage,
  isAuthBlockedErrorText,
  PIPELINE_HOST_SESSION_VARS,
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

  it('strips all upstream Claude/Codex parent session keys including previously missed ones', () => {
    expect(PIPELINE_HOST_SESSION_VARS).toHaveLength(26)
    const cleaned = sanitizePipelineChildEnv({
      CLAUDE_CODE_MESSAGING_TOKEN: 'tok-secret',
      CLAUDE_CODE_MESSAGING_SOCKET: '/tmp/msg.sock',
      CLAUDE_CODE_SESSION_ID: 'claude-sess-1',
      CODEX_SESSION_ID: 'codex-sess-1',
      CODEX_WINDOWS_REGISTERED_CORE: '1',
      SAFE_VAR: 'keep-me'
    })
    expect(cleaned.CLAUDE_CODE_MESSAGING_TOKEN).toBeUndefined()
    expect(cleaned.CLAUDE_CODE_MESSAGING_SOCKET).toBeUndefined()
    expect(cleaned.CLAUDE_CODE_SESSION_ID).toBeUndefined()
    expect(cleaned.CODEX_SESSION_ID).toBeUndefined()
    expect(cleaned.CODEX_WINDOWS_REGISTERED_CORE).toBeUndefined()
    expect(cleaned.SAFE_VAR).toBe('keep-me')
    expect(cleaned[COCO_PIPELINE_ACTIVE_ENV]).toBe('1')
  })

  it('strips mixed-case host session keys case-insensitively on win32', () => {
    const cleaned = sanitizePipelineChildEnv(
      {
        claudecode: '1',
        Codex_Sandbox: 'workspace-write',
        antigravity_agent: '1',
        KEEP_CASE: 'yes'
      },
      undefined,
      'win32'
    )
    expect(cleaned.claudecode).toBeUndefined()
    expect(cleaned.Codex_Sandbox).toBeUndefined()
    expect(cleaned.antigravity_agent).toBeUndefined()
    expect(cleaned.KEEP_CASE).toBe('yes')
    expect(cleaned[COCO_PIPELINE_ACTIVE_ENV]).toBe('1')
  })

  it('decodes bounded Windows output by skipping truncated UTF-8 continuation bytes and slicing tail', () => {
    expect(decodeBoundedWindowsOutput(undefined, false)).toBe('')
    expect(decodeBoundedWindowsOutput(Buffer.alloc(0), true)).toBe('')

    const withOrphanContinuation = Buffer.concat([
      Buffer.from([0x80, 0xbf]),
      Buffer.from('你好世界', 'utf8')
    ])
    expect(decodeBoundedWindowsOutput(withOrphanContinuation, true)).toBe('你好世界')
    expect(decodeBoundedWindowsOutput(withOrphanContinuation, true, 2)).toBe('世界')
  })
})
