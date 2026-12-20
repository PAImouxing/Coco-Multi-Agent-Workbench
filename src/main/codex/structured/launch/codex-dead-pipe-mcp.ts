import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { escapeTomlBasicString } from '../../configuration/toml/config-toml-syntax'
import {
  parseCodexMcpNamedPipesFromToml,
  type CodexMcpNamedPipeEntry
} from './codex-dead-pipe-mcp-toml'

export {
  parseCodexMcpNamedPipesFromToml,
  type CodexMcpNamedPipeEntry
} from './codex-dead-pipe-mcp-toml'

const ACTIVE_PIPES_TTL_MS = 15_000
const WINDOWS_PIPE_DIR = '\\\\.\\pipe\\'
const BARE_TOML_KEY_RE = /^[A-Za-z0-9_-]+$/

export type CodexDeadPipeMcpOptions = {
  platform?: NodeJS.Platform
  isPipeAvailable?: (pipeName: string) => boolean
  now?: () => number
}

type CachedActivePipes = {
  expiresAt: number
  pipes: ReadonlySet<string>
}

type CachedTomlParse = {
  mtimeMs: number
  size: number
  entries: ReadonlyMap<string, CodexMcpNamedPipeEntry>
}

let cachedActivePipes: CachedActivePipes | null = null
const cachedTomlByPath = new Map<string, CachedTomlParse>()
const MAX_CACHED_TOML_FILES = 16

async function readCachedActiveWindowsPipes(nowMs: number): Promise<ReadonlySet<string> | null> {
  if (cachedActivePipes && cachedActivePipes.expiresAt > nowMs) {
    return cachedActivePipes.pipes
  }
  try {
    const names = await readdir(WINDOWS_PIPE_DIR)
    const pipes = new Set<string>()
    for (const name of names) {
      pipes.add(name.toLowerCase())
    }
    cachedActivePipes = {
      expiresAt: nowMs + ACTIVE_PIPES_TTL_MS,
      pipes
    }
    return pipes
  } catch {
    // Fail open when the pipe namespace cannot be enumerated so healthy MCP servers are never disabled.
    return null
  }
}

async function readCodexConfigNamedPipes(
  codexHomePath: string
): Promise<ReadonlyMap<string, CodexMcpNamedPipeEntry>> {
  const cleanHome = codexHomePath.trim()
  if (!cleanHome) {
    return new Map()
  }
  const configPath = join(cleanHome, 'config.toml')
  try {
    const info = await stat(configPath)
    if (!info.isFile() || info.size === 0) {
      return new Map()
    }
    const cached = cachedTomlByPath.get(configPath)
    if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) {
      return cached.entries
    }
    const content = await readFile(configPath, 'utf8')
    const entries = parseCodexMcpNamedPipesFromToml(content)
    if (cachedTomlByPath.size >= MAX_CACHED_TOML_FILES) {
      const oldest = cachedTomlByPath.keys().next().value
      if (oldest !== undefined) {
        cachedTomlByPath.delete(oldest)
      }
    }
    cachedTomlByPath.set(configPath, { mtimeMs: info.mtimeMs, size: info.size, entries })
    return entries
  } catch {
    return new Map()
  }
}

function formatMcpServerDisableOverride(serverName: string): string {
  const keySegment = BARE_TOML_KEY_RE.test(serverName)
    ? serverName
    : `"${escapeTomlBasicString(serverName)}"`
  return `mcp_servers.${keySegment}.enabled=false`
}

/** Generates per-process `-c mcp_servers.<name>.enabled=false` overrides for offline Windows named-pipe MCP servers. */
export async function codexDeadPipeMcpOffArgs(
  codexHomePath: string,
  options?: CodexDeadPipeMcpOptions
): Promise<string[]> {
  if ((options?.platform ?? process.platform) !== 'win32') {
    return []
  }
  const entries = await readCodexConfigNamedPipes(codexHomePath)
  if (entries.size === 0) {
    return []
  }

  let checkPipe: ((pipeName: string) => boolean) | null = options?.isPipeAvailable ?? null
  if (!checkPipe) {
    const activePipes = await readCachedActiveWindowsPipes((options?.now ?? Date.now)())
    if (!activePipes) {
      return []
    }
    checkPipe = (pipeName) => activePipes.has(pipeName.toLowerCase())
  }

  const args: string[] = []
  for (const [serverName, entry] of entries.entries()) {
    if (entry.explicitlyDisabled || entry.pipeNames.length === 0) {
      continue
    }
    const anyLive = entry.pipeNames.some((pipeName) => {
      try {
        return checkPipe(pipeName)
      } catch {
        return true
      }
    })
    if (!anyLive) {
      args.push('-c', formatMcpServerDisableOverride(serverName))
    }
  }
  return args
}

/** Invalidates the cached Windows active-pipe snapshot immediately (e.g., on connection/startup failure). */
export function invalidateCodexDeadPipeMcpCache(): void {
  cachedActivePipes = null
}

/** Clears in-memory active pipe & config.toml parse caches (used by tests). */
export function clearCodexDeadPipeMcpCache(): void {
  cachedActivePipes = null
  cachedTomlByPath.clear()
}
