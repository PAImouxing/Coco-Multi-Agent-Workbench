import {
  BOT_TOOLS_TOKEN_ENV,
  CALLER_IDENTITY_ENV,
  MCP_TOKEN_ENV,
  ORCA_AGENT_SESSION_ID_ENV,
  ORCA_AGENT_SESSION_SPAWN_TOKEN_ENV,
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV
} from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { resolveProviderChildEnv } from './provider-process-launch'

export const CODEX_NON_LINUX_IGNORED_ENV_KEYS = new Set<string>([
  'ORCA_AGENT_SESSION_ID',
  'ORCA_AGENT_SESSION_SPAWN_TOKEN',
  'ORCA_CHAT_SCRATCH_DIR'
])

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
  'ORCA_VISUALS_DIR',
  'ORCA_CHAT_VISUALS_DIR'
]

/** Session-bound keys that cannot be safely dropped when claiming a zero-credential ACP standby. */
const NON_DELEGABLE_ACP_SESSION_ENV_KEYS: readonly string[] = [
  'ORCA_TERMINAL_HANDLE',
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV,
  'ORCA_AGENT_LAUNCH_TOKEN',
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV,
  'ORCA_CHAT_SCRATCH_DIR',
  'ORCA_VISUALS_DIR',
  'ORCA_CHAT_VISUALS_DIR'
]

/** Session-bound keys that cannot be delegated via Codex per-thread overrides. */
const NON_DELEGABLE_CODEX_SESSION_ENV_KEYS: readonly string[] = [
  'ORCA_TERMINAL_HANDLE',
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV,
  'ORCA_AGENT_LAUNCH_TOKEN',
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV,
  'ORCA_VISUALS_DIR',
  'ORCA_CHAT_VISUALS_DIR'
]

export function isPlatformIsolatedAcpStandbyAgent(agent: string): boolean {
  return PLATFORM_ISOLATED_ACP_STANDBY_AGENTS.has(agent.trim().toLowerCase())
}

export function normalizeEnvKeyForPlatform(key: string, platform: NodeJS.Platform): string {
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

export type IsolatedCodexStandbyClaimInput = {
  platform?: NodeJS.Platform
  baseEnv?: NodeJS.ProcessEnv
  env?: Readonly<Record<string, string | undefined>>
  envToDelete?: readonly string[]
}

/**
 * Proves whether a Codex live launch can safely claim a zero-credential standby app-server without
 * weakening isolation. Strips only per-thread delegable keys and aligns envToDelete with prewarm.
 */
export function resolveIsolatedCodexStandbyEnv(
  input: IsolatedCodexStandbyClaimInput
): { env: Record<string, string>; envToDelete: string[] } | null {
  const platform = input.platform ?? process.platform
  const baseEnv = input.baseEnv ?? process.env
  if (platform === 'linux') {
    return null
  }
  const sourceEnv = input.env ?? {}
  const nonDelegableLower = new Set(
    NON_DELEGABLE_CODEX_SESSION_ENV_KEYS.map((key) => key.toLowerCase())
  )
  for (const [key, val] of Object.entries(sourceEnv)) {
    if (typeof val === 'string' && val.length > 0 && nonDelegableLower.has(key.toLowerCase())) {
      return null
    }
  }
  const strippedKeys = new Set(
    [...CODEX_NON_LINUX_IGNORED_ENV_KEYS].map((key) => normalizeEnvKeyForPlatform(key, platform))
  )
  const normalizedEnv: Record<string, string> = {}
  for (const [key, value] of Object.entries(sourceEnv)) {
    if (value === undefined || strippedKeys.has(normalizeEnvKeyForPlatform(key, platform))) {
      continue
    }
    normalizedEnv[key] = value
  }
  const normalizedDeletes = new Set<string>([
    ...(input.envToDelete ?? []),
    ...CALLER_IDENTITY_ENV,
    ...STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS
  ])
  const envToDelete = [...normalizedDeletes].sort((a, b) => a.localeCompare(b))
  if (hasEffectiveStandbyCredentials({ env: normalizedEnv, envToDelete }, baseEnv, platform)) {
    return null
  }
  return { env: normalizedEnv, envToDelete }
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
  const normalizedDeletes = new Set<string>([
    ...(input.envToDelete ?? []),
    ...CALLER_IDENTITY_ENV,
    ...STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS
  ])
  const envToDelete = [...normalizedDeletes].sort((a, b) => a.localeCompare(b))
  if (hasEffectiveStandbyCredentials({ env: normalizedEnv, envToDelete }, baseEnv, platform)) {
    return null
  }
  return { env: normalizedEnv, envToDelete }
}
