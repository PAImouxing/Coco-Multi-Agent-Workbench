import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import type {
  PipelineDiffFile,
  PipelineIsolationReceipt
} from '../../shared/pipelines/pipeline-types'
import {
  buildSimpleLinePatch,
  collectSnapshotFilesMap,
  copyFilteredSnapshotTreeAsync,
  MAX_DIFF_FILES,
  MAX_PATCH_CHARS,
  type SnapshotLimitOptions
} from './pipeline-snapshot-diff'

const execFileAsync = promisify(execFile)

async function runGit(
  cwd: string,
  args: readonly string[]
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
      encoding: 'utf8'
    })
    return { ok: true, stdout: stdout ?? '', stderr: stderr ?? '' }
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; message?: string }
    return {
      ok: false,
      stdout: typeof err.stdout === 'string' ? err.stdout : '',
      stderr: typeof err.stderr === 'string' ? err.stderr : (err.message ?? '')
    }
  }
}

export async function inspectGitWorkspaceState(projectDir: string): Promise<{
  isGitRepo: boolean
  hasHeadCommit: boolean
}> {
  if (!projectDir || !existsSync(projectDir)) {
    return { isGitRepo: false, hasHeadCommit: false }
  }
  const inside = await runGit(projectDir, ['rev-parse', '--is-inside-work-tree'])
  if (!inside.ok || inside.stdout.trim() !== 'true') {
    return { isGitRepo: false, hasHeadCommit: false }
  }
  const head = await runGit(projectDir, ['rev-parse', '--verify', 'HEAD'])
  return { isGitRepo: true, hasHeadCommit: head.ok && Boolean(head.stdout.trim()) }
}

export async function createPipelineIsolation(params: {
  sourceDir: string
  sandboxRootDir: string
  runId: string
  needsWrite: boolean
  snapshotLimits?: SnapshotLimitOptions
}): Promise<PipelineIsolationReceipt> {
  const sourceDir = resolve(params.sourceDir)
  if (!params.needsWrite) {
    return {
      kind: 'read-only',
      sourceDir,
      isolatedDir: sourceDir,
      branchName: null,
      cleanedUp: true
    }
  }
  const safeRunId = params.runId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'run'
  const gitState = await inspectGitWorkspaceState(sourceDir)
  if (gitState.isGitRepo && gitState.hasHeadCommit) {
    const isolatedDir = join(params.sandboxRootDir, `wt-${safeRunId}`)
    const branchName = `coco-pipe/${safeRunId}`
    mkdirSync(params.sandboxRootDir, { recursive: true })
    const added = await runGit(sourceDir, [
      'worktree',
      'add',
      '-b',
      branchName,
      isolatedDir,
      'HEAD'
    ])
    if (added.ok) {
      return { kind: 'git-worktree', sourceDir, isolatedDir, branchName, cleanedUp: false }
    }
  }
  const isolatedDir = join(params.sandboxRootDir, `snap-${safeRunId}`)
  const baselineDir = join(params.sandboxRootDir, `base-${safeRunId}`)
  try {
    await copyFilteredSnapshotTreeAsync(sourceDir, baselineDir, params.snapshotLimits)
    await copyFilteredSnapshotTreeAsync(sourceDir, isolatedDir, params.snapshotLimits)
  } catch (error) {
    rmSync(baselineDir, { recursive: true, force: true })
    rmSync(isolatedDir, { recursive: true, force: true })
    throw error
  }
  return { kind: 'snapshot-sandbox', sourceDir, isolatedDir, branchName: null, cleanedUp: false }
}

function resolveSnapshotBaselineDir(receipt: PipelineIsolationReceipt): string {
  const dirName = receipt.isolatedDir.split(/[\\/]/).pop() ?? ''
  return join(dirname(receipt.isolatedDir), dirName.replace(/^snap-/, 'base-'))
}

