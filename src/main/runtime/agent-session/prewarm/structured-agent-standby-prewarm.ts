import { stat } from 'node:fs/promises'
import type { StructuredAgentId } from '../../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import type { AgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { withCliRuntimeOnPathAsync } from '../../../../shared/shell/command-resolution/node-cli-command-async-resolution'
import { pathEnvRelativeTo } from '../../../../shared/shell/command-resolution/node-cli-command-resolution'
import { acpLaunchSpecFor } from '../../../acp/launch/acp-launch-registry'
import {
  onCliBinaryFingerprintChanged,
  resolveCliBinaryFingerprint
} from '../../../agent-launch/preflight/agent-cli-version-cache'
import { AGY_HOST_SELECTION } from '../../../antigravity/agy-account-selection'
import { onAntigravityAgyOrcaHomeChanged } from '../../../antigravity/antigravity-chat-route'
import { openStandbyCodexAppServerConnection } from '../../../codex/app-server/codex-app-server-connection'
import { prefetchCodexConfiguredLaunchDefaults } from '../../../codex/structured/launch/codex-configured-launch-defaults'
import {
  buildCodexAppServerArgs,
  buildCodexBaseLaunchEnv,
  buildCodexInheritedEnvToDelete,
  resolveCodexHomePath
} from '../../../codex/structured/launch/codex-structured-launch-spec'
import { resolveStructuredAgentCommandAsync } from '../../../native-chat/agent-launch/structured-agent-command-resolution'
import { structuredAgentConfiguredArgs } from '../../../native-chat/agent-launch/structured-agent-configured-args'
import type { AgentModelCatalogService } from '../../../native-chat/agent-model-catalog/agent-model-catalog-service-contract'
import {
  buildStandbyLaunchKey,
  sharedStandbyPrewarmPool
} from '../../../provider-process/standby-prewarm'
import {
  hasEffectiveStandbyCredentials,
  serializeStandbyPathKey,
  STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS
} from '../../../provider-process/standby-launch-key'
import { sealSharedToolProcessChild } from '../environment/structured-session-child-env'
import {
  resolveHostStructuredAgentLaunchEnvironment,
  type LaunchEnvironmentSettings
} from '../launch/structured-agent-launch-support'
import { openCancellableStandbyHandle, prewarmAcpStandby } from './acp-standby-prewarm'
import {
  buildCodexStandbySpecCacheKey,
  getCachedCodexStandbySpec,
  invalidateCodexStandbyLaunchCache,
  setCachedCodexStandbySpec
} from './codex-standby-launch-cache'

export { openCancellableStandbyHandle } from './acp-standby-prewarm'

// Why: drop warmed standby CLI processes immediately once a probed binary or shim target upgrades.
onCliBinaryFingerprintChanged(() => {
  invalidateCodexStandbyLaunchCache()
  void sharedStandbyPrewarmPool.clear('cli-binary-changed')
})
// Why: Antigravity accounts share a login directory; any account or auth switch must immediately invalidate standby.
AGY_HOST_SELECTION.onChanged(() => {
  void sharedStandbyPrewarmPool.clear('antigravity-account-changed')
})
onAntigravityAgyOrcaHomeChanged(() => {
  void sharedStandbyPrewarmPool.clear('antigravity-auth-changed')
})

export type StandbyPrewarmRequest = {
  agent: string
  workDir: string
  permissionMode?: 'ask' | 'auto'
}

export type StandbyPrewarmResult = {
  started: boolean
  reason?: string
}

export type StandbyPrewarmHostContext = {
  getSettings: () => LaunchEnvironmentSettings
  resolveAccountHome?: (agent: StructuredAgentId) => Promise<AgentSessionAccountHome>
  getModelCatalog?: () => Promise<Pick<AgentModelCatalogService, 'read'> | undefined>
}

