import {
  clearResolvedCliTargetsCache,
  evictOldestIfFull,
  invalidateResolvedCliTarget,
  resolveCliBinaryFingerprint,
  type CliBinaryFingerprint,
  type ResolveCliBinaryFingerprintInput
} from './agent-cli-path-cache'

export {
  invalidateResolvedCliTarget,
  resolveCliBinaryFingerprint,
  type CliBinaryFingerprint,
  type ResolveCliBinaryFingerprintInput
}

const MAX_CACHE_ENTRIES = 256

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

function makeCacheKey(commandKey: string, parseKey: string): string {
  return JSON.stringify([commandKey, parseKey])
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
  clearResolvedCliTargetsCache()
  lastFingerprintByCommandKey.clear()
}
