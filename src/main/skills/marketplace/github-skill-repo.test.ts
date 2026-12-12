import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  fetchGithubSkillBundle,
  isSafeRelativeSkillPath,
  parseGithubSkillRepoUrl,
  parseRawGithubSkillUrl,
  scanGithubSkillRepo
} from './github-skill-repo'
import { writeSkillBundleAcrossRoots } from './skill-bundle-writer'
import { installMarketplaceSkill } from './skill-marketplace-installer'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('github-skill-repo & skill bundle installation', () => {
  it('parses GitHub repo URLs, owner/repo shorthands, and raw SKILL.md URLs', () => {
    expect(parseGithubSkillRepoUrl('anthropics/skills')).toEqual({
      owner: 'anthropics',
      repo: 'skills'
    })
    expect(
      parseGithubSkillRepoUrl('https://github.com/anthropics/skills/tree/main/skills')
    ).toEqual({
      owner: 'anthropics',
      repo: 'skills',
      ref: 'main',
      subpath: 'skills'
    })
    expect(parseGithubSkillRepoUrl('https://evil.example.com/a/b')).toBeNull()
    expect(
      parseRawGithubSkillUrl(
        'https://raw.githubusercontent.com/anthropics/skills/main/skills/docx/SKILL.md'
      )
    ).toEqual({
      owner: 'anthropics',
      repo: 'skills',
      ref: 'main',
      dirPath: 'skills/docx'
    })
  })

  it('rejects path traversal and unsafe relative skill file paths', () => {
    expect(isSafeRelativeSkillPath('SKILL.md')).toBe(true)
    expect(isSafeRelativeSkillPath('scripts/convert.py')).toBe(true)
    expect(isSafeRelativeSkillPath('../escape.txt')).toBe(false)
    expect(isSafeRelativeSkillPath('scripts/../../evil.sh')).toBe(false)
    expect(isSafeRelativeSkillPath('/etc/passwd')).toBe(false)
    expect(isSafeRelativeSkillPath('C:/Windows/win.ini')).toBe(false)
  })

  it('scans a GitHub repository tree and skips template directories', async () => {
    const res = await scanGithubSkillRepo('https://github.com/anthropics/skills', async (url) => {
      if (url.endsWith('/repos/anthropics/skills')) {
        return { ok: true, status: 200, data: { default_branch: 'main' } }
      }
      return {
        ok: true,
        status: 200,
        data: {
          tree: [
            { path: 'template/SKILL.md', type: 'blob', size: 100 },
            { path: 'skills/docx/SKILL.md', type: 'blob', size: 1200 },
            { path: 'skills/docx/scripts/pack.py', type: 'blob', size: 500 },
            { path: 'skills/claude-api/SKILL.md', type: 'blob', size: 900 }
          ]
        }
      }
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.skills).toEqual([
        {
          skillId: 'claude-api',
          repoPath: 'skills/claude-api',
          rawSkillUrl:
            'https://raw.githubusercontent.com/anthropics/skills/main/skills/claude-api/SKILL.md',
          fileCount: 1,
          hasScripts: false
        },
        {
          skillId: 'docx',
          repoPath: 'skills/docx',
          rawSkillUrl:
            'https://raw.githubusercontent.com/anthropics/skills/main/skills/docx/SKILL.md',
          fileCount: 2,
          hasScripts: true
        }
      ])
    }
  })

  it('installs SKILL.md together with companion scripts and degrades gracefully on rate limit', async () => {
    const root = mkdtempSync(join(tmpdir(), 'coco-skill-bundle-'))
    tempDirs.push(root)
    const validMd = '---\nname: docx\ndescription: Word documents\n---\n# Docx\n'

    const installed = await installMarketplaceSkill({
      skillId: 'docx',
      rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/docx/SKILL.md',
      skillsRoot: root,
      fetchText: async (url) => {
        if (url.endsWith('/SKILL.md')) {
          return { ok: true, status: 200, text: validMd }
        }
        if (url.endsWith('/scripts/pack.py')) {
          return { ok: true, status: 200, text: 'print("ok")\n' }
        }
        return { ok: false, status: 404, text: '' }
      },
      fetchJson: async () => ({
        ok: true,
        status: 200,
        data: {
          tree: [
            { path: 'skills/docx/SKILL.md', type: 'blob', size: 100 },
            { path: 'skills/docx/scripts/pack.py', type: 'blob', size: 50 },
            { path: 'skills/docx/assets/logo.png', type: 'blob', size: 2048 }
          ]
        }
      })
    })
    expect(installed.ok).toBe(true)
    if (installed.ok) {
      expect(installed.installedFileCount).toBe(2)
      expect(existsSync(join(root, 'docx', 'SKILL.md'))).toBe(true)
      expect(readFileSync(join(root, 'docx', 'scripts', 'pack.py'), 'utf-8')).toBe('print("ok")\n')
    }

    const rateLimited = await fetchGithubSkillBundle({
      rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/docx/SKILL.md',
      primarySkillMarkdown: validMd,
      fetchJson: async () => ({ ok: false, status: 403, data: null })
    })
    expect(rateLimited.files).toHaveLength(1)
    expect(rateLimited.degradedNote).toContain('限流')
  })

  it('blocks unsafe bundle file paths before writing to disk', async () => {
    const root = mkdtempSync(join(tmpdir(), 'coco-skill-safe-'))
    tempDirs.push(root)
    const res = await writeSkillBundleAcrossRoots([root], 'docx', [
      { relativePath: 'SKILL.md', content: '---\nname: docx\ndescription: ok\n---' },
      { relativePath: '../outside.txt', content: 'bad' }
    ])
    expect(res.ok).toBe(false)
    expect(existsSync(join(root, 'outside.txt'))).toBe(false)
  })
})
