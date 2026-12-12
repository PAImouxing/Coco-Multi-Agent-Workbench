import { cpSync, type Dirent, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { cp, lstat, mkdir, readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import type { PipelineDiffFile } from '../../shared/pipelines/pipeline-types'

const SNAPSHOT_SKIP_NAMES = new Set([
  '.git',
  'node_modules',
  '.coco-runs',
  '.coco-dev-profile',
  '.vscode',
  '.idea',
  'coverage',
  '$RECYCLE.BIN',
  'System Volume Information',
  'dist',
  'out',
  'build',
  '.next',
  '.venv',
  '__pycache__',
  'target'
])

const MAX_SNAPSHOT_FILE_BYTES = 1024 * 1024
export const MAX_SNAPSHOT_FILES = 2_000
export const MAX_SNAPSHOT_TOTAL_BYTES = 64 * 1024 * 1024
export const MAX_DIFF_FILES = 80
export const MAX_PATCH_CHARS = 24_000

export type SnapshotLimitOptions = {
  maxFiles?: number
  maxTotalBytes?: number
}

type SnapshotBudget = {
  files: number
  totalBytes: number
  maxFiles: number
  maxTotalBytes: number
}

function createSnapshotBudget(options?: SnapshotLimitOptions): SnapshotBudget {
  return {
    files: 0,
    totalBytes: 0,
    maxFiles: options?.maxFiles ?? MAX_SNAPSHOT_FILES,
    maxTotalBytes: options?.maxTotalBytes ?? MAX_SNAPSHOT_TOTAL_BYTES
  }
}

function assertSnapshotBudget(budget: SnapshotBudget, fileBytes: number): void {
  budget.files += 1
  budget.totalBytes += fileBytes
  if (budget.files > budget.maxFiles) {
    throw new Error(
      `非 Git 目录文件数超过快照沙箱上限（${budget.maxFiles} 个），请先初始化 Git 仓库或选择更具体的子项目目录。`
    )
  }
  if (budget.totalBytes > budget.maxTotalBytes) {
    const limitMb = Math.max(1, Math.round(budget.maxTotalBytes / (1024 * 1024)))
    throw new Error(
      `非 Git 目录累计体积超过快照沙箱上限（约 ${limitMb} MB），请先初始化 Git 仓库或选择更具体的子项目目录。`
    )
  }
}

export function collectSnapshotFilesMap(
  rootDir: string,
  options?: SnapshotLimitOptions
): Map<string, Buffer> {
  const result = new Map<string, Buffer>()
  const maxFiles = options?.maxFiles ?? MAX_SNAPSHOT_FILES
  const maxTotalBytes = options?.maxTotalBytes ?? MAX_SNAPSHOT_TOTAL_BYTES
  let totalBytes = 0
  const walk = (currentDir: string): void => {
    if (result.size >= maxFiles || totalBytes >= maxTotalBytes) {
      return
    }
    let entries: Dirent[]
    try {
      entries = readdirSync(currentDir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (result.size >= maxFiles || totalBytes >= maxTotalBytes) {
        return
      }
      if (SNAPSHOT_SKIP_NAMES.has(entry.name)) {
        continue
      }
      const fullPath = join(currentDir, entry.name)
      let stat: ReturnType<typeof lstatSync>
      try {
        stat = lstatSync(fullPath)
      } catch {
        continue
      }
      if (stat.isSymbolicLink()) {
        continue
      }
      if (stat.isDirectory()) {
        walk(fullPath)
      } else if (stat.isFile() && stat.size <= MAX_SNAPSHOT_FILE_BYTES) {
        if (totalBytes + stat.size > maxTotalBytes) {
          continue
        }
        const rel = relative(rootDir, fullPath).split(sep).join('/')
        try {
          const content = readFileSync(fullPath)
          totalBytes += content.length
          result.set(rel, content)
        } catch {
          // Skip unreadable files
        }
      }
    }
  }
  walk(rootDir)
  return result
}

export function copyFilteredSnapshotTree(
  sourceDir: string,
  targetDir: string,
  options?: SnapshotLimitOptions
): void {
  const budget = createSnapshotBudget(options)
  const copyDir = (srcDir: string, dstDir: string): void => {
    mkdirSync(dstDir, { recursive: true })
    let entries: Dirent[]
    try {
      entries = readdirSync(srcDir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (SNAPSHOT_SKIP_NAMES.has(entry.name)) {
        continue
      }
      const src = join(srcDir, entry.name)
      const dst = join(dstDir, entry.name)
      let stat: ReturnType<typeof lstatSync>
      try {
        stat = lstatSync(src)
      } catch {
        continue
      }
      if (stat.isSymbolicLink()) {
        continue
      }
      if (stat.isDirectory()) {
        copyDir(src, dst)
      } else if (stat.isFile() && stat.size <= MAX_SNAPSHOT_FILE_BYTES) {
        assertSnapshotBudget(budget, stat.size)
        try {
          cpSync(src, dst)
        } catch {
          // Skip unreadable files
        }
      }
    }
  }
  copyDir(sourceDir, targetDir)
}

export async function copyFilteredSnapshotTreeAsync(
  sourceDir: string,
  targetDir: string,
  options?: SnapshotLimitOptions
): Promise<void> {
  const budget = createSnapshotBudget(options)
  const copyDir = async (srcDir: string, dstDir: string): Promise<void> => {
    await mkdir(dstDir, { recursive: true })
    let entries: Dirent[]
    try {
      entries = await readdir(srcDir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (SNAPSHOT_SKIP_NAMES.has(entry.name)) {
        continue
      }
      const src = join(srcDir, entry.name)
      const dst = join(dstDir, entry.name)
      let stat: Awaited<ReturnType<typeof lstat>>
      try {
        stat = await lstat(src)
      } catch {
        continue
      }
      if (stat.isSymbolicLink()) {
        continue
      }
      if (stat.isDirectory()) {
        await copyDir(src, dst)
      } else if (stat.isFile() && stat.size <= MAX_SNAPSHOT_FILE_BYTES) {
        assertSnapshotBudget(budget, stat.size)
        try {
          await cp(src, dst)
        } catch {
          // Skip unreadable files
        }
      }
    }
  }
  await copyDir(sourceDir, targetDir)
}

function isLikelyBinary(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 4096)
  for (let i = 0; i < sampleLen; i += 1) {
    if (buf[i] === 0) {
      return true
    }
  }
  return false
}

export function buildSimpleLinePatch(
  relPath: string,
  beforeBuf: Buffer | undefined,
  afterBuf: Buffer | undefined
): PipelineDiffFile {
  const status: PipelineDiffFile['status'] = !beforeBuf
    ? 'added'
    : !afterBuf
      ? 'deleted'
      : 'modified'

  if ((beforeBuf && isLikelyBinary(beforeBuf)) || (afterBuf && isLikelyBinary(afterBuf))) {
    return {
      path: relPath,
      status,
      additions: status === 'deleted' ? 0 : 1,
      deletions: status === 'added' ? 0 : 1,
      patch: `Binary file ${relPath} (${status})`
    }
  }

  const beforeLines = beforeBuf ? beforeBuf.toString('utf8').split(/\r?\n/) : []
  const afterLines = afterBuf ? afterBuf.toString('utf8').split(/\r?\n/) : []
  let prefix = 0
  while (
    prefix < beforeLines.length &&
    prefix < afterLines.length &&
    beforeLines[prefix] === afterLines[prefix]
  ) {
    prefix += 1
  }
  let suffix = 0
  while (
    suffix < beforeLines.length - prefix &&
    suffix < afterLines.length - prefix &&
    beforeLines[beforeLines.length - 1 - suffix] === afterLines[afterLines.length - 1 - suffix]
  ) {
    suffix += 1
  }

  const removed = beforeLines.slice(prefix, beforeLines.length - suffix)
  const added = afterLines.slice(prefix, afterLines.length - suffix)
  const ctxBefore = beforeLines.slice(Math.max(0, prefix - 2), prefix)
  const ctxAfter = afterLines.slice(
    afterLines.length - suffix,
    Math.min(afterLines.length, afterLines.length - suffix + 2)
  )

  const lines: string[] = [
    `@@ -${prefix + 1},${removed.length} +${prefix + 1},${added.length} @@`,
    ...ctxBefore.map((line) => `  ${line}`),
    ...removed.map((line) => `- ${line}`),
    ...added.map((line) => `+ ${line}`),
    ...ctxAfter.map((line) => `  ${line}`)
  ]

  let patch = lines.join('\n')
  if (patch.length > MAX_PATCH_CHARS) {
    patch = `${patch.slice(0, MAX_PATCH_CHARS)}\n... [Diff 已截断]`
  }
  return { path: relPath, status, additions: added.length, deletions: removed.length, patch }
}
