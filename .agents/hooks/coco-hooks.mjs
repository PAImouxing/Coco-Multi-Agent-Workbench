import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const __filename = import.meta.filename
const __dirname = import.meta.dirname
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const STATE_PATH = path.join(__dirname, '.state.json')

const OFFICIAL_ORCA_PATH_RE =
  /(?:[\\/]programs[\\/]orca(?:[\\/]|["'\s]|$)|%appdata%[\\/]orca(?:[\\/]|["'\s]|$)|[\\/]appdata[\\/]roaming[\\/]orca(?:[\\/]|["'\s]|$))/i
const ORCA_PROCESS_MUTATION_RE =
  /^\s*(?:stop-process|taskkill|kill|start-process)\b[^\r\n]*(?:\s|["'])orca(?:\.exe)?(?:\s|["']|$)/i
const GIT_NO_VERIFY_RE = /^\s*git\b[^\r\n]*\s["']?--no-verify["']?(?:\s|$)/i
const COCO_DEV_LAUNCH_RE =
  /^\s*(?:&\s*)?["']?(?:[^"'\s]*[\\/])?(?:electron(?:\.exe)?|coco\.exe)["']?\b[^\r\n]*(?:--dev|out[\\/]main)/i

function splitCommandSegments(cmd) {
  return cmd
    .split(/(?:;|&&|\|\||\r?\n)+/)
    .map((segment) => segment.trim())
    .filter(Boolean)
}

function isReadOnlySearchSegment(segment) {
  return /^\s*(?:rg|git\s+(?:grep|diff|log|status|show)|select-string|findstr|write-output|echo)\b/i.test(
    segment
  )
}

function extractEditedPaths(toolName, args) {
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

export function evaluatePreToolUse(payload) {
  const toolCall = payload?.toolCall ?? {}
  const name = String(toolCall.name ?? '')
  const args = toolCall.args ?? {}

  if (name === 'run_command') {
    const cmd = String(args.CommandLine ?? '')
    if (!cmd.trim()) {
      return { decision: 'allow' }
    }
    for (const segment of splitCommandSegments(cmd)) {
      if (isReadOnlySearchSegment(segment)) {
        continue
      }
      if (OFFICIAL_ORCA_PATH_RE.test(segment) || ORCA_PROCESS_MUTATION_RE.test(segment)) {
        return {
          decision: 'deny',
          reason: 'Coco 红线拦截：禁止访问、修改或启停正式版 Orca 目录及进程。'
        }
      }
      if (GIT_NO_VERIFY_RE.test(segment)) {
        return {
          decision: 'deny',
          reason: 'Coco 红线拦截：禁止使用 git --no-verify 绕过提交前门禁。'
        }
      }
      if (
        COCO_DEV_LAUNCH_RE.test(segment) &&
        (!cmd.includes('--user-data-dir') || !cmd.includes('ORCA_BACKGROUND_LAUNCH=1'))
      ) {
        return {
          decision: 'deny',
          reason:
            'Coco 红线拦截：开发态启动必须携带 --user-data-dir 与 ORCA_BACKGROUND_LAUNCH=1 隔离防抢焦。'
        }
      }
    }
    return { decision: 'allow' }
  }

  for (const targetPath of extractEditedPaths(name, args)) {
    if (OFFICIAL_ORCA_PATH_RE.test(targetPath)) {
      return {
        decision: 'deny',
        reason: `Coco 红线拦截：禁止修改正式版 Orca 路径 (${targetPath})。`
      }
    }
  }
  return { decision: 'allow' }
}

function readState(statePath = STATE_PATH) {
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

function writeState(state, statePath = STATE_PATH) {
  try {
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8')
  } catch {
    // Fail open on transient FS errors.
  }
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

function isFormattableRepoTsFile(filePath, repoRoot = REPO_ROOT) {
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

function runOxfmtSingleFile(absPath, repoRoot = REPO_ROOT) {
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

export function handlePostToolUse(payload, opts = {}) {
  if (payload?.error) {
    return {}
  }
  const repoRoot = opts.repoRoot ?? REPO_ROOT
  const statePath = opts.statePath ?? STATE_PATH
  const getFingerprint = opts.getFingerprint ?? (() => computeRepoFingerprint(repoRoot))
  const formatFile = opts.formatFile ?? ((abs) => runOxfmtSingleFile(abs, repoRoot))

  const convId = String(payload?.conversationId || 'default')
  const toolCall = payload?.toolCall ?? {}
  const name = String(toolCall.name ?? '')
  const args = toolCall.args ?? {}

  const state = readState(statePath)
  const conv = state.conversations[convId] ?? {
    dirtyCode: false,
    lastCheckCocoFp: null,
    lastCodexReviewFp: null
  }

  if (name === 'edit_file' || name === 'write_file' || name === 'mcp_agy-dart_fast_apply_edits') {
    const paths = extractEditedPaths(name, args)
    let touchedCode = false
    for (const p of paths) {
      const abs = path.resolve(repoRoot, p)
      const rel = path.relative(repoRoot, abs)
      if (rel && !rel.startsWith('..') && /^src[\\/]/i.test(rel)) {
        touchedCode = true
      }
      if (isFormattableRepoTsFile(abs, repoRoot)) {
        formatFile(abs)
      }
    }
    if (touchedCode) {
      conv.dirtyCode = true
      conv.lastCheckCocoFp = null
      conv.lastCodexReviewFp = null
      state.conversations[convId] = conv
      writeState(state, statePath)
    }
    return {}
  }

  if (name === 'run_command') {
    const cmd = String(args.CommandLine ?? '')
    const isCheckCoco = /\bcheck:coco\b|coco-silent-gate\.mjs\s+--full/i.test(cmd)
    const isCodexReview =
      /\bcodex\s+exec\b(?=[^\r\n]*--ephemeral)(?![^\r\n]*(?:--help|--version|\s-h(?:\s|$)|\s-V(?:\s|$)))/i.test(
        cmd
      ) &&
      /(?:\breview\b|审阅|审一下|评审|审\s*diff)/i.test(cmd) &&
      /(?:git\s+diff|\bdiff\b)/i.test(cmd)
    if (isCheckCoco || isCodexReview) {
      const fp = getFingerprint()
      if (fp) {
        if (isCheckCoco) {
          conv.lastCheckCocoFp = fp
        }
        if (isCodexReview) {
          conv.lastCodexReviewFp = fp
        }
        state.conversations[convId] = conv
        writeState(state, statePath)
      }
    }
  }
  return {}
}

export function evaluateStop(payload, opts = {}) {
  if (payload?.continuationActive === true) {
    return {}
  }
  if (payload?.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') {
    return {}
  }
  const repoRoot = opts.repoRoot ?? REPO_ROOT
  const statePath = opts.statePath ?? STATE_PATH
  const getFingerprint = opts.getFingerprint ?? (() => computeRepoFingerprint(repoRoot))
  const convId = String(payload?.conversationId || 'default')
  const state = readState(statePath)
  const conv = state.conversations[convId]
  if (!conv || !conv.dirtyCode) {
    return {}
  }

  const currentFp = getFingerprint()
  const missing = []
  if (!currentFp || conv.lastCheckCocoFp !== currentFp) {
    missing.push('全量门禁 `corepack pnpm check:coco`')
  }
  if (!currentFp || conv.lastCodexReviewFp !== currentFp) {
    missing.push('Codex (`gpt-6.3-astra`/`low`) 审阅 `git diff`')
  }

  if (missing.length === 0) {
    conv.dirtyCode = false
    state.conversations[convId] = conv
    writeState(state, statePath)
    return {}
  }

  return {
    decision: 'continue',
    reason: `Coco 收口门禁拦截：本轮修改了源码，当前最新变更指纹尚未完成 ${missing.join(' 与 ')}。请补齐后再收口。`
  }
}

async function main() {
  const mode = process.argv[2]
  let raw = ''
  for await (const chunk of process.stdin) {
    raw += chunk
  }
  let payload = {}
  if (raw.trim()) {
    try {
      payload = JSON.parse(raw)
    } catch {
      payload = {}
    }
  }
  let result = {}
  if (mode === 'pre-tool-use') {
    result = evaluatePreToolUse(payload)
  } else if (mode === 'post-tool-use') {
    result = handlePostToolUse(payload)
  } else if (mode === 'stop') {
    result = evaluateStop(payload)
  }
  process.stdout.write(`${JSON.stringify(result)}\n`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch(() => {
    process.stdout.write('{}\n')
  })
}
