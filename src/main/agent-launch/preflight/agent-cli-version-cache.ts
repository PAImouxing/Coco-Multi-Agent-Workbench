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

export type GetCachedAgentCliVersionInput = ResolveCliBinaryFingerprintInput & {
  parseKey?: string
}

export type CliBinaryFingerprintChangeEvent = {
  commandKey: string
  previousFingerprint: string
  nextFingerprint: string
}

type CachedVersionEntry = {
  commandKey: string
  fingerprint: string
  version: string
}

const versionCache = new Map<string, CachedVersionEntry>()
const lastFingerprintByCommandKey = new Map<string, string>()
const changeListeners = new Set<(event: CliBinaryFingerprintChangeEvent) => void>()

function makeCommandKey(
  executablePath: string,
  prefixArgs: readonly string[],
  platform: NodeJS.Platform
): string {
  const normalizedExecutable = platform === 'win32' ? executablePath.toLowerCase() : executablePath
  return JSON.stringify([normalizedExecutable, ...prefixArgs])
}

function makeCacheKey(commandKey: string, parseKey: string): string {
  return JSON.stringify([commandKey, parseKey])
}

function evictOldestIfFull<K, V>(map: Map<K, V>, maxEntries: number): void {
  while (map.size >= maxEntries) {
    const oldest = map.keys().next().value
    if (oldest === undefined) {
      break
    }
    map.delete(oldest)
  }
}

function notifyFingerprintChanged(event: CliBinaryFingerprintChangeEvent): void {
  for (const listener of changeListeners) {
    try {
      listener(event)
    } catch {
      // Isolate individual listener errors so one consumer never blocks cache invalidation.
    }
  }
}

function invalidateCommandEntries(commandKey: string): void {
  for (const [cacheKey, entry] of versionCache.entries()) {
    if (entry.commandKey === commandKey) {
      versionCache.delete(cacheKey)
    }
  }
}

function recordObservedFingerprint(commandKey: string, nextFingerprint: string): void {
  const previousFingerprint = lastFingerprintByCommandKey.get(commandKey)
  if (previousFingerprint !== undefined && previousFingerprint !== nextFingerprint) {
    invalidateCommandEntries(commandKey)
    lastFingerprintByCommandKey.set(commandKey, nextFingerprint)
    notifyFingerprintChanged({ commandKey, previousFingerprint, nextFingerprint })
    return
  }
  if (!lastFingerprintByCommandKey.has(commandKey)) {
    evictOldestIfFull(lastFingerprintByCommandKey, MAX_CACHE_ENTRIES)
  }
  lastFingerprintByCommandKey.set(commandKey, nextFingerprint)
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

/**
 * Resolves the real on-disk target files for a CLI invocation and hashes their file identities.
 * Returns null whenever the target cannot be reliably resolved (e.g. dynamic shims or missing files).
 */
export async function resolveCliBinaryFingerprint(
  input: ResolveCliBinaryFingerprintInput
): Promise<CliBinaryFingerprint | null> {
  const platform = input.platform ?? process.platform
  const env = input.env ?? process.env
  const prefixArgs = input.prefixArgs ?? []

  const executable = await resolveExecutablePath({
    program: input.program,
    cwd: input.cwd,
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
    rawTargets.push(resolve(input.cwd ?? process.cwd(), scriptOperand))
  } else if (isKnownScriptInterpreterName(executable)) {
    // Fail closed: never fingerprint a bare interpreter (node/python/pwsh/...) without a resolved script entry.
    return null
  }

  const uniqueTargets = new Map<string, { size: number; mtimeMs: number; ino: number }>()
  for (const targetPath of rawTargets) {
    try {
      const real = await realpath(targetPath)
      if (uniqueTargets.has(real)) {
        continue
      }
      const info = await stat(real)
      if (!info.isFile()) {
        return null
      }
      uniqueTargets.set(real, {
        size: info.size,
        mtimeMs: info.mtimeMs,
        ino: info.ino
      })
    } catch {
      return null
    }
  }

  const hash = createHash('sha256')
  const resolvedTargets: string[] = []
  for (const [real, meta] of uniqueTargets.entries()) {
    resolvedTargets.push(real)
    hash.update(`${real}\0${meta.size}\0${meta.mtimeMs}\0${meta.ino}\n`)
  }

  return {
    commandKey: makeCommandKey(executable, prefixArgs, platform),
    fingerprint: hash.digest('hex'),
    resolvedTargets
  }
}

export async function getCachedAgentCliVersion(
  input: GetCachedAgentCliVersionInput
): Promise<
  | { version: string; fingerprint: CliBinaryFingerprint }
  | { version: null; fingerprint: CliBinaryFingerprint | null }
> {
  const fingerprint = await resolveCliBinaryFingerprint(input)
  if (fingerprint === null) {
    return { version: null, fingerprint: null }
  }

  const parseKey = input.parseKey ?? 'default'
  const previousFingerprint = lastFingerprintByCommandKey.get(fingerprint.commandKey)
  if (previousFingerprint !== undefined && previousFingerprint !== fingerprint.fingerprint) {
    recordObservedFingerprint(fingerprint.commandKey, fingerprint.fingerprint)
    return { version: null, fingerprint }
  }

  const cacheKey = makeCacheKey(fingerprint.commandKey, parseKey)
  const cached = versionCache.get(cacheKey)
  if (cached && cached.fingerprint === fingerprint.fingerprint) {
    return { version: cached.version, fingerprint }
  }
  if (cached) {
    versionCache.delete(cacheKey)
  }
  return { version: null, fingerprint }
}

export function setCachedAgentCliVersion(
  fingerprint: CliBinaryFingerprint,
  parseKey: string,
  version: string
): void {
  if (!version || version.trim().length === 0) {
    return
  }
  recordObservedFingerprint(fingerprint.commandKey, fingerprint.fingerprint)
  const cacheKey = makeCacheKey(fingerprint.commandKey, parseKey || 'default')
  if (versionCache.has(cacheKey)) {
    versionCache.delete(cacheKey)
  } else {
    evictOldestIfFull(versionCache, MAX_CACHE_ENTRIES)
  }
  versionCache.set(cacheKey, {
    commandKey: fingerprint.commandKey,
    fingerprint: fingerprint.fingerprint,
    version
  })
}

export function onCliBinaryFingerprintChanged(
  listener: (event: CliBinaryFingerprintChangeEvent) => void
): () => void {
  changeListeners.add(listener)
  return () => {
    changeListeners.delete(listener)
  }
}

export function clearAgentCliVersionCache(): void {
  versionCache.clear()
  lastFingerprintByCommandKey.clear()
}
