import { runProcess } from '@orca/process-host'
import { createHash } from 'node:crypto'
import { lstat, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { isSensitiveTaskPath } from '../../shared/task-center/task-center-derivation'
import type { TaskVersionStamp } from '../../shared/task-center/task-center-types'

const GIT_READ_TIMEOUT_MS = 2000
const MAX_TRACKED_STATUS_ENTRIES = 120

export type WorkspaceVersionStampReader = (workDir: string) => Promise<TaskVersionStamp | null>

async function runReadOnlyGit(dir: string, ...args: string[]): Promise<string | null> {
  try {
    const result = await runProcess({
      program: 'git',
      args: ['--no-optional-locks', ...args],
      cwd: dir,
      timeoutMs: GIT_READ_TIMEOUT_MS,
      maxOutputBytes: 512 * 1024
    })
    if (result.code !== 0 || result.timedOut || result.outputTruncated) {
      return null
    }
    return result.stdout
  } catch {
    // Clean Windows hosts without Git in PATH degrade cleanly to scope-unknown.
    return null
  }
}

export async function readWorkspaceVersionStampReadOnly(
  workDir: string
): Promise<TaskVersionStamp | null> {
  const trimmed = workDir.trim()
  if (!trimmed) {
    return null
  }

  let resolvedDir: string
  try {
    resolvedDir = await realpath(trimmed)
  } catch {
    return null
  }

  const isInside = await runReadOnlyGit(resolvedDir, 'rev-parse', '--is-inside-work-tree')
  if (!isInside || isInside.trim() !== 'true') {
    return null
  }

  const headRaw = await runReadOnlyGit(resolvedDir, 'rev-parse', '--verify', 'HEAD')
  const gitHeadSha = headRaw ? headRaw.trim().slice(0, 12) : null

  const statusRaw = await runReadOnlyGit(
    resolvedDir,
    'status',
    '--porcelain=v1',
    '-z',
    '--no-renames',
    '--untracked-files=all'
  )
  if (statusRaw === null) {
    return null
  }

  const rows = statusRaw.split('\0').filter(Boolean)
  const hash = createHash('sha256')
  hash.update(gitHeadSha ?? 'NO_HEAD')
  hash.update('\n')

  let visibleChangedCount = 0
  let excludedSensitiveCount = 0
  const entries = rows.slice(0, MAX_TRACKED_STATUS_ENTRIES).sort()

  for (const row of entries) {
    const statusCode = row.slice(0, 2)
    const relPath = row.slice(3)
    if (!relPath) {
      continue
    }
    if (isSensitiveTaskPath(relPath)) {
      excludedSensitiveCount += 1
      continue
    }
    visibleChangedCount += 1
    let statSignature = 'deleted'
    if (!statusCode.endsWith('D') && statusCode !== 'D ') {
      try {
        const absPath = resolve(resolvedDir, relPath)
        const relCheck = relative(resolvedDir, absPath)
        if (!relCheck.startsWith('..') && !isAbsolute(relCheck)) {
          const stat = await lstat(absPath)
          statSignature = stat.isFile() ? `${stat.size}:${Math.trunc(stat.mtimeMs)}` : 'nonfile'
        }
      } catch {
        statSignature = 'unreadable'
      }
    }
    hash.update(`${statusCode}|${relPath}|${statSignature}\n`)
  }

  if (rows.length > MAX_TRACKED_STATUS_ENTRIES) {
    hash.update(`overflow:${rows.length}\n`)
    visibleChangedCount += rows.length - MAX_TRACKED_STATUS_ENTRIES
  }

  return {
    versionLabel: 'v1',
    gitHeadSha,
    dirtyFingerprint: hash.digest('hex').slice(0, 16),
    changedFilesCount: visibleChangedCount,
    excludedSensitiveCount,
    capturedAt: Date.now()
  }
}
