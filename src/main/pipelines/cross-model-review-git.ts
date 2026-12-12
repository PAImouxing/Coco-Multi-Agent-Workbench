import { runProcess } from '@orca/process-host'
import { randomUUID } from 'node:crypto'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { resolve, relative, isAbsolute } from 'node:path'
import { createPatch } from 'diff'
import {
  CROSS_MODEL_REVIEW_LIMITS,
  type ReviewCoverage
} from '../../shared/pipelines/cross-model-review-types'

const maxFile = 128 * 1024
type Entry = { status: string; text?: string; reason?: string }
type Snapshot = { dir: string; head: string; files: Map<string, Entry>; omitted: number }
const baselines = new Map<string, Snapshot | null>()
async function git(dir: string, ...args: string[]) {
  const result = await runProcess({
    program: 'git',
    args: ['--no-optional-locks', ...args],
    cwd: dir,
    timeoutMs: 4000,
    maxOutputBytes: 1024 * 1024
  })
  if (result.code !== 0 || result.timedOut || result.outputTruncated) {
    throw new Error('Git 读取未完成')
  }
  return result.stdout
}

function classify(text: string): Entry['reason'] {
  if (text.includes('\0') || text.includes('\uFFFD')) {
    return '二进制或编码不支持'
  }
  if (
    /-----BEGIN [\w ]*PRIVATE KEY|(?:api[_-]?key|secret|access[_-]?token|password|authorization|cookie)\s*["']?\s*[:=]\s*\S|(?:sk-|ghp_|github_pat_)[\w-]{12,}/i.test(
      text
    )
  ) {
    return '敏感内容'
  }
  return undefined
}
async function entry(dir: string, path: string, status: string): Promise<Entry> {
  if (
    /(^|[\\/])(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.ssh|\.aws|\.git|\.codex|\.claude|id_rsa.*|id_ed25519.*|[^/]*(?:secret|credential|token|cookie|password)[^/]*|[^/]*\.(?:pem|key|pfx|p12|jks|kdbx))($|[\\/])/i.test(
      path
    )
  ) {
    return { status, reason: '敏感路径' }
  }
  try {
    const file = resolve(dir, path)
    if (status.endsWith('D') || status === 'D ') {
      return { status, text: '' }
    }
    const stat = await lstat(file)
    const rel = relative(dir, await realpath(file))
    if (!stat.isFile() || rel.startsWith('..') || isAbsolute(rel)) {
      return { status, reason: '链接或目录' }
    }
    if (stat.size > maxFile) {
      return { status, reason: '文件超限' }
    }
    const text = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n')
    const reason = classify(text)
    return reason ? { status, reason } : { status, text }
  } catch {
    return { status, reason: '读取失败' }
  }
}
async function snapshot(workDir: string): Promise<Snapshot | null> {
  if (!workDir.trim()) {
    return null
  }
  try {
    const dir = await realpath(workDir)
    if ((await git(dir, 'rev-parse', '--show-prefix')).trim()) {
      return null
    }
    const head = await git(dir, 'rev-parse', '--verify', 'HEAD').then(
      (v) => v.trim(),
      () => ''
    )
    const rows = (
      await git(dir, 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all')
    )
      .split('\0')
      .filter(Boolean)
    const files = new Map<string, Entry>()
    for (const row of rows.slice(0, 80)) {
      const path = row.slice(3)
      files.set(path, await entry(dir, path, row.slice(0, 2)))
    }
    return { dir, head, files, omitted: Math.max(0, rows.length - files.size) }
  } catch {
    return null
  }
}
export async function beginReviewTurn(workDir: string): Promise<string> {
  const id = randomUUID()
  const base = await snapshot(workDir)
  if (baselines.size >= 12) {
    baselines.delete(baselines.keys().next().value!)
  }
  baselines.set(id, base)
  return id
}

export async function collectReviewDiff(workDir: string, baselineId?: string) {
  const coverage: ReviewCoverage = {
    scope: baselineId ? '本轮变更' : '工作区快照',
    included: [],
    excluded: []
  }
  const base = baselineId ? baselines.get(baselineId) : undefined
  const now = await snapshot(workDir)
  let text = ''
  if (
    !now ||
    (baselineId && (!base || base.dir !== now.dir || base.head !== now.head || base.omitted))
  ) {
    coverage.scope = '范围未知'
    coverage.excluded.push('Git 不可用、基线不完整或版本已变化')
    return { text, coverage }
  }
  if (now.omitted) {
    coverage.excluded.push(`超过文件数上限 ${now.omitted} 项`)
  }
  for (const [path, item] of now.files) {
    const previous = base?.files.get(path)
    const skip = (why: string) => coverage.excluded.push(`${path} · ${why}`)
    if (item.reason || previous?.reason) {
      skip(item.reason || previous?.reason || '未知')
      continue
    }
    let before = previous?.text ?? ''
    if (!previous && item.status !== '??' && !item.status.startsWith('A')) {
      try {
        before = (await git(now.dir, 'show', '--no-textconv', `HEAD:${path}`)).replace(
          /\r\n/g,
          '\n'
        )
      } catch {
        skip('原版本读取失败')
        continue
      }
    }
    const reason = classify(before)
    if (reason || before.length > maxFile) {
      skip(reason || '原版本超限')
      continue
    }
    if (before === item.text) {
      skip(previous ? '本轮未改动' : '无净变化')
      continue
    }
    const patch = createPatch(path, before, item.text ?? '', '', '', { context: previous ? 0 : 2 })
    if (text.length + patch.length > CROSS_MODEL_REVIEW_LIMITS.maxGitDiffChars) {
      skip('差异超限')
      continue
    }
    text += patch
    const kind =
      item.status === '??'
        ? '新增'
        : item.status.startsWith(' ')
          ? '未暂存'
          : item.status.endsWith(' ')
            ? '已暂存'
            : '混合'
    coverage.included.push(`${path} · ${kind}`)
  }
  for (const path of base?.files.keys() ?? []) {
    if (!now.files.has(path)) {
      coverage.excluded.push([path, '已恢复或移除'].join(' · '))
    }
  }
  return { text, coverage }
}
export async function readWorkspaceGitDiffReadOnly(workDir: string) {
  return (await collectReviewDiff(workDir)).text
}
export async function hasWorkspaceGitDiffReadOnly(workDir: string, baselineId?: string) {
  return Boolean((await collectReviewDiff(workDir, baselineId)).text)
}
