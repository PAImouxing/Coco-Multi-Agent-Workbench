import type { Dirent } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import {
  PARENT_AGENT_SESSION_STAMP_ENV_KEYS,
  stripInheritedAgentSessionEnv
} from '../../shared/agent-launch/startup/parent-agent-session-env'
import { decodeWindowsShellOutput } from '../windows/windows-shell-output-decoding'

/** 注入流水线子进程的防递归哨兵变量，避免子 CLI 再次调起 Coco 流水线 */
export const COCO_PIPELINE_ACTIVE_ENV = 'COCO_PIPELINE_ACTIVE'

const COCO_EXTRA_HOST_SESSION_VARS = [
  'ANTIGRAVITY_AGENT',
  'ANTIGRAVITY_CONVERSATION_ID',
  'CODEX_SANDBOX'
] as const

const COCO_EXTRA_HOST_SESSION_KEY_SET = new Set<string>(COCO_EXTRA_HOST_SESSION_VARS)

/** 拉起子 CLI 前必须清洗的父会话环境变量，防止触发嵌套会话/沙箱冲突 */
export const PIPELINE_HOST_SESSION_VARS: readonly string[] = Array.from(
  new Set<string>([...PARENT_AGENT_SESSION_STAMP_ENV_KEYS, ...COCO_EXTRA_HOST_SESSION_VARS])
)

const AUTH_ERROR_PATTERN =
  /401|403|unauthorized|invalid api key|not logged in|login required|sign.?in|未登录|请先登录|登录/i

const CLI_LOGIN_HINTS: Readonly<Record<string, string>> = {
  claude: 'claude auth login',
  codex: 'codex login',
  kimi: 'kimi login',
  minimax: 'mcode login',
  grok: 'grok login',
  zcode: 'zcode login'
}

const FINGERPRINT_SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '.coco-runs',
  '.coco-dev-profile',
  '.vscode',
  '.idea',
  'coverage',
  'dist',
  'out',
  'build',
  '.next',
  '.venv',
  '__pycache__',
  'target'
])

const MAX_FINGERPRINT_FILES = 2_000

export type WorkspaceFingerprint = Map<string, string>

export function sanitizePipelineChildEnv(
  baseEnv: NodeJS.ProcessEnv = process.env,
  extraEnv?: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform
): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = { ...baseEnv }
  // Why: Reuse shared upstream session-stamp stripping (with win32 case folding) before removing Coco-specific keys.
  stripInheritedAgentSessionEnv(next, { platform })
  for (const key of Object.keys(next)) {
    const normalized = platform === 'win32' ? key.toUpperCase() : key
    if (COCO_EXTRA_HOST_SESSION_KEY_SET.has(normalized)) {
      delete next[key]
    }
  }
  if (extraEnv) {
    for (const [key, value] of Object.entries(extraEnv)) {
      if (value === undefined) {
        delete next[key]
      } else {
        next[key] = value
      }
    }
  }
  next[COCO_PIPELINE_ACTIVE_ENV] = '1'
  return next
}

export function decodeBoundedWindowsOutput(
  bytes: Buffer | undefined,
  truncated: boolean | undefined,
  maxChars?: number
): string {
  if (!bytes || bytes.length === 0) {
    return ''
  }
  // Why: Tail truncation can slice in the middle of a multi-byte UTF-8 sequence; drop leading continuation bytes.
  let start = 0
  while (truncated && start < 3 && start < bytes.length && (bytes[start] & 0xc0) === 0x80) {
    start += 1
  }
  const text = decodeWindowsShellOutput(bytes.subarray(start))
  if (maxChars !== undefined && text.length > maxChars) {
    return maxChars <= 0 ? '' : text.slice(-maxChars)
  }
  return text
}

export function isAuthBlockedErrorText(text: string): boolean {
  return AUTH_ERROR_PATTERN.test(text)
}

export function formatCliAuthBlockedMessage(cliId: string, detail?: string): string {
  const loginCmd = CLI_LOGIN_HINTS[cliId]
  const suffix = loginCmd
    ? `请在终端运行「${loginCmd}」完成登录后重试。`
    : '请先完成对应 CLI 登录或检查 API Key 配置。'
  const cleanDetail = detail?.trim()
  return cleanDetail
    ? `本机 CLI 鉴权未通过（${cleanDetail.slice(0, 160)}），${suffix}`
    : `本机 CLI 鉴权未通过，${suffix}`
}

export async function captureWorkspaceFingerprint(
  rootDir: string,
  maxFiles = MAX_FINGERPRINT_FILES
): Promise<WorkspaceFingerprint> {
  const result: WorkspaceFingerprint = new Map()
  const walk = async (currentDir: string): Promise<void> => {
    if (result.size >= maxFiles) {
      return
    }
    let entries: Dirent[]
    try {
      entries = await readdir(currentDir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (result.size >= maxFiles) {
        return
      }
      if (FINGERPRINT_SKIP_DIRS.has(entry.name)) {
        continue
      }
      const fullPath = join(currentDir, entry.name)
      let stat: Awaited<ReturnType<typeof lstat>>
      try {
        stat = await lstat(fullPath)
      } catch {
        continue
      }
      if (stat.isSymbolicLink()) {
        continue
      }
      if (stat.isDirectory()) {
        await walk(fullPath)
      } else if (stat.isFile()) {
        const rel = relative(rootDir, fullPath).split(sep).join('/')
        result.set(rel, `${stat.size}:${Math.trunc(stat.mtimeMs)}`)
      }
    }
  }
  await walk(rootDir)
  return result
}

export async function detectReadOnlyWorkspaceMutations(
  rootDir: string,
  before: WorkspaceFingerprint,
  maxFiles = MAX_FINGERPRINT_FILES
): Promise<string[]> {
  const after = await captureWorkspaceFingerprint(rootDir, maxFiles)
  const mutated: string[] = []
  for (const [relPath, sig] of after) {
    if (before.get(relPath) !== sig) {
      mutated.push(relPath)
    }
  }
  for (const relPath of before.keys()) {
    if (!after.has(relPath)) {
      mutated.push(relPath)
    }
  }
  return mutated.sort()
}
