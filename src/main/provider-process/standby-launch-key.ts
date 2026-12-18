import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import {
  BOT_TOOLS_TOKEN_ENV,
  CALLER_IDENTITY_ENV,
  MCP_TOKEN_ENV,
  ORCA_AGENT_SESSION_ID_ENV,
  ORCA_AGENT_SESSION_SPAWN_TOKEN_ENV,
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV
} from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { resolveProviderChildEnv } from './provider-process-launch'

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
const CODEX_NON_LINUX_IGNORED_ENV_KEYS = new Set<string>([
  'ORCA_AGENT_SESSION_ID',
  'ORCA_AGENT_SESSION_SPAWN_TOKEN',
  'ORCA_CHAT_SCRATCH_DIR'
])
const EMPTY_IGNORED_ENV_KEYS = new Set<string>()

/**
 * ACP agents proven safe for zero-credential standby prewarm on non-Linux hosts when a launch
 * carries no app-bound grants, no MCP servers, no worker handle, no scratch dir, and no tokens.
 * Gemini is intentionally excluded (CLI channel retired in Wave 2A; keeps requires-session-env).
 */
const PLATFORM_ISOLATED_ACP_STANDBY_AGENTS = new Set<string>([
  'antigravity',
  'opencode',
  'opencode2',
  'cursor',
  'copilot',
  'kimi',
  'qwen-code',
  'grok',
  'omp',
  'kiro',
  'goose',
  'auggie',
  'kilo',
  'mimo',
  'droid',
  'cline',
  'devin',
  'codebuddy'
])

/** Session-scoped credentials and private dirs that must NEVER exist on a prewarmed standby child. */
export const STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS: readonly string[] = [
  ORCA_AGENT_SESSION_ID_ENV,
  ORCA_AGENT_SESSION_SPAWN_TOKEN_ENV,
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV,
  'ORCA_AGENT_LAUNCH_TOKEN',
  'ORCA_TERMINAL_HANDLE',
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV,
  'ORCA_CHAT_SCRATCH_DIR',
  'ORCA_VISUALS_DIR'
]

/** Session-bound keys that cannot be safely dropped when claiming a zero-credential ACP standby. */
const NON_DELEGABLE_ACP_SESSION_ENV_KEYS: readonly string[] = [
  'ORCA_TERMINAL_HANDLE',
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV,
  'ORCA_AGENT_LAUNCH_TOKEN',
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV,
  'ORCA_CHAT_SCRATCH_DIR',
  'ORCA_VISUALS_DIR'
]

export function isPlatformIsolatedAcpStandbyAgent(agent: string): boolean {
  return PLATFORM_ISOLATED_ACP_STANDBY_AGENTS.has(agent.trim().toLowerCase())
}

function normalizeEnvKeyForPlatform(key: string, platform: NodeJS.Platform): string {
  return platform === 'win32' ? key.toLowerCase() : key
}

export function hasCallerSessionCredentials(
  env?: Readonly<Record<string, string | undefined>>,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (!env) {
    return false
  }
  const forbidden = new Set(
    STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS.map((key) => normalizeEnvKeyForPlatform(key, platform))
  )
  for (const [key, value] of Object.entries(env)) {
    if (
      typeof value === 'string' &&
      value.length > 0 &&
      forbidden.has(normalizeEnvKeyForPlatform(key, platform))
    ) {
      return true
    }
  }
  return false
}

/** Verifies the effective child environment (after merging baseEnv + env - envToDelete) carries zero session credentials. */
export function hasEffectiveStandbyCredentials(
  launch: {
    env?: Readonly<Record<string, string | undefined>>
    envToDelete?: readonly string[]
  },
  baseEnv: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): boolean {
  const cleanOverlay: Record<string, string> = {}
  if (launch.env) {
    for (const [key, value] of Object.entries(launch.env)) {
      if (value !== undefined) {
        cleanOverlay[key] = value
      }
    }
  }
  const effective = resolveProviderChildEnv(
    { env: cleanOverlay, envToDelete: launch.envToDelete },
    baseEnv,
    platform
  )
  return hasCallerSessionCredentials(effective, platform)
}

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

