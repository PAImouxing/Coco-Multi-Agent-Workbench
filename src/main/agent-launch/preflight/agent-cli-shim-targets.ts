import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, resolve } from 'node:path'

const MAX_SHIM_BYTES = 32 * 1024
const MAX_SHIM_DEPTH = 3
const WINDOWS_SHIM_EXT_RE = /\.(?:cmd|bat|ps1)$/i
export const SHIM_TARGET_EXT_RE = /\.(?:js|mjs|cjs|exe|com|cmd|bat|ps1)$/i
const WINDOWS_ABSOLUTE_RE = /^[a-zA-Z]:[\\/]/
const CMD_DP0_PREFIX_RE = /^(?:%~dp0|%dp0%)[\\/]*/i
const PS1_ROOT_PREFIX_RE = /^\$\{?PSScriptRoot\}?[\\/]*/i
const PS1_BASEDIR_PREFIX_RE = /^\$basedir[\\/]*/i
const PS1_BASEDIR_DEF_RE =
  /\$basedir\s*=\s*(?:\$\{?PSScriptRoot\}?|Split-Path\s+\$MyInvocation\.MyCommand\.Definition\s+-Parent)/i
const UNSAFE_CMD_CHARS_RE = /[%!<>|&^"]/
export const KNOWN_SCRIPT_INTERPRETER_RE =
  /^(?:node|nodejs|bun|deno|python\d*(?:\.\d+)?|py|ruby|perl|sh|bash|zsh|pwsh|powershell|cmd|tsx|ts-node)$/i

export function isKnownScriptInterpreterName(filePath: string): boolean {
  const name = basename(filePath)
    .replace(/\.(?:exe|com)$/i, '')
    .toLowerCase()
  return KNOWN_SCRIPT_INTERPRETER_RE.test(name)
}

function looksLikeDynamicTargetToken(rawToken: string, isPs1: boolean): boolean {
  const token = rawToken.trim()
  if (!token || !SHIM_TARGET_EXT_RE.test(token)) {
    return false
  }
  return isPs1 ? token.includes('$') : /[%!]/.test(token)
}

export function isWindowsShimPath(filePath: string): boolean {
  return WINDOWS_SHIM_EXT_RE.test(filePath)
}

export function isAbsoluteAnyPlatform(filePath: string): boolean {
  return isAbsolute(filePath) || WINDOWS_ABSOLUTE_RE.test(filePath)
}

function expandShimCandidate(
  rawToken: string,
  shimDir: string,
  isPs1: boolean,
  hasPs1Basedir: boolean
): string | null {
  const token = rawToken.trim()
  if (!token) {
    return null
  }
  if (isPs1) {
    let rest: string | null = null
    if (PS1_ROOT_PREFIX_RE.test(token)) {
      rest = token.replace(PS1_ROOT_PREFIX_RE, '')
    } else if (hasPs1Basedir && PS1_BASEDIR_PREFIX_RE.test(token)) {
      rest = token.replace(PS1_BASEDIR_PREFIX_RE, '')
    }
    if (rest !== null) {
      if (!rest || rest.includes('$') || !SHIM_TARGET_EXT_RE.test(rest)) {
        return null
      }
      return resolve(shimDir, rest.replace(/\\/g, '/'))
    }
    if (isAbsoluteAnyPlatform(token) && !token.includes('$') && SHIM_TARGET_EXT_RE.test(token)) {
      return token
    }
    return null
  }

  if (CMD_DP0_PREFIX_RE.test(token)) {
    const rest = token.replace(CMD_DP0_PREFIX_RE, '')
    if (!rest || UNSAFE_CMD_CHARS_RE.test(rest) || !SHIM_TARGET_EXT_RE.test(rest)) {
      return null
    }
    return resolve(shimDir, rest.replace(/\\/g, '/'))
  }
  if (
    isAbsoluteAnyPlatform(token) &&
    !UNSAFE_CMD_CHARS_RE.test(token) &&
    SHIM_TARGET_EXT_RE.test(token)
  ) {
    return token
  }
  return null
}

function extractShimCandidatePaths(shimPath: string, contents: string): string[] | null {
  const shimDir = dirname(shimPath)
  const isPs1 = /\.ps1$/i.test(shimPath)
  const hasPs1Basedir = isPs1 && PS1_BASEDIR_DEF_RE.test(contents)
  const candidates = new Set<string>()
  const addCandidate = (resolvedPath: string | null): void => {
    if (resolvedPath && resolvedPath.toLowerCase() !== shimPath.toLowerCase()) {
      candidates.add(resolvedPath)
    }
  }

  // Strip comment lines so comments never trigger false dynamic-target failures.
  const activeLines = contents
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim()
      if (!trimmed) {
        return false
      }
      if (isPs1) {
        return !trimmed.startsWith('#')
      }
      return !/^(?:@?rem\b|::)/i.test(trimmed)
    })
    .join('\n')

  if (isPs1) {
    const joinPathRe = /Join-Path\s+(?:\$\{?PSScriptRoot\}?|\$basedir)\s+["']([^"'\r\n]+)["']/gi
    for (const match of activeLines.matchAll(joinPathRe)) {
      const relative = match[1]?.trim()
      if (relative) {
        if (relative.includes('$') && SHIM_TARGET_EXT_RE.test(relative)) {
          return null
        }
        if (!relative.includes('$') && SHIM_TARGET_EXT_RE.test(relative)) {
          addCandidate(resolve(shimDir, relative.replace(/\\/g, '/')))
        }
      }
    }
  }

  const quotedRe = /"([^"\r\n]+)"|'([^'\r\n]+)'/g
  for (const match of activeLines.matchAll(quotedRe)) {
    const raw = match[1] ?? match[2]
    if (raw) {
      // Handle Windows `SET "_prog=%dp0%\node.exe"` assignments by inspecting the RHS value.
      const assignmentMatch = !isPs1 ? /^[A-Za-z_][A-Za-z0-9_]*=(.+)$/.exec(raw.trim()) : null
      const candidateRaw = assignmentMatch ? assignmentMatch[1]! : raw
      const expanded = expandShimCandidate(candidateRaw, shimDir, isPs1, hasPs1Basedir)
      if (expanded === null && looksLikeDynamicTargetToken(candidateRaw, isPs1)) {
        return null
      }
      addCandidate(expanded)
    }
  }

  const unquotedRe = /(?:%~dp0|%dp0%|\$\{?PSScriptRoot\}?|\$basedir)[^\s"'`;&|<>()]+/gi
  for (const match of activeLines.matchAll(unquotedRe)) {
    const expanded = expandShimCandidate(match[0], shimDir, isPs1, hasPs1Basedir)
    if (expanded === null && looksLikeDynamicTargetToken(match[0], isPs1)) {
      return null
    }
    addCandidate(expanded)
  }

  // Also reject unquoted dynamic target tokens like %APP_HOME%\cli.js or $env:APP_HOME\cli.js.
  const strippedQuotes = activeLines.replace(quotedRe, ' ')
  const dynamicUnquotedRe = isPs1
    ? /\$[^\s"'`;&|<>()]+\.(?:js|mjs|cjs|exe|com|cmd|bat|ps1)\b/gi
    : /[%!][^\s"'`;&|<>()]+\.(?:js|mjs|cjs|exe|com|cmd|bat|ps1)\b/gi
  for (const match of strippedQuotes.matchAll(dynamicUnquotedRe)) {
    if (expandShimCandidate(match[0], shimDir, isPs1, hasPs1Basedir) === null) {
      return null
    }
  }

  return [...candidates]
}

/**
 * Penetrates Windows .cmd/.bat/.ps1 shims to discover every real target file on disk.
 * Returns null whenever any primary target is missing or cannot be statically proven (fail-closed).
 */
export async function resolveWindowsShimTargets(
  shimPath: string,
  depth = 0,
  visited = new Set<string>()
): Promise<string[] | null> {
  if (depth > MAX_SHIM_DEPTH) {
    return null
  }
  const normalizedKey = shimPath.toLowerCase()
  if (visited.has(normalizedKey)) {
    return null
  }
  visited.add(normalizedKey)

  let contents: string
  try {
    const info = await stat(shimPath)
    if (!info.isFile() || info.size > MAX_SHIM_BYTES) {
      return null
    }
    contents = await readFile(shimPath, 'utf8')
  } catch {
    return null
  }

  const candidates = extractShimCandidatePaths(shimPath, contents)
  if (candidates === null || candidates.length === 0) {
    return null
  }

  const verifiedTargets: string[] = []
  for (const candidate of candidates) {
    const isOptionalBundledNode = basename(candidate).toLowerCase() === 'node.exe'
    try {
      const info = await stat(candidate)
      if (!info.isFile()) {
        if (!isOptionalBundledNode) {
          return null
        }
        continue
      }
      verifiedTargets.push(candidate)
      if (isWindowsShimPath(candidate)) {
        const nested = await resolveWindowsShimTargets(candidate, depth + 1, visited)
        if (nested === null) {
          return null
        }
        verifiedTargets.push(...nested)
      }
    } catch {
      // npm/pnpm shims probe an optional sibling node.exe via IF EXIST; missing primary targets fail closed.
      if (!isOptionalBundledNode) {
        return null
      }
    }
  }

  // Fail closed when a shim only resolved interpreter binaries (e.g. node.exe) with no real script target.
  const hasNonInterpreterTarget = verifiedTargets.some(
    (target) => !isKnownScriptInterpreterName(target)
  )
  return hasNonInterpreterTarget ? verifiedTargets : null
}
