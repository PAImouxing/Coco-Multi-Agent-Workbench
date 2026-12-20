import { createHash } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { isRunnableCommandAsync } from '../../../shared/shell/command-resolution/cli-fs-reads'
import {
  getExecutableNames,
  normalizePathEntry
} from '../../../shared/shell/command-resolution/node-cli-command-resolution'
import { agentModelCatalogScriptEntry } from '../../native-chat/agent-model-catalog/agent-model-catalog-script-entry'
import {
  isAbsoluteAnyPlatform,
  isKnownScriptInterpreterName,
  isWindowsShimPath,
  resolveWindowsShimTargets,
  SHIM_TARGET_EXT_RE
} from './agent-cli-shim-targets'

const MAX_CACHE_ENTRIES = 256
const RESOLVED_TARGETS_TTL_MS = 60_000

export type CliBinaryFingerprint = {
  commandKey: string
  fingerprint: string
  resolvedTargets: readonly string[]
}

export type ResolveCliBinaryFingerprintInput = {
  program: string
  prefixArgs?: readonly string[]
  cwd?: string
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
}

type CachedResolvedTargetsEntry = {
  commandKey: string
  resolvedTargets: readonly string[]
  expiresAt: number
}

const resolvedTargetsCache = new Map<string, CachedResolvedTargetsEntry>()

function makeResolutionCacheKey(input: {
  platform: NodeJS.Platform
  cwd: string
  program: string
  prefixArgs: readonly string[]
  pathEnv: string
}): string {
  const normalizedCwd = input.platform === 'win32' ? input.cwd.toLowerCase() : input.cwd
  const normalizedProgram = input.platform === 'win32' ? input.program.toLowerCase() : input.program
  return JSON.stringify([
    input.platform,
    normalizedCwd,
    normalizedProgram,
    input.prefixArgs,
    input.pathEnv
  ])
}

function makeCommandKey(
  executablePath: string,
  prefixArgs: readonly string[],
  platform: NodeJS.Platform
): string {
  const normalizedExecutable = platform === 'win32' ? executablePath.toLowerCase() : executablePath
  return JSON.stringify([normalizedExecutable, ...prefixArgs])
}

export function evictOldestIfFull<K, V>(map: Map<K, V>, maxEntries: number): void {
  while (map.size >= maxEntries) {
    const oldest = map.keys().next().value
    if (oldest === undefined) {
      break
    }
    map.delete(oldest)
  }
}

async function resolveExecutablePath(input: {
  program: string
  cwd?: string
  env: NodeJS.ProcessEnv
  platform: NodeJS.Platform
}): Promise<string | null> {
  const rawProgram = input.program.trim()
  if (!rawProgram) {
    return null
  }
  const baseCwd = input.cwd ?? process.cwd()
  if (isAbsoluteAnyPlatform(rawProgram) || /[\\/]/.test(rawProgram)) {
    const direct = resolve(baseCwd, rawProgram)
    if (await isRunnableCommandAsync(input.platform, direct)) {
      return direct
    }
    if (input.platform === 'win32' && !SHIM_TARGET_EXT_RE.test(direct)) {
      for (const name of getExecutableNames(input.platform, direct)) {
        if (name !== direct && (await isRunnableCommandAsync(input.platform, name))) {
          return name
        }
      }
    }
    return null
  }

  const pathEnv = input.env.PATH ?? input.env.Path ?? ''
  if (!pathEnv) {
    return null
  }
  const pathDelimiter = input.platform === 'win32' ? ';' : ':'
  const executableNames = getExecutableNames(input.platform, rawProgram)
  for (const rawEntry of pathEnv.split(pathDelimiter)) {
    const directory = normalizePathEntry(input.platform, rawEntry.trim())
    if (!directory) {
      continue
    }
    for (const name of executableNames) {
      const candidate = resolve(baseCwd, directory, name)
      if (await isRunnableCommandAsync(input.platform, candidate)) {
        return candidate
      }
    }
  }
  return null
}