export type IsolatedAcpStandbyClaimInput = {
  agent: string
  sharedToolProcess: boolean
  platform?: NodeJS.Platform
  baseEnv?: NodeJS.ProcessEnv
  env?: Readonly<Record<string, string | undefined>>
  envToDelete?: readonly string[]
  hasAppBoundGrants?: boolean
  hasMcpServers?: boolean
  hasKept?: boolean
  hasRelayed?: boolean
  hasToolFree?: boolean
  hasRelease?: boolean
}

/**
 * Proves whether an ACP launch can safely claim a zero-credential standby child without weakening
 * session isolation. Returns a normalized env/envToDelete pair matching the prewarmed child's
 * sealed environment, or `null` to force a clean cold spawn whenever isolation cannot be proven.
 */
export function resolveIsolatedAcpStandbyEnv(
  input: IsolatedAcpStandbyClaimInput
): { env: Record<string, string>; envToDelete: string[] } | null {
  const platform = input.platform ?? process.platform
  const baseEnv = input.baseEnv ?? process.env
  // Linux recovery probes /proc/<pid>/environ for ORCA_AGENT_SESSION_SPAWN_TOKEN, so never reuse standby.
  if (platform === 'linux') {
    return null
  }
  if (
    input.hasAppBoundGrants ||
    input.hasMcpServers ||
    input.hasKept ||
    input.hasRelayed ||
    input.hasToolFree ||
    input.hasRelease
  ) {
    return null
  }
  const sourceEnv = input.env ?? {}
  const nonDelegableSet = new Set(
    NON_DELEGABLE_ACP_SESSION_ENV_KEYS.map((key) => normalizeEnvKeyForPlatform(key, platform))
  )
  const sessionIdKey = normalizeEnvKeyForPlatform(ORCA_AGENT_SESSION_ID_ENV, platform)
  for (const [key, val] of Object.entries(sourceEnv)) {
    if (typeof val !== 'string' || val.length === 0) {
      continue
    }
    const normalized = normalizeEnvKeyForPlatform(key, platform)
    if (nonDelegableSet.has(normalized)) {
      return null
    }
    // Shared-tool-process launches must already have stripped caller identity via withoutCallerIdentity().
    if (input.sharedToolProcess && normalized === sessionIdKey) {
      return null
    }
  }
  const platformIsolated = isPlatformIsolatedAcpStandbyAgent(input.agent)
  if (!input.sharedToolProcess && !platformIsolated) {
    return null
  }

  const strippedKeys = new Set<string>([
    normalizeEnvKeyForPlatform(ORCA_AGENT_SESSION_SPAWN_TOKEN_ENV, platform)
  ])
  if (platformIsolated && !input.sharedToolProcess) {
    strippedKeys.add(sessionIdKey)
  }

  const normalizedEnv: Record<string, string> = {}
  for (const [key, value] of Object.entries(sourceEnv)) {
    if (value === undefined || strippedKeys.has(normalizeEnvKeyForPlatform(key, platform))) {
      continue
    }
    normalizedEnv[key] = value
  }
  // Align envToDelete with sealSharedToolProcessChild (which always deletes caller & standby-forbidden keys).
  const normalizedDeletes = new Set<string>(input.envToDelete ?? [])
  for (const callerKey of CALLER_IDENTITY_ENV) {
    normalizedDeletes.add(callerKey)
  }
  for (const forbiddenKey of STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS) {
    normalizedDeletes.add(forbiddenKey)
  }
  const envToDelete = [...normalizedDeletes].sort((a, b) => a.localeCompare(b))
  if (hasEffectiveStandbyCredentials({ env: normalizedEnv, envToDelete }, baseEnv, platform)) {
    return null
  }
  return {
    env: normalizedEnv,
    envToDelete
  }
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
