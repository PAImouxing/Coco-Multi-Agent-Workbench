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
    expect(await listInstalledMarketplaceSkillIds(root)).toEqual(['systematic-debugging'])

    const removed = await uninstallMarketplaceSkill('systematic-debugging', root)
    expect(removed.ok).toBe(true)
    expect(existsSync(join(root, 'systematic-debugging'))).toBe(false)
    expect(await listInstalledMarketplaceSkillIds(root)).toEqual([])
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
    expect((await uninstallMarketplaceSkill('../evil', root)).ok).toBe(false)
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
      fetchText: async () => ({
        ok: true,
        status: 200,
        text: '---\nname: docx\ndescription: Word document skill\n---\n# docx skill\n'
      })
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

    const removed = await uninstallMarketplaceSkill('docx', undefined, {
      homeDir: fakeHome,
      allKnownProviders: true
    })
    expect(removed.ok).toBe(true)
    expect(existsSync(join(fakeHome, '.agents', 'skills', 'docx'))).toBe(false)
    expect(existsSync(join(fakeHome, '.claude', 'skills', 'docx'))).toBe(false)
    expect(existsSync(join(fakeHome, '.gemini', 'config', 'skills', 'docx'))).toBe(false)
    expect(existsSync(join(fakeHome, '.cursor', 'skills', 'docx'))).toBe(false)
  })

  it('writes project-bound skills strictly to project-local roots, purges stale global/provider copies, and cleans on uninstall', async () => {
    const fakeHome = makeSkillsRoot()
    const projectDir = makeSkillsRoot()
    const content = '---\nname: coco-team-shop\ndescription: scoped\n---\n# Team\n'

    // 1) First sync globally with claude
    const globalWrite = await writeLocalMarketplaceSkill({
      skillId: 'coco-team-shop',
      content,
      targetAgentIds: ['claude'],
      homeDir: fakeHome,
      cleanOtherRoots: true
    })
    expect(globalWrite.ok).toBe(true)
    expect(existsSync(join(fakeHome, '.claude', 'skills', 'coco-team-shop', 'SKILL.md'))).toBe(true)

    // 2) Switch model to codex globally -> stale claude copy must be purged
    const switchedGlobal = await writeLocalMarketplaceSkill({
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
    const projectWrite = await writeLocalMarketplaceSkill({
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
    await writeLocalMarketplaceSkill({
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
    const removed = await uninstallMarketplaceSkill('coco-team-shop', undefined, {
      homeDir: fakeHome,
      allKnownProviders: true,
      projectDir
    })
    expect(removed.ok).toBe(true)
    expect(existsSync(join(projectDir, '.agents', 'skills', 'coco-team-shop'))).toBe(false)
    expect(existsSync(join(projectDir, '.claude', 'skills', 'coco-team-shop'))).toBe(false)
  })

  it('accepts valid frontmatter with BOM, CRLF, and multiline YAML description verbatim', async () => {
    const root = makeSkillsRoot()
    const content =
      '\uFEFF---\r\nname: docx-helper\r\ndescription: >-\r\n  Create and edit Word documents\r\n  with tracked changes.\r\n---\r\n# Docx\r\n'

    const installed = await installMarketplaceSkill({
      skillId: 'docx-helper',
      rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/docx/SKILL.md',
      skillsRoot: root,
      fetchText: async () => ({ ok: true, status: 200, text: content })
    })

    expect(installed.ok).toBe(true)
    const targetFile = join(root, 'docx-helper', 'SKILL.md')
    expect(existsSync(targetFile)).toBe(true)
    expect(readFileSync(targetFile, 'utf-8')).toBe(content)
  })

  it('rejects malformed or incomplete frontmatter without creating residual directories and recovers on retry', async () => {
    const root = makeSkillsRoot()
    const invalidPayloads = [
      '# docx skill\n',
      '---\nname: unclosed\ndescription: missing closing fence\n# body\n',
      '---\nname: missing-description\n---\n# body\n',
      '---\ndescription: missing name\n---\n# body\n',
      '---\nname:   \ndescription: ""\n---\n# body\n'
    ]

    for (const [index, text] of invalidPayloads.entries()) {
      const skillId = `bad-frontmatter-${index}`
      const res = await installMarketplaceSkill({
        skillId,
        rawSkillUrl: `https://raw.githubusercontent.com/anthropics/skills/main/skills/${skillId}/SKILL.md`,
        skillsRoot: root,
        fetchText: async () => ({ ok: true, status: 200, text })
      })
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.error).toContain('frontmatter')
      }
      expect(existsSync(join(root, skillId))).toBe(false)
    }

    // Retrying same skillId with valid frontmatter succeeds and uninstalls cleanly
    const retrySkillId = 'bad-frontmatter-0'
    const validContent = '---\nname: recovered-skill\ndescription: Valid after retry\n---\n# OK\n'
    const retried = await installMarketplaceSkill({
      skillId: retrySkillId,
      rawSkillUrl: `https://raw.githubusercontent.com/anthropics/skills/main/skills/${retrySkillId}/SKILL.md`,
      skillsRoot: root,
      fetchText: async () => ({ ok: true, status: 200, text: validContent })
    })
    expect(retried.ok).toBe(true)
    expect(readFileSync(join(root, retrySkillId, 'SKILL.md'), 'utf-8')).toBe(validContent)
    expect((await uninstallMarketplaceSkill(retrySkillId, root)).ok).toBe(true)
    expect(existsSync(join(root, retrySkillId))).toBe(false)
  })

  it('rejects invalid frontmatter in writeLocalMarketplaceSkill before purging existing copies', async () => {
    const fakeHome = makeSkillsRoot()
    const validContent = '---\nname: coco-team-safe\ndescription: Existing valid skill\n---\n# OK\n'

    const initial = await writeLocalMarketplaceSkill({
      skillId: 'coco-team-safe',
      content: validContent,
      targetAgentIds: ['claude'],
      homeDir: fakeHome,
      cleanOtherRoots: true
    })
    expect(initial.ok).toBe(true)
    const existingClaudeFile = join(fakeHome, '.claude', 'skills', 'coco-team-safe', 'SKILL.md')
    expect(existsSync(existingClaudeFile)).toBe(true)

    const badOverwrite = await writeLocalMarketplaceSkill({
      skillId: 'coco-team-safe',
      content: '# missing frontmatter\n',
      targetAgentIds: ['codex'],
      homeDir: fakeHome,
      cleanOtherRoots: true
    })
    expect(badOverwrite.ok).toBe(false)
    if (!badOverwrite.ok) {
      expect(badOverwrite.error).toContain('frontmatter')
    }
    // Must not purge existing valid copy or create new partial copy
    expect(existsSync(existingClaudeFile)).toBe(true)
    expect(readFileSync(existingClaudeFile, 'utf-8')).toBe(validContent)
    expect(existsSync(join(fakeHome, '.agents', 'skills', 'coco-team-safe', 'SKILL.md'))).toBe(true)
  })
})
