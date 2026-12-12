import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  listInstalledMarketplaceSkillIds,
  resolveAgentSkillRoots,
  uninstallMarketplaceSkill,
  writeLocalMarketplaceSkill
} from './skill-marketplace-installer'

const tempDirs: string[] = []

function makeTempHome(): string {
  const dir = mkdtempSync(join(tmpdir(), 'coco-team-skill-'))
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

describe('writeLocalMarketplaceSkill (multi-agent roots)', () => {
  it('resolves canonical .agents/skills plus agent-specific roots for claude and antigravity', () => {
    const home = makeTempHome()
    const roots = resolveAgentSkillRoots(['claude', 'antigravity', 'codex'], home)

    expect(roots).toContain(join(home, '.agents', 'skills'))
    expect(roots).toContain(join(home, '.claude', 'skills'))
    expect(roots).toContain(join(home, '.gemini', 'config', 'skills'))
  })

  it('writes generated SKILL.md to all target agent roots and uninstalls cleanly from all of them', async () => {
    const home = makeTempHome()
    const markdown = '---\nname: coco-multi-model-team\ndescription: Team\n---\n# Team\n'

    const written = await writeLocalMarketplaceSkill({
      skillId: 'coco-multi-model-team',
      content: markdown,
      targetAgentIds: ['claude', 'antigravity', 'codex'],
      homeDir: home
    })

    expect(written.ok).toBe(true)
    const canonicalFile = join(home, '.agents', 'skills', 'coco-multi-model-team', 'SKILL.md')
    const claudeFile = join(home, '.claude', 'skills', 'coco-multi-model-team', 'SKILL.md')
    const agyFile = join(home, '.gemini', 'config', 'skills', 'coco-multi-model-team', 'SKILL.md')

    expect(existsSync(canonicalFile)).toBe(true)
    expect(existsSync(claudeFile)).toBe(true)
    expect(existsSync(agyFile)).toBe(true)
    expect(readFileSync(claudeFile, 'utf-8')).toBe(markdown)
    expect(readFileSync(agyFile, 'utf-8')).toBe(markdown)
    expect(await listInstalledMarketplaceSkillIds(join(home, '.agents', 'skills'))).toEqual([
      'coco-multi-model-team'
    ])

    expect(
      (
        await uninstallMarketplaceSkill('coco-multi-model-team', undefined, {
          homeDir: home,
          allKnownProviders: true
        })
      ).ok
    ).toBe(true)
    expect(existsSync(canonicalFile)).toBe(false)
    expect(existsSync(claudeFile)).toBe(false)
    expect(existsSync(agyFile)).toBe(false)
  })

  it('rejects invalid skillId or empty content without creating partial folders', async () => {
    const home = makeTempHome()
    const root = join(home, '.agents', 'skills')

    expect(
      (await writeLocalMarketplaceSkill({ skillId: '../bad', content: '# x', skillsRoot: root })).ok
    ).toBe(false)
    expect(
      (
        await writeLocalMarketplaceSkill({
          skillId: 'empty-team',
          content: '   ',
          skillsRoot: root
        })
      ).ok
    ).toBe(false)
    expect(existsSync(join(root, 'empty-team'))).toBe(false)
  })
})
