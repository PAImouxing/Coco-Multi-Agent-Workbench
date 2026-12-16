import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const __dirname = import.meta.dirname
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
export const STATE_PATH = path.join(__dirname, '.state.json')

export const OFFICIAL_ORCA_PATH_RE =
  /(?:[\\/]programs[\\/]orca(?:[\\/]|["'\s]|$)|%appdata%[\\/]orca(?:[\\/]|["'\s]|$)|[\\/]appdata[\\/]roaming[\\/]orca(?:[\\/]|["'\s]|$))/i
export const ORCA_PROCESS_MUTATION_RE =
  /^\s*(?:stop-process|taskkill|kill|start-process)\b[^\r\n]*(?:\s|["'])orca(?:\.exe)?(?:\s|["']|$)/i
export const GIT_NO_VERIFY_RE = /^\s*git\b[^\r\n]*\s["']?--no-verify["']?(?:\s|$)/i
export const COCO_DEV_LAUNCH_RE =
  /^\s*(?:&\s*)?["']?(?:[^"'\s]*[\\/])?(?:electron(?:\.exe)?|coco\.exe)["']?\b[^\r\n]*(?:--dev|out[\\/]main)/i
const HIGH_RISK_PATH_RE =
  /(?:^|[\\/])(?:auth|oauth|token|secret|key|credential|proxy|pinned|claude|codex|gemini|agent|provider|ipc|preload|migrat|store|state|electron-builder|installer)/i
const SMALL_CHANGE_MAX_LINES = 80

export function isHighRiskRepoPath(relPath) {
  if (!relPath) {
    return false
  }
  const normalized = relPath.replace(/\\/g, '/')
  if (/\.css$/i.test(normalized)) {
    return false
  }
  return (
    HIGH_RISK_PATH_RE.test(normalized) ||
    /(?:^|\/)(?:electron-builder\.config\.cjs|package\.json)$/i.test(normalized)
  )
}

export function countChangedLinesForFiles(files, repoRoot = REPO_ROOT) {
  if (!Array.isArray(files) || files.length === 0) {
    return 0
  }
  let total = 0
  for (const rel of files) {
    const abs = path.resolve(repoRoot, rel)
    try {
      const out = execFileSync('git', ['diff', '--numstat', 'HEAD', '--', rel], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 1500
      }).trim()
      if (out) {
        for (const line of out.split(/\r?\n/)) {
          const [add, del] = line.split('\t')
          const a = Number(add)
          const d = Number(del)
          if (Number.isFinite(a)) {
            total += a
          }
          if (Number.isFinite(d)) {
            total += d
          }
        }
        continue
      }
    } catch {
      // fallback for untracked files or non-git temp dir
    }
    try {
      if (fs.existsSync(abs)) {
        const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/).length
        total += lines
      }
    } catch {
      // ignore unreadable file
    }
  }
  return total
}

export function computeRepoFingerprint(repoRoot = REPO_ROOT) {
  try {
    const status = execFileSync('git', ['status', '--porcelain=v1'], {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: 2000
    })
    const diff = execFileSync('git', ['diff', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 2500
    })
    return createHash('sha256').update(`${status}\n---\n${diff}`).digest('hex').slice(0, 16)
  } catch {
    return null
  }
}

export function computeScopedFingerprint(files, repoRoot = REPO_ROOT) {
  if (!Array.isArray(files) || files.length === 0) {
    return computeRepoFingerprint(repoRoot)
  }
  const hash = createHash('sha256')
  const sorted = [...files].sort()
  for (const rel of sorted) {
    const abs = path.resolve(repoRoot, rel)
    hash.update(`FILE:${rel}\n`)
    try {
      if (fs.existsSync(abs)) {
        hash.update(fs.readFileSync(abs))
      } else {
        hash.update('__DELETED__')
      }
    } catch {
      hash.update('__UNREADABLE__')
    }
    hash.update('\n---\n')
  }
  return hash.digest('hex').slice(0, 16)
}

export function isLargeChangeState(conv, changedLines = 0) {
  if (!conv || !conv.dirtyCode) {
    return false
  }
  if (conv.highRiskTouched) {
    return true
  }
  if (!Array.isArray(conv.editedSrcFiles)) {
    return true
  }
  if (conv.editedSrcFiles.length >= 3) {
    return true
  }
  return Number.isFinite(changedLines) && changedLines > SMALL_CHANGE_MAX_LINES
}

export function splitCommandSegments(cmd) {
  return cmd
    .split(/(?:;|&&|\|\||\r?\n)+/)
    .map((segment) => segment.trim())
    .filter(Boolean)
}

export function isReadOnlySearchSegment(segment) {
  return /^\s*(?:rg|git\s+(?:grep|diff|log|status|show)|select-string|findstr|write-output|echo)\b/i.test(
    segment
  )
}

export function extractEditedPaths(toolName, args) {
  if (!args || typeof args !== 'object') {
    return []
  }
  if (toolName === 'edit_file' || toolName === 'write_file') {
    return typeof args.Path === 'string' && args.Path.trim() ? [args.Path.trim()] : []
  }
  if (toolName === 'mcp_agy-dart_fast_apply_edits' && Array.isArray(args.edits)) {
    const cwd = typeof args.cwd === 'string' && args.cwd.trim() ? args.cwd.trim() : REPO_ROOT
    return args.edits
      .map((entry) => (typeof entry?.path === 'string' ? path.resolve(cwd, entry.path) : ''))
      .filter(Boolean)
  }
  return []
}

export function isRelayHandoffPath(targetPath, relayState, repoRoot = REPO_ROOT) {
  if (!targetPath) {
    return false
  }
  const abs = path.resolve(repoRoot, targetPath).toLowerCase()
  const allowed = [relayState?.planPath, relayState?.handoffPath]
    .filter(Boolean)
    .map((p) => path.resolve(repoRoot, p).toLowerCase())
  if (allowed.includes(abs)) {
    return true
  }
  const memDir = path.resolve(repoRoot, '.project-memory').toLowerCase()
  return abs === memDir || abs.startsWith(`${memDir}${path.sep}`)
}

export function isRelayAllowedHardCommand(cmd) {
  return /(?:coco-relay\.mjs\s+(?:handoff|stop|status|stage-done|gate-pass|record-review|merge)|check:coco|compact-memory\.mjs|\bgit\s+(?:status|diff)\b)/i.test(
    cmd
  )
}

export function isCodexDiffReviewCommand(cmd) {
  return (
    /\bcodex\s+exec\b(?=[^\r\n]*--ephemeral)(?![^\r\n]*(?:--help|--version|\s-h(?:\s|$)|\s-V(?:\s|$)))/i.test(
      cmd
    ) &&
    /(?:\breview\b|审阅|审一下|评审|审\s*diff|复审)/i.test(cmd) &&
    /(?:git\s+diff|\bdiff\b|阻塞项|增量复审)/i.test(cmd)
  )
}

export function readState(statePath = STATE_PATH) {
  try {
    if (fs.existsSync(statePath)) {
      const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'))
      if (parsed && typeof parsed === 'object') {
        return parsed
      }
    }
  } catch {
    // Ignore corrupted transient state and start clean.
  }
  return { conversations: {} }
}

export function writeState(state, statePath = STATE_PATH) {
  try {
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8')
  } catch {
    // Fail open on transient FS errors.
  }
}

export function isFormattableRepoTsFile(filePath, repoRoot = REPO_ROOT) {
  if (!/\.(?:ts|tsx)$/i.test(filePath)) {
    return false
  }
  const abs = path.resolve(repoRoot, filePath)
  const rel = path.relative(repoRoot, abs)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return false
  }
  if (/^(?:node_modules|dist|out|\.git|\.agents)[\\/]/i.test(rel)) {
    return false
  }
  return fs.existsSync(abs)
}

export function runOxfmtSingleFile(absPath, repoRoot = REPO_ROOT) {
  const oxfmtBin = path.join(repoRoot, 'node_modules', 'oxfmt', 'bin', 'oxfmt')
  if (!fs.existsSync(oxfmtBin)) {
    return false
  }
  try {
    // 直接通过 Node 进程调用 oxfmt 入口，严格关闭 shell 防止 Windows 路径元字符注入
    execFileSync(process.execPath, [oxfmtBin, absPath], {
      cwd: repoRoot,
      stdio: 'ignore',
      timeout: 10_000,
      shell: false
    })
    return true
  } catch {
    return false
  }
}
