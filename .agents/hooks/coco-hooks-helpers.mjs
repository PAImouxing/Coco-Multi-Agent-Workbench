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
  return /(?:coco-relay\.mjs\s+(?:handoff|stop|status|stage-done|gate-pass|record-review|merge|subagents)|compact-memory\.mjs|\bgit\s+(?:status|diff)\b)/i.test(
    cmd
  )
}

export function isRelayWrapUpCommand(cmd) {
  if (!cmd || !cmd.trim()) {
    return false
  }
  if (/\b(?:build:win|electron-builder|codex\s+exec)\b/i.test(cmd)) {
    return false
  }
  if (isRelayAllowedHardCommand(cmd)) {
    return true
  }
  return /(?:check:coco|gate:coco|coco-silent-gate\.mjs|\bvitest\b|\bpnpm\s+(?:run\s+)?(?:test|typecheck|tc(?::(?:node|web|cli))?)\b|\bnode\s+--test\b|\boxfmt\b|\boxlint\b)/i.test(
    cmd
  )
}

export function isRelayInspectionImagePath(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') {
    return false
  }
  return /\.(?:png|jpe?g|webp|gif)$/i.test(targetPath.trim())
}

export function normalizeTrackedFilePath(targetPath, activeWorkDir, repoRoot = REPO_ROOT) {
  if (!targetPath || typeof targetPath !== 'string') {
    return ''
  }
  const abs = path.resolve(activeWorkDir || repoRoot, targetPath)
  return abs.toLowerCase()
}

export function isEditedInCurrentWindow(targetPath, conv, activeWorkDir, repoRoot = REPO_ROOT) {
  if (!targetPath || !conv) {
    return false
  }
  const targetNorm = normalizeTrackedFilePath(targetPath, activeWorkDir, repoRoot)
  if (!targetNorm) {
    return false
  }
  const tracked = [
    ...(Array.isArray(conv.editedAllFiles) ? conv.editedAllFiles : []),
    ...(Array.isArray(conv.editedSrcFiles) ? conv.editedSrcFiles : [])
  ]
  for (const item of tracked) {
    const absA = normalizeTrackedFilePath(item, activeWorkDir, repoRoot)
    const absB = normalizeTrackedFilePath(item, repoRoot, repoRoot)
    if (targetNorm === absA || targetNorm === absB) {
      return true
    }
  }
  return false
}

export function extractMcpToolInfo(toolName, args) {
  if (toolName === 'call_mcp_tool') {
    const server = String(args?.ServerName ?? '')
      .trim()
      .toLowerCase()
    const tool = String(args?.ToolName ?? '')
      .trim()
      .toLowerCase()
    const mcpArgs = args?.Arguments && typeof args.Arguments === 'object' ? args.Arguments : {}
    return { isMcp: true, server, tool, mcpArgs }
  }
  const m = String(toolName || '').match(/^mcp_([^_]+)_(.+)$/i)
  if (m) {
    return {
      isMcp: true,
      server: m[1].toLowerCase(),
      tool: m[2].toLowerCase(),
      mcpArgs: args && typeof args === 'object' ? args : {}
    }
  }
  return { isMcp: false, server: '', tool: '', mcpArgs: {} }
}

export function isDesktopNewTaskCall(toolName, args) {
  const info = extractMcpToolInfo(toolName, args)
  return info.server === 'geminidock-win' && (info.tool === 'dispatch' || info.tool === 'followup')
}

export function isDesktopControlOrReadCall(toolName, args) {
  const info = extractMcpToolInfo(toolName, args)
  return (
    info.server === 'geminidock-win' &&
    ['status', 'approve', 'cancel', 'check', 'list_chats', 'read_chat'].includes(info.tool)
  )
}

function extractPayloadOutputText(payload) {
  const candidates = [payload?.result, payload?.output, payload?.response, payload?.toolResult]
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) {
      return c
    }
    if (c && typeof c === 'object') {
      try {
        return JSON.stringify(c)
      } catch {
        // ignore serialization error
      }
    }
  }
  return ''
}

