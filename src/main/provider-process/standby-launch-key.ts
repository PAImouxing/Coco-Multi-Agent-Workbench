import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { CODEX_NON_LINUX_IGNORED_ENV_KEYS, normalizeEnvKeyForPlatform } from './standby-isolation'

export {
  hasCallerSessionCredentials,
  hasEffectiveStandbyCredentials,
  isPlatformIsolatedAcpStandbyAgent,
  resolveIsolatedAcpStandbyEnv,
  resolveIsolatedCodexStandbyEnv,
  STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS,
  type IsolatedAcpStandbyClaimInput,
  type IsolatedCodexStandbyClaimInput
} from './standby-isolation'

export type StandbyKind = 'codex' | 'acp'

export type StandbyLaunchSignatureInput = {
  kind: StandbyKind
  command: string
  args: readonly string[]
  cwd: string
  env?: Readonly<Record<string, string | undefined>>
  envToDelete?: readonly string[]
  /** Optional serialized account home identity for atomic cross-account isolation. */
  accountHomeKey?: string
  /** Optional launch account identity & auth revision for shared-home multi-account agents (e.g. Antigravity). */
  launchAccountKey?: string
  /** Optional launch permission mode ('ask' | 'auto') for atomic permission isolation. */
  permissionMode?: string
  /** Verified on-disk executable/shim target fingerprint to prevent stale standby reuse after in-place upgrades. */
  binaryFingerprint?: string
}

/**
 * Codex injects ORCA_AGENT_SESSION_ID and ORCA_CHAT_SCRATCH_DIR per thread via
 * `shell_environment_policy.set.*` (see codex-shared-server-key.ts). Spawn-token
 * readback only inspects `/proc/<pid>/environ` on Linux and always returns null on
 * Windows/macOS (see agent-session-spawn-token-readback.ts).
 * ACP processes have no post-spawn env override, so ACP matching ignores ZERO env keys.
 */
const CODEX_LINUX_IGNORED_ENV_KEYS = new Set<string>([
  'ORCA_AGENT_SESSION_ID',
  'ORCA_CHAT_SCRATCH_DIR'
])
const EMPTY_IGNORED_ENV_KEYS = new Set<string>()

function stableNormalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => stableNormalizeValue(item))
  }
  const sortedEntries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => [k, stableNormalizeValue(v)])
  return Object.fromEntries(sortedEntries)
}

export function serializeStandbyAccountHomeKey(home: unknown): string {
  if (home === null || home === undefined) {
    return 'default'
  }
  if (typeof home === 'string') {
    return home.trim() || 'default'
  }
  try {
    return JSON.stringify(stableNormalizeValue(home))
  } catch {
    return 'unknown'
  }
}

/** Normalizes a filesystem path for standby accountHomeKey matching across Windows drive-letter casing. */
export function serializeStandbyPathKey(
  pathValue: string | null | undefined,
  platform: NodeJS.Platform = process.platform
): string {
  const trimmed = pathValue?.trim()
  if (!trimmed) {
    return 'default'
  }
  return normalizeStandbyCwd(trimmed, platform)
}

function ignoredEnvKeysForStandby(
  kind: StandbyKind,
  platform: NodeJS.Platform
): ReadonlySet<string> {
  if (kind === 'codex') {
    return platform === 'linux' ? CODEX_LINUX_IGNORED_ENV_KEYS : CODEX_NON_LINUX_IGNORED_ENV_KEYS
  }
  return EMPTY_IGNORED_ENV_KEYS
}

function normalizeStandbyCwd(cwd: string, platform: NodeJS.Platform = process.platform): string {
  const resolved = resolve(cwd)
  return platform === 'win32' ? resolved.toLowerCase() : resolved
}

export function buildStandbyLaunchKey(
  input: StandbyLaunchSignatureInput,
  platform: NodeJS.Platform = process.platform
): string {
  const ignoredRaw = ignoredEnvKeysForStandby(input.kind, platform)
  const ignoredEnvKeys = new Set(
    [...ignoredRaw].map((key) => normalizeEnvKeyForPlatform(key, platform))
  )
  const normalizedEnv: [string, string][] = []
  if (input.env) {
    for (const [key, value] of Object.entries(input.env)) {
      if (value === undefined || ignoredEnvKeys.has(normalizeEnvKeyForPlatform(key, platform))) {
        continue
      }
      normalizedEnv.push([normalizeEnvKeyForPlatform(key, platform), value])
    }
    normalizedEnv.sort(([a], [b]) => a.localeCompare(b))
  }
  const normalizedDeletes = [
    ...new Set((input.envToDelete ?? []).map((key) => normalizeEnvKeyForPlatform(key, platform)))
  ]
    .filter((key) => !ignoredEnvKeys.has(key))
    .sort((a, b) => a.localeCompare(b))

  const hash = createHash('sha256')
  hash.update(
    JSON.stringify({
      kind: input.kind,
      command: input.command,
      args: [...input.args],
      cwd: normalizeStandbyCwd(input.cwd, platform),
      env: normalizedEnv,
      envToDelete: normalizedDeletes,
      ...(input.accountHomeKey !== undefined ? { accountHomeKey: input.accountHomeKey } : {}),
      ...(input.launchAccountKey !== undefined ? { launchAccountKey: input.launchAccountKey } : {}),
      ...(input.permissionMode !== undefined ? { permissionMode: input.permissionMode } : {}),
      ...(input.binaryFingerprint !== undefined
        ? { binaryFingerprint: input.binaryFingerprint }
        : {})
    })
  )
  return `${input.kind}:${hash.digest('hex')}`
}