async function isExistingDirectory(dirPath: string): Promise<boolean> {
  const clean = dirPath.trim()
  if (!clean) {
    return false
  }
  try {
    return (await stat(clean)).isDirectory()
  } catch {
    return false
  }
}

async function isCatalogMarkedUnavailable(
  context: StandbyPrewarmHostContext,
  agent: string
): Promise<boolean> {
  try {
    const catalog = await context.getModelCatalog?.()
    if (!catalog) {
      return false
    }
    const result = await catalog.read({ agent, savedOnly: true })
    return Boolean(result && 'unavailable' in result && result.unavailable)
  } catch {
    return false
  }
}

async function prewarmCodexStandby(
  workDir: string,
  context: StandbyPrewarmHostContext
): Promise<StandbyPrewarmResult> {
  // Linux reads /proc/<pid>/environ for ORCA_AGENT_SESSION_SPAWN_TOKEN, which requires per-chat spawn env.
  if (process.platform === 'linux') {
    return { started: false, reason: 'linux-spawn-token-required' }
  }
  const settings = context.getSettings()
  const accountHome = await context.resolveAccountHome?.('codex').catch(() => null)
  const accountHomePath =
    accountHome && 'path' in accountHome && typeof accountHome.path === 'string'
      ? accountHome.path
      : ''
  const cacheKey = buildCodexStandbySpecCacheKey({ workDir, accountHomePath, settings })
  let cachedSpec = getCachedCodexStandbySpec(cacheKey)
  if (!cachedSpec) {
    const environment = await resolveHostStructuredAgentLaunchEnvironment('codex', settings)
    const pathEnv = pathEnvRelativeTo(environment.PATH ?? environment.Path, workDir)
    const homePath = environment.HOME ?? environment.USERPROFILE
    const resolved = await resolveStructuredAgentCommandAsync('codex', settings, {
      pathEnv,
      ...(homePath ? { homePath } : {})
    })
    // Why: a custom wrapper command may depend on per-chat state; only prewarm standard Codex binaries.
    if (resolved.configuredProgram) {
      return { started: false, reason: 'custom-command' }
    }
    const codexHomePath = resolveCodexHomePath(accountHomePath, environment)
    const { args } = await buildCodexAppServerArgs({
      prefixArgs: resolved.prefixArgs,
      codexHome: codexHomePath,
      rawLaunchArgs: structuredAgentConfiguredArgs('codex', settings)
    })
    const rawEnv = buildCodexBaseLaunchEnv({ environment, accountHomePath })
    const paired = await withCliRuntimeOnPathAsync(resolved.command, rawEnv, {
      platform: process.platform
    })
    const sealed = sealSharedToolProcessChild(paired, [
      ...buildCodexInheritedEnvToDelete({ hasVisuals: false }),
      ...STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS
    ])
    const launch = {
      command: resolved.command,
      args,
      cwd: workDir,
      env: sealed.env,
      envToDelete: sealed.envToDelete
    }
    if (hasEffectiveStandbyCredentials(launch, process.env)) {
      return { started: false, reason: 'session-credentials-present' }
    }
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
      kind: 'codex',
      command: launch.command,
      args: launch.args,
      cwd: launch.cwd,
      env: launch.env,
      envToDelete: launch.envToDelete,
      accountHomeKey: serializeStandbyPathKey(codexHomePath),
      binaryFingerprint: binaryFingerprint.fingerprint
    })
    cachedSpec = {
      launch,
      codexHomePath,
      binaryFingerprint: binaryFingerprint.fingerprint,
      key
    }
    setCachedCodexStandbySpec(cacheKey, cachedSpec)
  }
  const { launch, key } = cachedSpec
  const started = await sharedStandbyPrewarmPool.prewarm({
    key,
    kind: 'codex',
    agent: 'codex',
    create: (signal) =>
      openCancellableStandbyHandle(
        async () => {
          const standby = await openStandbyCodexAppServerConnection(launch)
          prefetchCodexConfiguredLaunchDefaults(standby.connection, workDir)
          return standby
        },
        signal,
        {
          isAlive: (standby) => !standby.connection.closed,
          close: async (standby) => {
            await standby.connection.close().catch(() => undefined)
          }
        }
      )
  })
  return { started }
}

