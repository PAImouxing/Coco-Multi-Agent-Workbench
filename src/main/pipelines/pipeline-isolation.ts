import { runProcess } from '@orca/process-host'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { pathExists } from '../storage/coco-async-file-io'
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

async function runGit(
  cwd: string,
  args: readonly string[]
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  try {
    const result = await runProcess({
      program: 'git',
      args: ['-c', 'core.quotepath=false', ...args],
      cwd,
      timeoutMs: 30_000,
      maxOutputBytes: 8 * 1024 * 1024
    })
    return {
      ok: result.code === 0 && !result.timedOut,
      stdout: result.stdout,
      stderr: result.stderr
    }
  } catch (error) {
    return {
      ok: false,
      stdout: '',
      stderr: error instanceof Error ? error.message : String(error)
    }
  }
}

export async function inspectGitWorkspaceState(projectDir: string): Promise<{
  isGitRepo: boolean
  hasHeadCommit: boolean
}> {
  if (!projectDir || !(await pathExists(projectDir))) {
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
    await mkdir(params.sandboxRootDir, { recursive: true })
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
    await rm(baselineDir, { recursive: true, force: true }).catch(() => undefined)
    await rm(isolatedDir, { recursive: true, force: true }).catch(() => undefined)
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
  if (receipt.kind === 'read-only' || !(await pathExists(receipt.isolatedDir))) {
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
        const content = (await pathExists(full)) ? await readFile(full) : undefined
        diffs.push(buildSimpleLinePatch(filePath, undefined, content))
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
  const beforeMap = (await pathExists(baselineDir))
    ? await collectSnapshotFilesMap(baselineDir)
    : new Map<string, Buffer>()
  const afterMap = await collectSnapshotFilesMap(receipt.isolatedDir)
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
      if (await pathExists(dstFile)) {
        await rm(dstFile, { force: true })
        appliedCount += 1
      }
    } else if (await pathExists(srcFile)) {
      await mkdir(dirname(dstFile), { recursive: true })
      await writeFile(dstFile, await readFile(srcFile))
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
    if (await pathExists(receipt.isolatedDir)) {
      await rm(receipt.isolatedDir, { recursive: true, force: true })
    }
    if (options.deleteBranch && receipt.branchName) {
      await runGit(receipt.sourceDir, ['branch', '-D', receipt.branchName])
    }
    return
  }
  const baselineDir = resolveSnapshotBaselineDir(receipt)
  if (await pathExists(receipt.isolatedDir)) {
    await rm(receipt.isolatedDir, { recursive: true, force: true })
  }
  if (await pathExists(baselineDir)) {
    await rm(baselineDir, { recursive: true, force: true })
  }
}