async function computeFingerprintForResolvedTargets(
  commandKey: string,
  resolvedTargets: readonly string[]
): Promise<CliBinaryFingerprint | null> {
  try {
    const stats = await Promise.all(resolvedTargets.map((real) => stat(real)))
    const hash = createHash('sha256')
    for (let index = 0; index < resolvedTargets.length; index += 1) {
      const real = resolvedTargets[index]!
      const info = stats[index]!
      if (!info.isFile()) {
        return null
      }
      hash.update(`${real}\0${info.size}\0${info.mtimeMs}\0${info.ino}\n`)
    }
    return {
      commandKey,
      fingerprint: hash.digest('hex'),
      resolvedTargets: [...resolvedTargets]
    }
  } catch {
    return null
  }
}

/**
 * Resolves the real on-disk target files for a CLI invocation and hashes their file identities.
 * Why: caches PATH/shim/realpath resolution for a short TTL while re-statting the resolved target
 * files in parallel on every call so sends skip expensive PATH scans without delaying upgrade detection.
 */
export async function resolveCliBinaryFingerprint(
  input: ResolveCliBinaryFingerprintInput
): Promise<CliBinaryFingerprint | null> {
  const platform = input.platform ?? process.platform
  const env = input.env ?? process.env
  const prefixArgs = input.prefixArgs ?? []
  const baseCwd = input.cwd ?? process.cwd()
  const pathEnv = env.PATH ?? env.Path ?? ''
  const resolutionKey = makeResolutionCacheKey({
    platform,
    cwd: baseCwd,
    program: input.program.trim(),
    prefixArgs,
    pathEnv
  })

  const cachedResolution = resolvedTargetsCache.get(resolutionKey)
  if (cachedResolution) {
    if (cachedResolution.expiresAt > Date.now()) {
      const fastHit = await computeFingerprintForResolvedTargets(
        cachedResolution.commandKey,
        cachedResolution.resolvedTargets
      )
      if (fastHit) {
        return fastHit
      }
    }
    resolvedTargetsCache.delete(resolutionKey)
  }

  const executable = await resolveExecutablePath({
    program: input.program,
    cwd: baseCwd,
    env,
    platform
  })
  if (executable === null) {
    return null
  }

  const rawTargets: string[] = [executable]
  if (isWindowsShimPath(executable)) {
    const shimTargets = await resolveWindowsShimTargets(executable)
    if (shimTargets === null) {
      return null
    }
    rawTargets.push(...shimTargets)
  }

  const interpreter = basename(executable)
    .replace(/\.exe$/i, '')
    .toLowerCase()
  const scriptOperand = agentModelCatalogScriptEntry(interpreter, prefixArgs)
  if (scriptOperand) {
    rawTargets.push(resolve(baseCwd, scriptOperand))
  } else if (isKnownScriptInterpreterName(executable)) {
    return null
  }

  const seenRealPaths = new Set<string>()
  const resolvedTargets: string[] = []
  try {
    const realPaths = await Promise.all(rawTargets.map((targetPath) => realpath(targetPath)))
    for (const real of realPaths) {
      if (!seenRealPaths.has(real)) {
        seenRealPaths.add(real)
        resolvedTargets.push(real)
      }
    }
  } catch {
    return null
  }

  const commandKey = makeCommandKey(executable, prefixArgs, platform)
  const result = await computeFingerprintForResolvedTargets(commandKey, resolvedTargets)
  if (!result) {
    return null
  }

  evictOldestIfFull(resolvedTargetsCache, MAX_CACHE_ENTRIES)
  resolvedTargetsCache.set(resolutionKey, {
    commandKey,
    resolvedTargets,
    expiresAt: Date.now() + RESOLVED_TARGETS_TTL_MS
  })
  return result
}

export function invalidateResolvedCliTarget(input?: ResolveCliBinaryFingerprintInput): void {
  if (!input) {
    resolvedTargetsCache.clear()
    return
  }
  const platform = input.platform ?? process.platform
  const env = input.env ?? process.env
  const baseCwd = input.cwd ?? process.cwd()
  const prefixArgs = input.prefixArgs ?? []
  const pathEnv = env.PATH ?? env.Path ?? ''
  const resolutionKey = makeResolutionCacheKey({
    platform,
    cwd: baseCwd,
    program: input.program.trim(),
    prefixArgs,
    pathEnv
  })
  resolvedTargetsCache.delete(resolutionKey)
}

export function clearResolvedCliTargetsCache(): void {
  resolvedTargetsCache.clear()
}
