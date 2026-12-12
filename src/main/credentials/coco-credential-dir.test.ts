import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ensureCocoCredentialDirMigrated,
  getCocoCredentialDir,
  resetCocoCredentialMigrationCacheForTests
} from './coco-credential-dir'

describe('getCocoCredentialDir (P0-2 isolated credentials + read-only migration)', () => {
  let fakeHome: string

  beforeEach(() => {
    fakeHome = mkdtempSync(join(tmpdir(), 'coco-cred-migration-'))
    resetCocoCredentialMigrationCacheForTests()
  })

  afterEach(() => {
    resetCocoCredentialMigrationCacheForTests()
    rmSync(fakeHome, { recursive: true, force: true })
  })

  it('returns ~/.coco without creating it when ~/.orca does not exist', async () => {
    const dir = getCocoCredentialDir(fakeHome)
    expect(dir).toBe(join(fakeHome, '.coco'))
    expect(await ensureCocoCredentialDirMigrated(fakeHome)).toBe(dir)
    expect(existsSync(dir)).toBe(false)
  })

  it('copies only allowlisted credential files/dirs read-only from ~/.orca and keeps ~/.orca intact', async () => {
    const orcaDir = join(fakeHome, '.orca')
    mkdirSync(join(orcaDir, 'google', 'accounts'), { recursive: true })
    mkdirSync(join(orcaDir, 'jira-tokens'), { recursive: true })
    mkdirSync(join(orcaDir, 'bot-tool-credentials'), { recursive: true })
    mkdirSync(join(orcaDir, 'agent-hooks'), { recursive: true })

    writeFileSync(join(orcaDir, 'bitbucket-credential.json'), '{"account":"dev"}', 'utf8')
    writeFileSync(join(orcaDir, 'minimax-api-key.enc'), 'sealed-minimax', 'utf8')
    writeFileSync(join(orcaDir, 'google', 'accounts', 'a.enc'), 'sealed-google', 'utf8')
    writeFileSync(join(orcaDir, 'jira-tokens', 'site.enc'), 'sealed-jira', 'utf8')
    writeFileSync(join(orcaDir, 'bot-tool-credentials', 'bot.json'), '{"v":1}', 'utf8')
    // Non-credential shared folder must NEVER be copied.
    writeFileSync(join(orcaDir, 'agent-hooks', 'hook.cmd'), 'echo hi', 'utf8')
    writeFileSync(join(orcaDir, 'keybindings.json'), '[]', 'utf8')

    const [cocoDir, concurrentDir] = await Promise.all([
      ensureCocoCredentialDirMigrated(fakeHome),
      ensureCocoCredentialDirMigrated(fakeHome)
    ])
    expect(cocoDir).toBe(join(fakeHome, '.coco'))
    expect(concurrentDir).toBe(cocoDir)

    // Allowlisted credentials copied
    expect(readFileSync(join(cocoDir, 'bitbucket-credential.json'), 'utf8')).toBe(
      '{"account":"dev"}'
    )
    expect(readFileSync(join(cocoDir, 'minimax-api-key.enc'), 'utf8')).toBe('sealed-minimax')
    expect(readFileSync(join(cocoDir, 'google', 'accounts', 'a.enc'), 'utf8')).toBe('sealed-google')
    expect(readFileSync(join(cocoDir, 'jira-tokens', 'site.enc'), 'utf8')).toBe('sealed-jira')
    expect(readFileSync(join(cocoDir, 'bot-tool-credentials', 'bot.json'), 'utf8')).toBe('{"v":1}')
    expect(existsSync(join(cocoDir, '.migrated-from-orca-v1'))).toBe(true)

    // Non-credential files/dirs excluded
    expect(existsSync(join(cocoDir, 'agent-hooks'))).toBe(false)
    expect(existsSync(join(cocoDir, 'keybindings.json'))).toBe(false)

    // Original ~/.orca untouched
    expect(readFileSync(join(orcaDir, 'bitbucket-credential.json'), 'utf8')).toBe(
      '{"account":"dev"}'
    )
    expect(readFileSync(join(orcaDir, 'agent-hooks', 'hook.cmd'), 'utf8')).toBe('echo hi')
  })

  it('never overwrites existing credentials in ~/.coco and remains idempotent across restarts', async () => {
    const orcaDir = join(fakeHome, '.orca')
    const cocoDir = join(fakeHome, '.coco')
    mkdirSync(orcaDir, { recursive: true })
    mkdirSync(cocoDir, { recursive: true })

    writeFileSync(join(orcaDir, 'linear-token.enc'), 'old-orca-token', 'utf8')
    writeFileSync(join(orcaDir, 'openai-speech-token.enc'), 'old-openai-token', 'utf8')
    writeFileSync(join(cocoDir, 'linear-token.enc'), 'new-coco-token', 'utf8')

    await ensureCocoCredentialDirMigrated(fakeHome)

    // Existing Coco credential preserved, missing one migrated
    expect(readFileSync(join(cocoDir, 'linear-token.enc'), 'utf8')).toBe('new-coco-token')
    expect(readFileSync(join(cocoDir, 'openai-speech-token.enc'), 'utf8')).toBe('old-openai-token')

    // User clears a credential in Coco; restarting must NOT re-copy from ~/.orca and ~/.orca stays intact
    rmSync(join(cocoDir, 'openai-speech-token.enc'))
    resetCocoCredentialMigrationCacheForTests()
    await ensureCocoCredentialDirMigrated(fakeHome)

    expect(existsSync(join(cocoDir, 'openai-speech-token.enc'))).toBe(false)
    expect(readFileSync(join(orcaDir, 'openai-speech-token.enc'), 'utf8')).toBe('old-openai-token')
  })
})
