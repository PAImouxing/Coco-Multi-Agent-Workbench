import { createHash } from 'node:crypto'
import type { ProviderProcessLaunch } from '../../../provider-process/provider-process-launch'
import { serializeStandbyPathKey } from '../../../provider-process/standby-launch-key'
import type { LaunchEnvironmentSettings } from '../launch/structured-agent-launch-support'

export type CachedCodexStandbySpec = {
  launch: ProviderProcessLaunch
  codexHomePath: string
  binaryFingerprint: string
  key: string
}

type CacheEntry = {
  spec: CachedCodexStandbySpec
  expiresAt: number
}

const MAX_CACHE_ENTRIES = 8
const CACHE_TTL_MS = 30_000

const cache = new Map<string, CacheEntry>()

function buildSettingsSignature(settings: LaunchEnvironmentSettings): string {
  const payload = {
    agentDefaultEnv: settings.agentDefaultEnv ?? null,
    nativeChatInheritShellEnvironment: settings.nativeChatInheritShellEnvironment ?? null,
    nativeChatShellEnvironmentVariables: settings.nativeChatShellEnvironmentVariables ?? null,
    httpProxyUrl: settings.httpProxyUrl ?? null,
    httpProxyBypassRules: settings.httpProxyBypassRules ?? null,
    httpProxyInjectChildEnv: settings.httpProxyInjectChildEnv ?? null,
    agentCmdOverrides: settings.agentCmdOverrides ?? null,
    agentLaunchArgs: 'agentLaunchArgs' in settings ? (settings.agentLaunchArgs ?? null) : null
  }
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16)
}

export function buildCodexStandbySpecCacheKey(input: {
  workDir: string
  accountHomePath: string
  settings: LaunchEnvironmentSettings
  platform?: NodeJS.Platform
}): string {
  const platform = input.platform ?? process.platform
  return [
    serializeStandbyPathKey(input.workDir, platform),
    serializeStandbyPathKey(input.accountHomePath, platform),
    buildSettingsSignature(input.settings)
  ].join('\0')
}

export function getCachedCodexStandbySpec(
  cacheKey: string,
  now: number = Date.now()
): CachedCodexStandbySpec | null {
  const entry = cache.get(cacheKey)
  if (!entry) {
    return null
  }
  if (entry.expiresAt <= now) {
    cache.delete(cacheKey)
    return null
  }
  return entry.spec
}

export function setCachedCodexStandbySpec(
  cacheKey: string,
  spec: CachedCodexStandbySpec,
  now: number = Date.now()
): void {
  if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(cacheKey)) {
    const oldestKey = cache.keys().next().value
    if (oldestKey !== undefined) {
      cache.delete(oldestKey)
    }
  }
  cache.set(cacheKey, { spec, expiresAt: now + CACHE_TTL_MS })
}

export function invalidateCodexStandbyLaunchCache(): void {
  cache.clear()
}
