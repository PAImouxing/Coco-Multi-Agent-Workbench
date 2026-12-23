import type { StructuredAgentId } from '../../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import type { AgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { waitForPromiseWithSignal } from '../../../../shared/concurrency/abort-signal-reason'
import { acpClientInfo } from '../../../acp/launch/acp-client-info'
import { acpLaunchSpecFor } from '../../../acp/launch/acp-launch-registry'
import { acpPrivateTempConnect } from '../../../acp/launch/acp-private-temp'
import { resolveAcpLaunchInvocation } from '../../../acp/launch/acp-structured-launch-resolution'
import { createAcpAgentConnection } from '../../../acp/process/acp-agent-connection'
import { withAcpUrlElicitation } from '../../../acp/requests/acp-url-elicitation'
import { resolveCliBinaryFingerprint } from '../../../agent-launch/preflight/agent-cli-version-cache'
import { antigravityAgyOrcaHomeRevision } from '../../../antigravity/antigravity-chat-route'
import { structuredAgentConfiguredArgs } from '../../../native-chat/agent-launch/structured-agent-configured-args'
import {
  LEGACY_NATIVE_CHAT_VISUALS_DIR_ENV,
  NATIVE_CHAT_SCRATCH_DIR_ENV
} from '../../../native-chat/conversation-files/native-chat-visuals-delivery'
import { createOpenCodeAcpConnection } from '../../../opencode/acp/opencode-acp-connection'
import { getProfileUserDataPath } from '../../../orca-profiles/profile-storage-paths'
import { withCliRuntimeOnPathAsync } from '../../../../shared/shell/command-resolution/node-cli-command-async-resolution'
import {
  buildStandbyLaunchKey,
  sharedStandbyPrewarmPool,
  type StandbyHandle
} from '../../../provider-process/standby-prewarm'
import {
  hasEffectiveStandbyCredentials,
  isPlatformIsolatedAcpStandbyAgent,
  serializeStandbyAccountHomeKey,
  STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS
} from '../../../provider-process/standby-launch-key'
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
  lifecycle: {
    isAlive: (value: T) => boolean
    close: (value: T) => Promise<void>
    onBackgroundCleanup?: (task: Promise<void>) => void
  }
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
    const cleanupPromise = opening
      .then((late) => (!claimed ? lifecycle.close(late) : undefined))
      .catch(() => undefined)
    lifecycle.onBackgroundCleanup?.(cleanupPromise)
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
  context: AcpStandbyPrewarmHostContext,
  isStale?: () => boolean
): Promise<{ started: boolean; reason?: string; slotKey?: string }> {
  const baseSpec = acpLaunchSpecFor(agent)
  if (!baseSpec) {
    return { started: false, reason: 'unsupported' }
  }
  // Linux reads /proc/<pid>/environ for ORCA_AGENT_SESSION_SPAWN_TOKEN, requiring per-chat cold spawn.
  if (process.platform === 'linux') {
    return { started: false, reason: 'linux-spawn-token-required' }
  }
  // Why: only prewarm ACP agents with sharedToolProcess or proven platform-isolated zero-credential startup.
  if (!baseSpec.sharedToolProcess && !isPlatformIsolatedAcpStandbyAgent(baseSpec.agent)) {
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
  // Why: custom wrapper binaries may rely on per-chat state; never prewarm user-overridden programs.
  if (invocation.configuredProgram) {
    return { started: false, reason: 'custom-command' }
  }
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
  const pairedEnv = await withCliRuntimeOnPathAsync(invocation.command, invocation.env, {
    platform: process.platform
  })
  const sealed = sealSharedToolProcessChild(pairedEnv, [
    ...invocation.envToDelete,
    ...STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS,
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
  // P0 guard: verify effective child env (including inherited process.env and Windows casing) carries zero session credentials.
  if (hasEffectiveStandbyCredentials(launch, process.env)) {
    return { started: false, reason: 'session-credentials-present' }
  }
  // P0 guard: shared-home multi-account agents (e.g. Antigravity) must prove their active launch account & revision.
  let prewarmLaunchAccountId: string | null = null
  let prewarmAuthRevision: number | null = null
  let launchAccountKey: string | undefined
  if (spec.launchAccount) {
    prewarmLaunchAccountId = await spec.launchAccount.atLaunch().catch(() => null)
    if (!prewarmLaunchAccountId) {
      return { started: false, reason: 'launch-account-unknown' }
    }
    prewarmAuthRevision = spec.agent === 'antigravity' ? antigravityAgyOrcaHomeRevision() : null
    launchAccountKey = `${prewarmLaunchAccountId}:${prewarmAuthRevision ?? ''}`
  }
  // P1 guard: bind standby key to verified real on-disk target fingerprint; fail closed when unverified.
  const binaryFingerprint = await resolveCliBinaryFingerprint({
    program: launch.command,
    prefixArgs: launch.args,
    cwd: launch.cwd,
    env: launch.env
  })
  if (!binaryFingerprint) {
    return { started: false, reason: 'unverified-binary' }
  }
  const key = buildStandbyLaunchKey({
    kind: 'acp',
    command: launch.command,
    args: launch.args,
    cwd: launch.cwd,
    env: launch.env,
    envToDelete: launch.envToDelete,
    accountHomeKey: serializeStandbyAccountHomeKey(accountHome),
    ...(launchAccountKey !== undefined ? { launchAccountKey } : {}),
    permissionMode,
    binaryFingerprint: binaryFingerprint.fingerprint
  })
  const baseConnect =
    spec.agent === 'opencode' || spec.agent === 'opencode2'
      ? createOpenCodeAcpConnection
      : createAcpAgentConnection
  if (isStale?.()) {
    return { started: false, reason: 'invalidated' }
  }
  const started = await sharedStandbyPrewarmPool.prewarm({
    key,
    kind: 'acp',
    agent: spec.agent,
    create: async (signal) => {
      const assertNotAborted = (): void => {
        if (signal.aborted || isStale?.()) {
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
        // Re-verify active launch account & auth revision after initialize to prevent mid-prewarm account drift.
        if (spec.launchAccount && spec.launchAccount.current() !== prewarmLaunchAccountId) {
          throw new Error('standby acp launch account changed during initialize')
        }
        if (
          prewarmAuthRevision !== null &&
          antigravityAgyOrcaHomeRevision() !== prewarmAuthRevision
        ) {
          throw new Error('standby acp auth revision changed during initialize')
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
  return started ? { started, slotKey: key } : { started }
}
