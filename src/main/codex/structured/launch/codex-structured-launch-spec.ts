import {
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV,
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV
} from '../../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import {
  LEGACY_NATIVE_CHAT_VISUALS_DIR_ENV,
  NATIVE_CHAT_SCRATCH_DIR_ENV
} from '../../../native-chat/conversation-files/native-chat-visuals-delivery'
import { getSystemCodexHomePath } from '../../configuration/homes/codex-home-paths'
import { codexDeadPipeMcpOffArgs } from './codex-dead-pipe-mcp'
import { codexStructuredLaunchArgs } from './codex-structured-launch-args'
import { codexOrcaHooksOffArgs } from './codex-structured-orca-hooks-off'

/** Default live reasoning summary flag placed before user args so explicit user -c overrides win. */
export const CODEX_DEFAULT_REASONING_SUMMARY_ARGS: readonly string[] = [
  '-c',
  'model_reasoning_summary="auto"'
]

/** Resolve effective CODEX_HOME consistently across live launch and standby prewarm. */
export function resolveCodexHomePath(
  accountHomePath: string | null | undefined,
  environment?: Readonly<Record<string, string | undefined>>
): string {
  return accountHomePath || environment?.CODEX_HOME || getSystemCodexHomePath()
}

/** Build app-server CLI arguments from one shared specification so prewarm keys match live launches. */
export async function buildCodexAppServerArgs(input: {
  prefixArgs: readonly string[]
  codexHome: string
  rawLaunchArgs: readonly string[]
}): Promise<{ userArgs: string[]; args: string[] }> {
  const userArgs = codexStructuredLaunchArgs(input.rawLaunchArgs)
  const deadPipeOffArgs = await codexDeadPipeMcpOffArgs(input.codexHome)
  // Why: place Orca hooks-off, offline named-pipe MCP isolation, and default reasoning summary
  // before user args so explicit user -c overrides always win and standby keys stay identical.
  return {
    userArgs,
    args: [
      ...input.prefixArgs,
      ...codexOrcaHooksOffArgs(input.codexHome),
      ...deadPipeOffArgs,
      ...CODEX_DEFAULT_REASONING_SUMMARY_ARGS,
      ...userArgs,
      'app-server'
    ]
  }
}

/** Normalize base launch env by dropping undefined entries and pinning CODEX_HOME when an account home is active. */
export function buildCodexBaseLaunchEnv(input: {
  environment?: Readonly<Record<string, string | undefined>>
  accountHomePath?: string | null
}): Record<string, string> {
  const env: Record<string, string> = {}
  if (input.environment) {
    for (const [key, value] of Object.entries(input.environment)) {
      if (value !== undefined) {
        env[key] = value
      }
    }
  }
  if (input.accountHomePath) {
    env.CODEX_HOME = input.accountHomePath
  }
  return env
}

/**
 * Strip inherited scratch paths and caller tokens unless explicitly provided for this launch.
 * Why: standby prewarm strips CALLER_IDENTITY_ENV via sealSharedToolProcessChild, so aligning
 * live launches prevents parent token leakage and keeps direct-chat standby keys 100% identical.
 */
export function buildCodexInheritedEnvToDelete(options?: {
  hasVisuals?: boolean
  keepKeys?: readonly string[]
}): string[] {
  const keep = options?.keepKeys?.length ? new Set(options.keepKeys) : null
  const keys = [
    ...(options?.hasVisuals ? [] : [NATIVE_CHAT_SCRATCH_DIR_ENV]),
    'ORCA_VISUALS_DIR',
    LEGACY_NATIVE_CHAT_VISUALS_DIR_ENV,
    BOT_TOOLS_TOKEN_ENV,
    MCP_TOKEN_ENV,
    ORCA_AGENT_SESSION_TOOL_TOKEN_ENV
  ]
  return keep ? keys.filter((key) => !keep.has(key)) : keys
}
