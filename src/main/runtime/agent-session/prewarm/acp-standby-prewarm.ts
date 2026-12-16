import type { StructuredAgentId } from '../../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import type { AgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { waitForPromiseWithSignal } from '../../../../shared/concurrency/abort-signal-reason'
import { acpClientInfo } from '../../../acp/launch/acp-client-info'
import { acpLaunchSpecFor } from '../../../acp/launch/acp-launch-registry'
import { acpPrivateTempConnect } from '../../../acp/launch/acp-private-temp'
import { resolveAcpLaunchInvocation } from '../../../acp/launch/acp-structured-launch-resolution'
import { createAcpAgentConnection } from '../../../acp/process/acp-agent-connection'
import { withAcpUrlElicitation } from '../../../acp/requests/acp-url-elicitation'
import { structuredAgentConfiguredArgs } from '../../../native-chat/agent-launch/structured-agent-configured-args'
import {
  LEGACY_NATIVE_CHAT_VISUALS_DIR_ENV,
  NATIVE_CHAT_SCRATCH_DIR_ENV
} from '../../../native-chat/conversation-files/native-chat-visuals-delivery'
import { createOpenCodeAcpConnection } from '../../../opencode/acp/opencode-acp-connection'
import { getProfileUserDataPath } from '../../../orca-profiles/profile-storage-paths'
import {
  buildStandbyLaunchKey,
  sharedStandbyPrewarmPool,
  type StandbyHandle
} from '../../../provider-process/standby-prewarm'
import { structuredAgentSettingsEnv } from '../environment/structured-agent-launch-env'
import { resolveHostAgentBaseEnvironment } from '../environment/structured-agent-shell-environment'
import { sealSharedToolProcessChild } from '../environment/structured-session-child-env'
import type { LaunchEnvironmentSettings } from '../launch/structured-agent-launch-support'

const ACP_STANDBY_INITIALIZE_TIMEOUT_MS = 15_000

export type AcpStandbyPrewarmHostContext = {
  getSettings: () => LaunchEnvironmentSettings
  resolveAccountHome?: (agent: StructuredAgentId) => Promise<AgentSessionAccountHome>
}

/**
 * Retains ownership of an in-flight standby open promise so even if `signal` aborts
 * before the open resolves, a late resolution is guaranteed to be closed exactly once.
 */
export async function openCancellableStandbyHandle<T>(
  open: () => Promise<T>,
  signal: AbortSignal,
  lifecycle: { isAlive: (value: T) => boolean; close: (value: T) => Promise<void> }
): Promise<StandbyHandle<T>> {
  if (signal.aborted) {
    throw new Error('standby open aborted before start')
  }
  let claimed = false
  let cleanupScheduled = false
  const opening = open()
  const closeIfUnclaimed = (): void => {
    if (claimed || cleanupScheduled) {
      return
    }
    cleanupScheduled = true
    void opening
      .then((late) => (!claimed ? lifecycle.close(late) : undefined))
      .catch(() => undefined)
  }
  signal.addEventListener('abort', closeIfUnclaimed, { once: true })
  try {
    const value = await waitForPromiseWithSignal(opening, signal)
    if (signal.aborted || !lifecycle.isAlive(value)) {
      closeIfUnclaimed()
      throw new Error('standby aborted during open')
    }
    claimed = true
    return {
      value,
      isAlive: () => lifecycle.isAlive(value),
      dispose: async () => {
        await lifecycle.close(value).catch(() => undefined)
      }
    }
  } catch (error) {
    closeIfUnclaimed()
    throw error
  } finally {
    signal.removeEventListener('abort', closeIfUnclaimed)
  }
}