export function trackBackgroundToolsOnPostUse(toolName, args, payload, convId, relayState) {
  let changed = false
  const text = extractPayloadOutputText(payload)

  if (toolName === 'invoke_subagent') {
    const match = text.match(/"conversationId"\s*:\s*"([0-9a-f-]{36})"/i)
    const subId = match?.[1]
    if (subId) {
      const list = Array.isArray(relayState.activeSubagents) ? [...relayState.activeSubagents] : []
      if (!list.some((item) => item?.conversationId === subId)) {
        list.push({
          conversationId: subId,
          role: typeof args?.Role === 'string' ? args.Role.trim() : null,
          typeName: typeof args?.TypeName === 'string' ? args.TypeName.trim() : null,
          parentConversationId: convId !== 'default' ? convId : null,
          launchedAt: new Date().toISOString()
        })
        relayState.activeSubagents = list
        changed = true
      }
    }
    return changed
  }

  if (toolName === 'manage_subagents') {
    const action = String(args?.Action ?? '').toLowerCase()
    const list = Array.isArray(relayState.activeSubagents) ? relayState.activeSubagents : []
    if (action === 'kill_all' && list.length > 0) {
      relayState.activeSubagents = list.filter(
        (item) => item?.parentConversationId && item.parentConversationId !== convId
      )
      return true
    }
    if (
      action === 'kill' &&
      Array.isArray(args?.ConversationIds) &&
      args.ConversationIds.length > 0
    ) {
      const killSet = new Set(args.ConversationIds.map(String))
      const next = list.filter((item) => !killSet.has(String(item?.conversationId ?? '')))
      if (next.length !== list.length) {
        relayState.activeSubagents = next
        return true
      }
    }
    return false
  }

  const mcp = extractMcpToolInfo(toolName, args)
  if (mcp.server === 'geminidock-win') {
    const tasks = Array.isArray(relayState.activeDesktopTasks)
      ? [...relayState.activeDesktopTasks]
      : []
    if (mcp.tool === 'dispatch') {
      const idMatch =
        text.match(/"task_id"\s*:\s*"([^"]+)"/i) || text.match(/\btask_id[=:]\s*([a-zA-Z0-9._-]+)/i)
      const taskId = idMatch?.[1]
      if (taskId && !tasks.some((t) => t?.taskId === taskId)) {
        tasks.push({
          taskId,
          dir: typeof mcp.mcpArgs?.dir === 'string' ? mcp.mcpArgs.dir : null,
          summary:
            typeof mcp.mcpArgs?.brief_text === 'string'
              ? mcp.mcpArgs.brief_text.replace(/\s+/g, ' ').trim().slice(0, 120)
              : null,
          dispatchedAt: new Date().toISOString()
        })
        relayState.activeDesktopTasks = tasks
        changed = true
      }
    } else if (mcp.tool === 'cancel') {
      const targetId = typeof mcp.mcpArgs?.task_id === 'string' ? mcp.mcpArgs.task_id : ''
      if (targetId) {
        const next = tasks.filter((t) => t?.taskId !== targetId)
        if (next.length !== tasks.length) {
          relayState.activeDesktopTasks = next
          changed = true
        }
      }
    } else if (mcp.tool === 'status') {
      const targetId = typeof mcp.mcpArgs?.task_id === 'string' ? mcp.mcpArgs.task_id : ''
      const isTerminal =
        /"(?:status|state)"\s*:\s*"(?:done|completed|failed|cancelled|canceled|timeout|error|succeeded)"/i.test(
          text
        ) || /"done"\s*:\s*true/i.test(text)
      if (targetId && isTerminal) {
        const next = tasks.filter((t) => t?.taskId !== targetId)
        if (next.length !== tasks.length) {
          relayState.activeDesktopTasks = next
          changed = true
        }
      }
    }
  }
  return changed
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

const MAX_RETAINED_CONVERSATIONS = 20

export function pruneStateConversations(state, maxEntries = MAX_RETAINED_CONVERSATIONS) {
  if (!state?.conversations || typeof state.conversations !== 'object') {
    return state
  }
  const entries = Object.entries(state.conversations)
  if (entries.length <= maxEntries) {
    return state
  }
  const sorted = entries.sort((a, b) => {
    const ta = Date.parse(a[1]?.updatedAt || '') || 0
    const tb = Date.parse(b[1]?.updatedAt || '') || 0
    return tb - ta
  })
  return {
    ...state,
    conversations: Object.fromEntries(sorted.slice(0, maxEntries))
  }
}

export function writeState(state, statePath = STATE_PATH) {
  try {
    const pruned = pruneStateConversations(state)
    fs.writeFileSync(statePath, JSON.stringify(pruned, null, 2), 'utf8')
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