/**
 * Zero-process, zero-token preflight prewarm for Claude Code: warms shell env, CLI path/shim
 * resolution, and binary fingerprint caches without spawning `claude` or any CLI subprocess.
 */
async function prewarmClaudeStandby(
  workDir: string,
  context: StandbyPrewarmHostContext
): Promise<StandbyPrewarmResult> {
  await sharedStandbyPrewarmPool.clear('claude-preflight')
  const settings = context.getSettings()
  // Why: Claude prewarm must stay strictly zero-subprocess even on cold shell-env cache.
  const environment = await resolveHostStructuredAgentLaunchEnvironment('claude', settings, {
    cachedOnly: true
  })
  const pathEnv = pathEnvRelativeTo(environment.PATH ?? environment.Path, workDir)
  const homePath = environment.HOME ?? environment.USERPROFILE
  const resolved = await resolveStructuredAgentCommandAsync('claude', settings, {
    pathEnv,
    ...(homePath ? { homePath } : {})
  })
  // Why: custom wrapper commands may depend on per-chat state; only prewarm standard Claude binaries.
  if (resolved.configuredProgram) {
    return { started: false, reason: 'custom-command' }
  }
  const paired = await withCliRuntimeOnPathAsync(resolved.command, environment, {
    platform: process.platform
  })
  const binaryFingerprint = await resolveCliBinaryFingerprint({
    program: resolved.command,
    prefixArgs: resolved.prefixArgs,
    cwd: workDir,
    env: paired
  })
  if (!binaryFingerprint) {
    return { started: false, reason: 'unverified-binary' }
  }
  return { started: true, reason: 'preflight-cached' }
}

/**
 * Zero-token standby prewarm for Codex (win32/darwin), shared-tool-process ACP agents,
 * and zero-process preflight warming for Claude Code.
 * Never throws or prompts UI on missing CLI, signed-out accounts, web agents, or missing project dirs.
 */
export async function prewarmStructuredAgentStandby(
  request: StandbyPrewarmRequest,
  context: StandbyPrewarmHostContext
): Promise<StandbyPrewarmResult> {
  try {
    const agent = request.agent?.trim().toLowerCase() ?? ''
    if (!agent || !(await isExistingDirectory(request.workDir))) {
      await sharedStandbyPrewarmPool.clear('invalid-target')
      return { started: false, reason: 'invalid-target' }
    }
    const isCodex = agent === 'codex'
    const isClaude = agent === 'claude'
    const isAcp = !isCodex && !isClaude && acpLaunchSpecFor(agent) !== null
    if (!isCodex && !isClaude && !isAcp) {
      await sharedStandbyPrewarmPool.clear('unsupported')
      return { started: false, reason: 'unsupported' }
    }
    if (await isCatalogMarkedUnavailable(context, agent)) {
      await sharedStandbyPrewarmPool.clear('unavailable')
      return { started: false, reason: 'unavailable' }
    }
    if (isCodex) {
      return await prewarmCodexStandby(request.workDir, context)
    }
    if (isClaude) {
      return await prewarmClaudeStandby(request.workDir, context)
    }
    return await prewarmAcpStandby(
      agent,
      request.workDir,
      request.permissionMode === 'auto' ? 'auto' : 'ask',
      context
    )
  } catch {
    return { started: false, reason: 'not-ready' }
  }
}

export async function clearStructuredAgentStandby(reason?: string): Promise<void> {
  invalidateCodexStandbyLaunchCache()
  await sharedStandbyPrewarmPool.clear(reason)
}

export async function disposeAllStandbyPrewarm(): Promise<void> {
  invalidateCodexStandbyLaunchCache()
  await sharedStandbyPrewarmPool.disposeAll()
}