export async function prewarmAcpStandby(
  agent: string,
  workDir: string,
  permissionMode: 'ask' | 'auto',
  context: AcpStandbyPrewarmHostContext
): Promise<{ started: boolean; reason?: string }> {
  const baseSpec = acpLaunchSpecFor(agent)
  if (!baseSpec) {
    return { started: false, reason: 'unsupported' }
  }
  // Why: ACP children without sharedToolProcess bind per-chat caller identity at spawn time;
  // skip prewarming them rather than weakening process env equivalence or idling unused children.
  if (!baseSpec.sharedToolProcess) {
    return { started: false, reason: 'requires-session-env' }
  }
  const settings = context.getSettings()
  const dataDirectory = getProfileUserDataPath()
  const launchEnv = structuredAgentSettingsEnv(baseSpec.agent, settings)
  const accountHome =
    (await context.resolveAccountHome?.(baseSpec.agent).catch(() => null)) ??
    (await Promise.resolve(baseSpec.account.resolve({ launchEnv, stateDirectory: dataDirectory })))
  const invocation = await resolveAcpLaunchInvocation(baseSpec, accountHome, {
    resolveEnvironment: () => resolveHostAgentBaseEnvironment(settings),
    resolveLaunchEnv: () => launchEnv,
    resolveCommandSettings: () => settings,
    resolveWorkingDirectory: () => workDir,
    dataDirectory
  })
  const { spec } = invocation
  // Why: bare managed-runtime command name means the binary is absent; skip silently on clean Windows.
  if (spec.managedRuntime && invocation.command === spec.command) {
    return { started: false, reason: 'not-installed' }
  }
  const configuredTokens = structuredAgentConfiguredArgs(spec.agent, settings)
  const userArgs = spec.userLaunchArgs
    ? spec.userLaunchArgs(configuredTokens, invocation.env)
    : configuredTokens
  const fullAccess = permissionMode === 'auto'
  const args = [
    ...invocation.prefixArgs,
    ...spec.args({ fullAccess, pluginDirs: [], model: undefined }),
    ...userArgs
  ]
  const sealed = sealSharedToolProcessChild(invocation.env, [
    ...invocation.envToDelete,
    NATIVE_CHAT_SCRATCH_DIR_ENV,
    LEGACY_NATIVE_CHAT_VISUALS_DIR_ENV
  ])
  const launch = {
    command: invocation.command,
    args,
    cwd: workDir,
    env: sealed.env,
    envToDelete: sealed.envToDelete
  }
  const key = buildStandbyLaunchKey({
    kind: 'acp',
    command: launch.command,
    args: launch.args,
    cwd: launch.cwd,
    env: launch.env,
    envToDelete: launch.envToDelete
  })
  const baseConnect =
    spec.agent === 'opencode' || spec.agent === 'opencode2'
      ? createOpenCodeAcpConnection
      : createAcpAgentConnection
  const started = await sharedStandbyPrewarmPool.prewarm({
    key,
    kind: 'acp',
    agent: spec.agent,
    create: async (signal) => {
      const assertNotAborted = (): void => {
        if (signal.aborted) {
          throw new Error('standby acp aborted')
        }
      }
      const connect = spec.privateTempDirectory
        ? await acpPrivateTempConnect(
            { spec, dataDirectory, connect: baseConnect },
            assertNotAborted
          )
        : (targetLaunch: typeof launch, opts: Parameters<typeof baseConnect>[1]) => {
            assertNotAborted()
            return baseConnect(targetLaunch, opts)
          }
      const connection = connect(launch, {
        clientInfo: acpClientInfo(spec),
        clientCapabilities: withAcpUrlElicitation(spec.dialect.clientCapabilities),
        retryBusyPrompts: spec.agent === 'omp',
        ...(spec.signIn ? { signIn: spec.signIn } : {})
      })
      const timeout = new AbortController()
      const timer = setTimeout(() => timeout.abort(), ACP_STANDBY_INITIALIZE_TIMEOUT_MS)
      timer.unref?.()
      const onOuterAbort = (): void => timeout.abort()
      signal.addEventListener('abort', onOuterAbort, { once: true })
      try {
        await waitForPromiseWithSignal(connection.spawned, timeout.signal)
        if (connection.pid === undefined || connection.closed || connection.exited) {
          throw new Error('standby acp failed to spawn')
        }
        await waitForPromiseWithSignal(connection.initialize(), timeout.signal)
        if (timeout.signal.aborted || connection.closed || connection.exited) {
          throw new Error('standby acp closed during initialize')
        }
        return {
          value: connection,
          isAlive: () => !connection.closed && !connection.exited,
          dispose: async () => {
            await connection.close().catch(() => undefined)
          }
        }
      } catch (error) {
        await connection.close().catch(() => undefined)
        throw error
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', onOuterAbort)
      }
    }
  })
  return { started }
}
