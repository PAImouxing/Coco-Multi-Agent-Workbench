import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

export type StandbyKind = 'codex' | 'acp'

export type StandbyLaunchSignatureInput = {
  kind: StandbyKind
  command: string
  args: readonly string[]
  cwd: string
  env?: Readonly<Record<string, string | undefined>>
  envToDelete?: readonly string[]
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
  const ignoredEnvKeys = ignoredEnvKeysForStandby(input.kind, platform)
  const normalizedEnv: [string, string][] = []
  if (input.env) {
    for (const [key, value] of Object.entries(input.env)) {
      if (value === undefined || ignoredEnvKeys.has(key)) {
        continue
      }
      normalizedEnv.push([key, value])
    }
    normalizedEnv.sort(([a], [b]) => a.localeCompare(b))
  }
  const normalizedDeletes = [...new Set(input.envToDelete ?? [])]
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
      envToDelete: normalizedDeletes
    })
  )
  return `${input.kind}:${hash.digest('hex')}`
}
