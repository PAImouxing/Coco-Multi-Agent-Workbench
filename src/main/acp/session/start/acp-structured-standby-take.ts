import type { AcpAgentConnection } from '../../process/acp-agent-connection'
import { createAcpAgentConnection } from '../../process/acp-agent-connection'
import type { AcpStructuredLaunch } from '../../launch/acp-structured-launch-resolution'
import type { AcpRelayedProcess } from '../../process/acp-kept-agent'
import { createOpenCodeAcpConnection } from '../../../opencode/acp/opencode-acp-connection'
import { resolveCliBinaryFingerprint } from '../../../agent-launch/preflight/agent-cli-version-cache'
import { antigravityAgyOrcaHomeRevision } from '../../../antigravity/antigravity-chat-route'
import {
  buildStandbyLaunchKey,
  sharedStandbyPrewarmPool,
  type StandbyHandle
} from '../../../provider-process/standby-prewarm'
import {
  resolveIsolatedAcpStandbyEnv,
  serializeStandbyAccountHomeKey
} from '../../../provider-process/standby-launch-key'
import type { AcpStructuredSessionAdapterDeps } from '../acp-structured-session-adapter-deps'

export type AcpStandbyTakeResult = {
  standbyHandle: StandbyHandle<AcpAgentConnection> | null
  standbyMissReason?: string
  claimedLaunchAccountId: string | null
  claimedAuthRevision: number | null
  usesLaunchAccount: boolean
}

export async function tryTakeAcpStandbyConnection(input: {
  deps: AcpStructuredSessionAdapterDeps
  launch: AcpStructuredLaunch
  acquireLaunchAccountHome: unknown
  signal?: AbortSignal
  relayed: AcpRelayedProcess | null
  permissionMode: 'ask' | 'auto'
  processLaunch: {
    command: string
    args: string[]
    cwd: string
    env?: Record<string, string>
    envToDelete?: readonly string[]
  }
  beforeSpawn: <T>(promise: Promise<T>) => Promise<T>
}): Promise<AcpStandbyTakeResult> {
  const { deps, launch, relayed, permissionMode, processLaunch, beforeSpawn } = input
  const { spec } = launch
  const usesStandardConnector =
    deps.connect === createAcpAgentConnection || deps.connect === createOpenCodeAcpConnection
  const isolatedStandbyEnv = usesStandardConnector
    ? resolveIsolatedAcpStandbyEnv({
        agent: spec.agent,
        sharedToolProcess: Boolean(spec.sharedToolProcess),
        env: processLaunch.env,
        envToDelete: processLaunch.envToDelete,
        hasAppBoundGrants: Boolean(launch.appBoundGrants),
        hasMcpServers: Boolean(launch.mcpServers && launch.mcpServers.length > 0),
        hasKept: Boolean(launch.kept),
        hasRelayed: Boolean(relayed),
        hasToolFree: Boolean(launch.toolFree),
        hasRelease: Boolean(launch.release)
      })
    : null

  const usesLaunchAccount =
    Boolean(spec.launchAccount) && spec.launchAccount?.usedBy?.(launch) !== false
  if (!isolatedStandbyEnv) {
    const standbyMissReason = !usesStandardConnector
      ? 'custom_connector'
      : relayed
        ? 'relayed'
        : launch.mcpServers && launch.mcpServers.length > 0
          ? 'mcp_servers_present'
          : 'isolation_rejected'
    return {
      standbyHandle: null,
      standbyMissReason,
      claimedLaunchAccountId: null,
      claimedAuthRevision: null,
      usesLaunchAccount
    }
  }

  let claimedLaunchAccountId: string | null = null
  let claimedAuthRevision: number | null = null
  let launchAccountKey: string | undefined
  let accountIdentityVerified = true
  if (usesLaunchAccount && spec.launchAccount) {
    const prepared = launch.preparedAccount
    if (prepared && 'foreign' in prepared) {
      accountIdentityVerified = false
    } else {
      claimedLaunchAccountId = prepared?.target ?? spec.launchAccount.current() ?? null
      if (!claimedLaunchAccountId) {
        accountIdentityVerified = false
      } else {
        claimedAuthRevision = spec.agent === 'antigravity' ? antigravityAgyOrcaHomeRevision() : null
        launchAccountKey = `${claimedLaunchAccountId}:${claimedAuthRevision ?? ''}`
      }
    }
  }
  if (!accountIdentityVerified) {
    return {
      standbyHandle: null,
      standbyMissReason: 'account_unverified',
      claimedLaunchAccountId,
      claimedAuthRevision,
      usesLaunchAccount
    }
  }

  const binaryFingerprint = await beforeSpawn(
    resolveCliBinaryFingerprint({
      program: processLaunch.command,
      prefixArgs: processLaunch.args,
      cwd: processLaunch.cwd,
      env: processLaunch.env
    })
  )
  if (!binaryFingerprint) {
    return {
      standbyHandle: null,
      standbyMissReason: 'unverified_binary',
      claimedLaunchAccountId,
      claimedAuthRevision,
      usesLaunchAccount
    }
  }

  const accountHomeForKey =
    launch.accountHome ?? launch.launchedAccountHome ?? input.acquireLaunchAccountHome
  const standbyKey = buildStandbyLaunchKey({
    kind: 'acp',
    command: processLaunch.command,
    args: processLaunch.args,
    cwd: processLaunch.cwd,
    env: isolatedStandbyEnv.env,
    envToDelete: isolatedStandbyEnv.envToDelete,
    accountHomeKey: serializeStandbyAccountHomeKey(accountHomeForKey),
    ...(launchAccountKey !== undefined ? { launchAccountKey } : {}),
    permissionMode,
    binaryFingerprint: binaryFingerprint.fingerprint
  })
  const taken = await beforeSpawn(
    sharedStandbyPrewarmPool.takeWithReason<AcpAgentConnection>(standbyKey, 'acp', input.signal)
  )
  if (!taken.handle) {
    return {
      standbyHandle: null,
      standbyMissReason: taken.missReason,
      claimedLaunchAccountId,
      claimedAuthRevision,
      usesLaunchAccount
    }
  }
  if (taken.handle.value.closed || taken.handle.value.exited) {
    await taken.handle.dispose().catch(() => undefined)
    return {
      standbyHandle: null,
      standbyMissReason: 'dead_handle',
      claimedLaunchAccountId,
      claimedAuthRevision,
      usesLaunchAccount
    }
  }
  return {
    standbyHandle: taken.handle,
    claimedLaunchAccountId,
    claimedAuthRevision,
    usesLaunchAccount
  }
}
