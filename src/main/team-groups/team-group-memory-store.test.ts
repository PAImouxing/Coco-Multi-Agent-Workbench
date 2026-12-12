import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  initTeamGroupMemory,
  readTeamGroupMemory,
  saveTeamGroupMemory
} from './team-group-memory-store'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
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

describe('team-group-memory-store', () => {
  it('initializes isolated memory in project .project-memory with idempotent .git/info/exclude and never overwrites existing files', async () => {
    const projectDir = makeTempDir('coco-team-proj-')
    const homeDir = makeTempDir('coco-team-home-')
    mkdirSync(join(projectDir, '.git', 'info'), { recursive: true })
    writeFileSync(join(projectDir, '.git', 'info', 'exclude'), '# existing\n', 'utf-8')

    const first = await initTeamGroupMemory({
      groupId: 'grp-alpha',
      groupName: '跨境主力群',
      projectDir,
      homeDir
    })
    expect(first.ok).toBe(true)
    if (!first.ok) {
      return
    }
    expect(existsSync(first.paths.baselinePath)).toBe(true)
    expect(existsSync(first.paths.stateLogPath)).toBe(true)

    const excludeText = readFileSync(join(projectDir, '.git', 'info', 'exclude'), 'utf-8')
    expect(excludeText).toContain('.project-memory/')

    // Mutate baseline, then re-init: must NOT overwrite existing content or duplicate exclude lines
    const saved = await saveTeamGroupMemory({
      groupId: 'grp-alpha',
      projectDir,
      homeDir,
      baseline: '# Custom Baseline v2\n',
      stateLog: '# Custom State Log\n'
    })
    expect(saved.ok).toBe(true)

    const second = await initTeamGroupMemory({
      groupId: 'grp-alpha',
      groupName: '跨境主力群',
      projectDir,
      homeDir
    })
    expect(second.ok).toBe(true)
    const readBack = await readTeamGroupMemory({ groupId: 'grp-alpha', projectDir, homeDir })
    expect(readBack.ok).toBe(true)
    if (readBack.ok) {
      expect(readBack.baseline).toBe('# Custom Baseline v2\n')
      expect(readBack.stateLog).toBe('# Custom State Log\n')
    }
    const excludeAfter = readFileSync(join(projectDir, '.git', 'info', 'exclude'), 'utf-8')
    expect(excludeAfter.match(/\.project-memory\//g)?.length).toBe(1)
  })

  it('stores unbound group memory under ~/.coco/team-groups/<groupId>/memory and rejects unsafe inputs', async () => {
    const homeDir = makeTempDir('coco-team-home-')
    const res = await initTeamGroupMemory({
      groupId: 'grp-beta',
      groupName: '财务对账群',
      projectDir: null,
      homeDir
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.paths.memoryDir).toBe(join(homeDir, '.coco', 'team-groups', 'grp-beta', 'memory'))
      expect(existsSync(res.paths.baselinePath)).toBe(true)
    }

    expect(
      (
        await initTeamGroupMemory({
          groupId: '../evil',
          groupName: 'bad',
          projectDir: null,
          homeDir
        })
      ).ok
    ).toBe(false)

    expect(
      (
        await initTeamGroupMemory({
          groupId: 'grp-missing',
          groupName: 'missing',
          projectDir: join(homeDir, 'does-not-exist'),
          homeDir
        })
      ).ok
    ).toBe(false)
  })

  it('isolates memory under .project-memory/groups/<groupId> when multiple groups share one projectDir', async () => {
    const projectDir = makeTempDir('coco-team-shared-')
    const homeDir = makeTempDir('coco-team-home-')
    mkdirSync(join(projectDir, '.git', 'info'), { recursive: true })
    writeFileSync(join(projectDir, '.git', 'info', 'exclude'), '', 'utf-8')

    const [initA, initB] = await Promise.all([
      initTeamGroupMemory({
        groupId: 'grp-dev',
        groupName: '研发群',
        projectDir,
        homeDir,
        isolateWithinProject: true
      }),
      initTeamGroupMemory({
        groupId: 'grp-ops',
        groupName: '运营群',
        projectDir,
        homeDir,
        isolateWithinProject: true
      })
    ])
    expect(initA.ok && initB.ok).toBe(true)
    if (!initA.ok || !initB.ok) {
      return
    }
    expect(initA.paths.memoryDir).toBe(join(projectDir, '.project-memory', 'groups', 'grp-dev'))
    expect(initB.paths.memoryDir).toBe(join(projectDir, '.project-memory', 'groups', 'grp-ops'))

    await Promise.all([
      saveTeamGroupMemory({
        groupId: 'grp-dev',
        projectDir,
        homeDir,
        isolateWithinProject: true,
        baseline: '# Dev Only\n'
      }),
      saveTeamGroupMemory({
        groupId: 'grp-ops',
        projectDir,
        homeDir,
        isolateWithinProject: true,
        baseline: '# Ops Only\n'
      })
    ])

    const [readA, readB] = await Promise.all([
      readTeamGroupMemory({
        groupId: 'grp-dev',
        projectDir,
        homeDir,
        isolateWithinProject: true
      }),
      readTeamGroupMemory({
        groupId: 'grp-ops',
        projectDir,
        homeDir,
        isolateWithinProject: true
      })
    ])
    expect(readA.ok && readA.baseline).toBe('# Dev Only\n')
    expect(readB.ok && readB.baseline).toBe('# Ops Only\n')
    const excludeAfter = readFileSync(join(projectDir, '.git', 'info', 'exclude'), 'utf-8')
    expect(excludeAfter.match(/\.project-memory\//g)?.length).toBe(1)
  })
})