export async function collectIsolationDiffs(
  receipt: PipelineIsolationReceipt
): Promise<PipelineDiffFile[]> {
  if (receipt.kind === 'read-only' || !existsSync(receipt.isolatedDir)) {
    return []
  }
  if (receipt.kind === 'git-worktree') {
    const statusRes = await runGit(receipt.isolatedDir, ['status', '--porcelain=v1', '-uall'])
    if (!statusRes.ok) {
      return []
    }
    const diffs: PipelineDiffFile[] = []
    const lines = statusRes.stdout
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter(Boolean)
    for (const line of lines.slice(0, MAX_DIFF_FILES)) {
      const code = line.slice(0, 2)
      const rawPath = line.slice(3).trim()
      const filePath = rawPath.includes(' -> ') ? rawPath.split(' -> ').pop()!.trim() : rawPath
      if (!filePath) {
        continue
      }
      if (code === '??') {
        const full = join(receipt.isolatedDir, filePath)
        diffs.push(
          buildSimpleLinePatch(
            filePath,
            undefined,
            existsSync(full) ? readFileSync(full) : undefined
          )
        )
      } else {
        const diffRes = await runGit(receipt.isolatedDir, ['diff', 'HEAD', '--', filePath])
        const patchText = diffRes.stdout.trim()
        let additions = 0
        let deletions = 0
        for (const pLine of patchText.split(/\r?\n/)) {
          if (pLine.startsWith('+') && !pLine.startsWith('+++')) {
            additions += 1
          } else if (pLine.startsWith('-') && !pLine.startsWith('---')) {
            deletions += 1
          }
        }
        const status: PipelineDiffFile['status'] = code.includes('D')
          ? 'deleted'
          : code.includes('A')
            ? 'added'
            : 'modified'
        diffs.push({
          path: filePath,
          status,
          additions,
          deletions,
          patch:
            patchText.length > MAX_PATCH_CHARS
              ? `${patchText.slice(0, MAX_PATCH_CHARS)}\n... [Diff 已截断]`
              : patchText || `${filePath} (${status})`
        })
      }
    }
    return diffs
  }

  const baselineDir = resolveSnapshotBaselineDir(receipt)
  const beforeMap = existsSync(baselineDir)
    ? collectSnapshotFilesMap(baselineDir)
    : new Map<string, Buffer>()
  const afterMap = collectSnapshotFilesMap(receipt.isolatedDir)
  const diffs: PipelineDiffFile[] = []
  for (const relPath of Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()])).sort()) {
    const beforeBuf = beforeMap.get(relPath)
    const afterBuf = afterMap.get(relPath)
    if (beforeBuf && afterBuf && beforeBuf.equals(afterBuf)) {
      continue
    }
    diffs.push(buildSimpleLinePatch(relPath, beforeBuf, afterBuf))
    if (diffs.length >= MAX_DIFF_FILES) {
      break
    }
  }
  return diffs
}

export async function applyIsolationChanges(
  receipt: PipelineIsolationReceipt
): Promise<{ appliedCount: number }> {
  if (receipt.kind === 'read-only') {
    return { appliedCount: 0 }
  }
  const diffs = await collectIsolationDiffs(receipt)
  let appliedCount = 0
  for (const diff of diffs) {
    const srcFile = resolve(receipt.isolatedDir, diff.path)
    const dstFile = resolve(receipt.sourceDir, diff.path)
    const relCheck = relative(receipt.sourceDir, dstFile)
    if (!relCheck || relCheck.startsWith('..') || relCheck.includes(`..${sep}`)) {
      continue
    }
    if (diff.status === 'deleted') {
      if (existsSync(dstFile)) {
        rmSync(dstFile, { force: true })
        appliedCount += 1
      }
    } else if (existsSync(srcFile)) {
      mkdirSync(dirname(dstFile), { recursive: true })
      writeFileSync(dstFile, readFileSync(srcFile))
      appliedCount += 1
    }
  }
  await cleanupPipelineIsolation(receipt, { deleteBranch: true })
  return { appliedCount }
}

export async function keepIsolationBranch(receipt: PipelineIsolationReceipt): Promise<void> {
  if (receipt.kind !== 'git-worktree' || !receipt.branchName) {
    return
  }
  await runGit(receipt.isolatedDir, ['add', '-A'])
  await runGit(receipt.isolatedDir, [
    '-c',
    'user.name=Coco Bot Team',
    '-c',
    'user.email=coco@local',
    'commit',
    '-m',
    `coco-pipeline: ${receipt.branchName}`
  ])
  await cleanupPipelineIsolation(receipt, { deleteBranch: false })
}

export async function cleanupPipelineIsolation(
  receipt: PipelineIsolationReceipt,
  options: { deleteBranch: boolean } = { deleteBranch: true }
): Promise<void> {
  if (receipt.kind === 'read-only') {
    return
  }
  if (receipt.kind === 'git-worktree') {
    await runGit(receipt.sourceDir, ['worktree', 'remove', '--force', receipt.isolatedDir])
    if (existsSync(receipt.isolatedDir)) {
      rmSync(receipt.isolatedDir, { recursive: true, force: true })
    }
    if (options.deleteBranch && receipt.branchName) {
      await runGit(receipt.sourceDir, ['branch', '-D', receipt.branchName])
    }
    return
  }
  const baselineDir = resolveSnapshotBaselineDir(receipt)
  if (existsSync(receipt.isolatedDir)) {
    rmSync(receipt.isolatedDir, { recursive: true, force: true })
  }
  if (existsSync(baselineDir)) {
    rmSync(baselineDir, { recursive: true, force: true })
  }
}
