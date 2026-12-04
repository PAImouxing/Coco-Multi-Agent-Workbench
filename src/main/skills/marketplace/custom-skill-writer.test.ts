import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  listInstalledMarketplaceSkillIds,
  uninstallMarketplaceSkill,
  writeLocalMarketplaceSkill
} from './skill-marketplace-installer'

const tempDirs: string[] = []

function makeSkillsRoot(): string {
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

describe('writeLocalMarketplaceSkill', () => {
  it('writes generated SKILL.md locally, lists it as installed, and removes it cleanly', () => {
    const root = makeSkillsRoot()
    const markdown = '---\nname: coco-multi-model-team\ndescription: Team\n---\n# Team\n'

    const written = writeLocalMarketplaceSkill({
      skillId: 'coco-multi-model-team',
      content: markdown,
      skillsRoot: root
    })

    expect(written.ok).toBe(true)
    const file = join(root, 'coco-multi-model-team', 'SKILL.md')
    expect(existsSync(file)).toBe(true)
    expect(readFileSync(file, 'utf-8')).toBe(markdown)
    expect(listInstalledMarketplaceSkillIds(root)).toEqual(['coco-multi-model-team'])

    expect(uninstallMarketplaceSkill('coco-multi-model-team', root).ok).toBe(true)
    expect(existsSync(file)).toBe(false)
  })

  it('rejects invalid skillId or empty content without creating partial folders', () => {
    const root = makeSkillsRoot()

    expect(
      writeLocalMarketplaceSkill({ skillId: '../bad', content: '# x', skillsRoot: root }).ok
    ).toBe(false)
    expect(
      writeLocalMarketplaceSkill({ skillId: 'empty-team', content: '   ', skillsRoot: root }).ok
    ).toBe(false)
    expect(existsSync(join(root, 'empty-team'))).toBe(false)
  })
})
