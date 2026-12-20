import {
  parseTomlKeyPath,
  parseTomlTableHeaderPath
} from '../../configuration/toml/config-toml-key-path'
import {
  createTomlLineScanState,
  getTomlTableHeader,
  isTomlStructuralLine,
  updateTomlLineScanState,
  type TomlLineScanState
} from '../../configuration/toml/config-toml-line-scan'
import { unescapeTomlBasicString } from '../../configuration/toml/config-toml-syntax'

const WINDOWS_NAMED_PIPE_RE = /(?:\\\\\.\\pipe\\|\/\/\.\/pipe\/)([^\\/"'\s,;}\]]+)/gi
const INLINE_ENABLED_RE = /(?:^|[{,\s])enabled\s*=\s*(true|false)\b/

export type CodexMcpNamedPipeEntry = {
  explicitlyDisabled: boolean
  pipeNames: readonly string[]
}

function extractTomlStringValues(rhs: string): string[] {
  const values: string[] = []
  let index = 0
  while (index < rhs.length) {
    const ch = rhs[index]
    if (ch === '#') {
      break
    }
    if (rhs.startsWith('"""', index)) {
      const end = rhs.indexOf('"""', index + 3)
      const slice = end === -1 ? rhs.slice(index + 3) : rhs.slice(index + 3, end)
      values.push(unescapeTomlBasicString(slice))
      index = end === -1 ? rhs.length : end + 3
      continue
    }
    if (rhs.startsWith("'''", index)) {
      const end = rhs.indexOf("'''", index + 3)
      const slice = end === -1 ? rhs.slice(index + 3) : rhs.slice(index + 3, end)
      values.push(slice)
      index = end === -1 ? rhs.length : end + 3
      continue
    }
    if (ch === '"') {
      let cursor = index + 1
      let raw = ''
      while (cursor < rhs.length) {
        const current = rhs[cursor]!
        if (current === '\\' && cursor + 1 < rhs.length) {
          raw += current + rhs[cursor + 1]!
          cursor += 2
          continue
        }
        if (current === '"') {
          cursor += 1
          break
        }
        raw += current
        cursor += 1
      }
      values.push(unescapeTomlBasicString(raw))
      index = cursor
      continue
    }
    if (ch === "'") {
      const end = rhs.indexOf("'", index + 1)
      const slice = end === -1 ? rhs.slice(index + 1) : rhs.slice(index + 1, end)
      values.push(slice)
      index = end === -1 ? rhs.length : end + 1
      continue
    }
    index += 1
  }
  return values
}

function collectPipeNamesFromText(text: string, target: Set<string>): void {
  WINDOWS_NAMED_PIPE_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = WINDOWS_NAMED_PIPE_RE.exec(text)) !== null) {
    const pipeName = match[1]?.trim()
    if (pipeName) {
      target.add(pipeName)
    }
  }
}

function stripUnquotedTomlComment(rhs: string): string {
  let quote: '"' | "'" | null = null
  for (let i = 0; i < rhs.length; i += 1) {
    const ch = rhs[i]
    if (quote === '"' && ch === '\\' && i + 1 < rhs.length) {
      i += 1
      continue
    }
    if (quote && ch === quote) {
      quote = null
      continue
    }
    if (!quote && (ch === '"' || ch === "'")) {
      quote = ch
      continue
    }
    if (!quote && ch === '#') {
      return rhs.slice(0, i).trim()
    }
  }
  return rhs.trim()
}

function collectMultilineStringPipeNames(
  line: string,
  state: TomlLineScanState,
  target: Set<string>
): void {
  const delimiter = state.basic ? '"""' : "'''"
  const closeIdx = line.indexOf(delimiter)
  if (closeIdx === -1) {
    collectPipeNamesFromText(state.basic ? unescapeTomlBasicString(line) : line, target)
    return
  }
  const beforeClose = line.slice(0, closeIdx)
  collectPipeNamesFromText(state.basic ? unescapeTomlBasicString(beforeClose) : beforeClose, target)
  let afterClose = closeIdx + delimiter.length
  while (line[afterClose] === delimiter[0] && afterClose < closeIdx + 5) {
    afterClose += 1
  }
  for (const value of extractTomlStringValues(line.slice(afterClose))) {
    collectPipeNamesFromText(value, target)
  }
}

/**
 * Pure read-only parser for Codex `config.toml` that extracts Windows named-pipe references
 * per `[mcp_servers.<name>]` entry without touching disk or mutating user configuration.
 */
export function parseCodexMcpNamedPipesFromToml(
  content: string
): ReadonlyMap<string, CodexMcpNamedPipeEntry> {
  const servers = new Map<string, { explicitlyDisabled: boolean; pipeNames: Set<string> }>()
  const ensureServer = (name: string) => {
    let entry = servers.get(name)
    if (!entry) {
      entry = { explicitlyDisabled: false, pipeNames: new Set<string>() }
      servers.set(name, entry)
    }
    return entry
  }

  let tablePath: string[] | null = []
  let multilineServerName: string | null = null
  let state = createTomlLineScanState()

  for (const rawLine of content.split('\n')) {
    const line = rawLine.replace(/\r$/, '')
    if (isTomlStructuralLine(state)) {
      multilineServerName = null
      const header = getTomlTableHeader(line)
      if (header) {
        tablePath = parseTomlTableHeaderPath(header)?.segments ?? null
      } else {
        const key = parseTomlKeyPath(line)
        if (tablePath && key && line[key.end] === '=') {
          const path = [...tablePath, ...key.segments]
          if (path[0] === 'mcp_servers' && path[1]) {
            const serverName = path[1]
            const rhs = line.slice(key.end + 1)
            const entry = ensureServer(serverName)
            multilineServerName = serverName

            if (path.length === 3 && path[2] === 'enabled') {
              const scalar = stripUnquotedTomlComment(rhs)
              if (scalar === 'false') {
                entry.explicitlyDisabled = true
              } else if (scalar === 'true') {
                entry.explicitlyDisabled = false
              }
            } else if (path.length === 2) {
              const inlineEnabled = INLINE_ENABLED_RE.exec(stripUnquotedTomlComment(rhs))
              if (inlineEnabled?.[1] === 'false') {
                entry.explicitlyDisabled = true
              } else if (inlineEnabled?.[1] === 'true') {
                entry.explicitlyDisabled = false
              }
            }

            for (const value of extractTomlStringValues(rhs)) {
              collectPipeNamesFromText(value, entry.pipeNames)
            }
          }
        }
      }
    } else if (multilineServerName) {
      const entry = ensureServer(multilineServerName)
      if (state.basic || state.literal) {
        collectMultilineStringPipeNames(line, state, entry.pipeNames)
      } else {
        // Why: multiline array continuations must honor TOML `#` comments and only inspect active string literals.
        for (const value of extractTomlStringValues(line)) {
          collectPipeNamesFromText(value, entry.pipeNames)
        }
      }
    }
    state = updateTomlLineScanState(state, line)
  }

  const result = new Map<string, CodexMcpNamedPipeEntry>()
  for (const [name, entry] of servers.entries()) {
    if (entry.pipeNames.size > 0 || entry.explicitlyDisabled) {
      result.set(name, {
        explicitlyDisabled: entry.explicitlyDisabled,
        pipeNames: [...entry.pipeNames]
      })
    }
  }
  return result
}
