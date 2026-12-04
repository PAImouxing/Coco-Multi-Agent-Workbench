import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  installMarketplaceSkill,
  listInstalledMarketplaceSkillIds,
  uninstallMarketplaceSkill,
  writeLocalMarketplaceSkill
} from './skill-marketplace-installer'

const tempDirs: string[] = []

function makeSkillsRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'coco-skill-market-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('skill-marketplace-installer', () => {
  it('installs SKILL.md into <skillsRoot>/<skillId>/SKILL.md, lists it, and uninstalls cleanly', async () => {
    const root = makeSkillsRoot()
    const content =
      '---\nname: systematic-debugging\ndescription: Debug systematically\n---\n# Steps\n1. Repro\n'

    const installed = await installMarketplaceSkill({
      skillId: 'systematic-debugging',
      rawSkillUrl:
        'https://raw.githubusercontent.com/obra/superpowers/main/skills/systematic-debugging/SKILL.md',
      skillsRoot: root,
      fetchText: async () => ({ ok: true, status: 200, text: content })
    })

    expect(installed.ok).toBe(true)
    const targetFile = join(root, 'systematic-debugging', 'SKILL.md')
    expect(existsSync(targetFile)).toBe(true)
    expect(readFileSync(targetFile, 'utf-8')).toBe(content)
    expect(listInstalledMarketplaceSkillIds(root)).toEqual(['systematic-debugging'])

    const removed = uninstallMarketplaceSkill('systematic-debugging', root)
    expect(removed.ok).toBe(true)
    expect(existsSync(join(root, 'systematic-debugging'))).toBe(false)
    expect(listInstalledMarketplaceSkillIds(root)).toEqual([])
  })

  it('rejects path-traversal or malformed skill IDs and non-GitHub raw URLs', async () => {
    const root = makeSkillsRoot()

    const badId = await installMarketplaceSkill({
      skillId: '../evil',
      rawSkillUrl: 'https://raw.githubusercontent.com/obra/superpowers/main/skills/a/SKILL.md',
      skillsRoot: root,
      fetchText: async () => ({ ok: true, status: 200, text: '# ok' })
    })
    expect(badId.ok).toBe(false)

    const badUrl = await installMarketplaceSkill({
      skillId: 'good-id',
      rawSkillUrl: 'https://example.com/SKILL.md',
      skillsRoot: root,
      fetchText: async () => ({ ok: true, status: 200, text: '# ok' })
    })
    expect(badUrl.ok).toBe(false)
    expect(uninstallMarketplaceSkill('../evil', root).ok).toBe(false)
  })

  it('returns clear error and leaves no partial directory when remote fetch fails or returns empty content', async () => {
    const root = makeSkillsRoot()

    const failed = await installMarketplaceSkill({
      skillId: 'broken-skill',
      rawSkillUrl:
        'https://raw.githubusercontent.com/anthropics/skills/main/skills/broken/SKILL.md',
      skillsRoot: root,
      fetchText: async () => ({ ok: false, status: 404, text: '' })
    })
    expect(failed.ok).toBe(false)
    expect(existsSync(join(root, 'broken-skill'))).toBe(false)

    const empty = await installMarketplaceSkill({
      skillId: 'empty-skill',
      rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/empty/SKILL.md',
      skillsRoot: root,
      fetchText: async () => ({ ok: true, status: 200, text: '   ' })
    })
    expect(empty.ok).toBe(false)
    expect(existsSync(join(root, 'empty-skill'))).toBe(false)
  })

  it('syncs marketplace skill to installed provider skill roots without creating folders for absent providers', async () => {
    const fakeHome = makeSkillsRoot()
    mkdirSync(join(fakeHome, '.claude'), { recursive: true })
    mkdirSync(join(fakeHome, '.gemini', 'config'), { recursive: true })
    mkdirSync(join(fakeHome, '.cursor'), { recursive: true })

    const installParams = {
      skillId: 'docx',
      rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/docx/SKILL.md',
      homeDir: fakeHome,
      fetchText: async () => ({ ok: true, status: 200, text: '# docx skill\n' })
    }

    const first = await installMarketplaceSkill(installParams)
    expect(first.ok).toBe(true)
    if (first.ok) {
      expect(first.installedPaths?.length).toBeGreaterThanOrEqual(4)
    }

    // Idempotent second install succeeds cleanly
    const second = await installMarketplaceSkill(installParams)
    expect(second.ok).toBe(true)

    expect(existsSync(join(fakeHome, '.agents', 'skills', 'docx', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(fakeHome, '.claude', 'skills', 'docx', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(fakeHome, '.gemini', 'config', 'skills', 'docx', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(fakeHome, '.cursor', 'skills', 'docx', 'SKILL.md'))).toBe(true)
    expect(existsSync(join(fakeHome, '.windsurf', 'skills', 'docx', 'SKILL.md'))).toBe(false)

    const removed = uninstallMarketplaceSkill('docx', undefined, {
      homeDir: fakeHome,
      allKnownProviders: true
    })
    expect(removed.ok).toBe(true)
    expect(existsSync(join(fakeHome, '.agents', 'skills', 'docx'))).toBe(false)
    expect(existsSync(join(fakeHome, '.claude', 'skills', 'docx'))).toBe(false)
    expect(existsSync(join(fakeHome, '.gemini', 'config', 'skills', 'docx'))).toBe(false)
    expect(existsSync(join(fakeHome, '.cursor', 'skills', 'docx'))).toBe(false)
  })

  it('writes project-bound skills strictly to project-local roots, purges stale global/provider copies, and cleans on uninstall', () => {
    const fakeHome = makeSkillsRoot()
    const projectDir = makeSkillsRoot()
    const content = '---\nname: coco-team-shop\ndescription: scoped\n---\n# Team\n'

    // 1) First sync globally with claude
    const globalWrite = writeLocalMarketplaceSkill({
      skillId: 'coco-team-shop',
      content,
      targetAgentIds: ['claude'],
      homeDir: fakeHome,
      cleanOtherRoots: true
    })
    expect(globalWrite.ok).toBe(true)
    expect(existsSync(join(fakeHome, '.claude', 'skills', 'coco-team-shop', 'SKILL.md'))).toBe(true)

    // 2) Switch model to codex globally -> stale claude copy must be purged
    const switchedGlobal = writeLocalMarketplaceSkill({
      skillId: 'coco-team-shop',
      content,
      targetAgentIds: ['codex'],
      homeDir: fakeHome,
      cleanOtherRoots: true
    })
    expect(switchedGlobal.ok).toBe(true)
    expect(existsSync(join(fakeHome, '.claude', 'skills', 'coco-team-shop'))).toBe(false)
    expect(existsSync(join(fakeHome, '.agents', 'skills', 'coco-team-shop', 'SKILL.md'))).toBe(true)

    // 3) Bind to projectDir -> writes ONLY inside projectDir, appends .git/info/exclude idempotently, and removes global copy
    mkdirSync(join(projectDir, '.git', 'info'), { recursive: true })
    const projectWrite = writeLocalMarketplaceSkill({
      skillId: 'coco-team-shop',
      content,
      targetAgentIds: ['claude', 'codex'],
      homeDir: fakeHome,
      projectDir,
      cleanOtherRoots: true
    })
    expect(projectWrite.ok).toBe(true)
    expect(existsSync(join(fakeHome, '.agents', 'skills', 'coco-team-shop'))).toBe(false)
    expect(existsSync(join(projectDir, '.agents', 'skills', 'coco-team-shop', 'SKILL.md'))).toBe(
      true
    )
    expect(existsSync(join(projectDir, '.claude', 'skills', 'coco-team-shop', 'SKILL.md'))).toBe(
      true
    )
    const excludeFirst = readFileSync(join(projectDir, '.git', 'info', 'exclude'), 'utf-8')
    expect(excludeFirst).toContain('.agents/skills/coco-team-shop/')
    expect(excludeFirst).toContain('.claude/skills/coco-team-shop/')

    // Re-writing must not duplicate exclude entries
    writeLocalMarketplaceSkill({
      skillId: 'coco-team-shop',
      content,
      targetAgentIds: ['claude', 'codex'],
      homeDir: fakeHome,
      projectDir,
      cleanOtherRoots: true
    })
    const excludeSecond = readFileSync(join(projectDir, '.git', 'info', 'exclude'), 'utf-8')
    expect(excludeSecond.match(/\.agents\/skills\/coco-team-shop\//g)?.length).toBe(1)

    // 4) Uninstall with projectDir removes project-local copies cleanly
    const removed = uninstallMarketplaceSkill('coco-team-shop', undefined, {
      homeDir: fakeHome,
      allKnownProviders: true,
      projectDir
    })
    expect(removed.ok).toBe(true)
    expect(existsSync(join(projectDir, '.agents', 'skills', 'coco-team-shop'))).toBe(false)
    expect(existsSync(join(projectDir, '.claude', 'skills', 'coco-team-shop'))).toBe(false)
  })
})
