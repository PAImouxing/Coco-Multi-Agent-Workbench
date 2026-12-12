import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyIsolationChanges,
  cleanupPipelineIsolation,
  collectIsolationDiffs,
  createPipelineIsolation
} from './pipeline-isolation'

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

describe('pipeline-isolation', () => {
  it('creates an isolated Git worktree, collects diffs without touching source, and applies cleanly', async () => {
    const repoDir = makeTempDir('coco-pipe-git-')
    const sandboxRoot = makeTempDir('coco-pipe-wt-root-')
    writeFileSync(join(repoDir, 'hello.txt'), 'line1\nline2\n', 'utf8')
    execFileSync('git', ['init'], { cwd: repoDir, windowsHide: true })
    execFileSync('git', ['add', '-A'], { cwd: repoDir, windowsHide: true })
    execFileSync(
      'git',
      ['-c', 'user.name=Test', '-c', 'user.email=test@local', 'commit', '-m', 'init'],
      { cwd: repoDir, windowsHide: true }
    )

    const receipt = await createPipelineIsolation({
      sourceDir: repoDir,
      sandboxRootDir: sandboxRoot,
      runId: 'run-git-1',
      needsWrite: true
    })
    expect(receipt.kind).toBe('git-worktree')
    expect(receipt.isolatedDir).not.toBe(repoDir)

    // Edit inside isolated worktree only
    writeFileSync(join(receipt.isolatedDir, 'hello.txt'), 'line1\nupdated\n', 'utf8')
    writeFileSync(join(receipt.isolatedDir, 'added.txt'), 'brand new\n', 'utf8')

    // Source directory must remain untouched before user approves
    expect(readFileSync(join(repoDir, 'hello.txt'), 'utf8')).toBe('line1\nline2\n')
    expect(existsSync(join(repoDir, 'added.txt'))).toBe(false)

    const diffs = await collectIsolationDiffs(receipt)
    expect(diffs.map((d) => d.path).sort()).toEqual(['added.txt', 'hello.txt'])

    const applied = await applyIsolationChanges(receipt)
    expect(applied.appliedCount).toBe(2)
    expect(readFileSync(join(repoDir, 'hello.txt'), 'utf8')).toBe('line1\nupdated\n')
    expect(readFileSync(join(repoDir, 'added.txt'), 'utf8')).toBe('brand new\n')
    expect(existsSync(receipt.isolatedDir)).toBe(false)
  })

  it('falls back to snapshot-sandbox on non-Git folder and discards without polluting source', async () => {
    const folderDir = makeTempDir('coco-pipe-nongit-')
    const sandboxRoot = makeTempDir('coco-pipe-snap-root-')
    mkdirSync(join(folderDir, 'notes'), { recursive: true })
    writeFileSync(join(folderDir, 'notes', 'todo.md'), '# Original\n', 'utf8')

    const receipt = await createPipelineIsolation({
      sourceDir: folderDir,
      sandboxRootDir: sandboxRoot,
      runId: 'run-snap-1',
      needsWrite: true
    })
    expect(receipt.kind).toBe('snapshot-sandbox')

    writeFileSync(join(receipt.isolatedDir, 'notes', 'todo.md'), '# Changed in sandbox\n', 'utf8')
    const diffs = await collectIsolationDiffs(receipt)
    expect(diffs).toHaveLength(1)
    expect(diffs[0].path).toBe('notes/todo.md')
    expect(diffs[0].patch).toContain('+ # Changed in sandbox')

    await cleanupPipelineIsolation(receipt)
    expect(readFileSync(join(folderDir, 'notes', 'todo.md'), 'utf8')).toBe('# Original\n')
    expect(existsSync(receipt.isolatedDir)).toBe(false)
  })

  it('rejects oversized non-Git folders cleanly and removes partial snapshot directories', async () => {
    const folderDir = makeTempDir('coco-pipe-big-')
    const sandboxRoot = makeTempDir('coco-pipe-big-root-')
    writeFileSync(join(folderDir, 'a.txt'), 'alpha', 'utf8')
    writeFileSync(join(folderDir, 'b.txt'), 'beta', 'utf8')
    writeFileSync(join(folderDir, 'c.txt'), 'gamma', 'utf8')

    await expect(
      createPipelineIsolation({
        sourceDir: folderDir,
        sandboxRootDir: sandboxRoot,
        runId: 'run-too-many',
        needsWrite: true,
        snapshotLimits: { maxFiles: 2 }
      })
    ).rejects.toThrow(/文件数超过快照沙箱上限/)
    expect(existsSync(join(sandboxRoot, 'base-run-too-many'))).toBe(false)
    expect(existsSync(join(sandboxRoot, 'snap-run-too-many'))).toBe(false)

    await expect(
      createPipelineIsolation({
        sourceDir: folderDir,
        sandboxRootDir: sandboxRoot,
        runId: 'run-too-large',
        needsWrite: true,
        snapshotLimits: { maxTotalBytes: 8 }
      })
    ).rejects.toThrow(/累计体积超过快照沙箱上限/)
    expect(existsSync(join(sandboxRoot, 'base-run-too-large'))).toBe(false)
    expect(existsSync(join(sandboxRoot, 'snap-run-too-large'))).toBe(false)
  })
})
