import { stat } from 'node:fs/promises'
import type { StructuredAgentId } from '../../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import type { AgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { withCliRuntimeOnPathAsync } from '../../../../shared/shell/command-resolution/node-cli-command-async-resolution'
import { pathEnvRelativeTo } from '../../../../shared/shell/command-resolution/node-cli-command-resolution'
import { acpLaunchSpecFor } from '../../../acp/launch/acp-launch-registry'
import { openStandbyCodexAppServerConnection } from '../../../codex/app-server/codex-app-server-connection'
import { getSystemCodexHomePath } from '../../../codex/configuration/homes/codex-home-paths'
import { codexStructuredLaunchArgs } from '../../../codex/structured/launch/codex-structured-launch-args'
import { codexOrcaHooksOffArgs } from '../../../codex/structured/launch/codex-structured-orca-hooks-off'
import { resolveStructuredAgentCommandAsync } from '../../../native-chat/agent-launch/structured-agent-command-resolution'
import { structuredAgentConfiguredArgs } from '../../../native-chat/agent-launch/structured-agent-configured-args'
import type { AgentModelCatalogService } from '../../../native-chat/agent-model-catalog/agent-model-catalog-service-contract'
import {
  LEGACY_NATIVE_CHAT_VISUALS_DIR_ENV,
  NATIVE_CHAT_SCRATCH_DIR_ENV
} from '../../../native-chat/conversation-files/native-chat-visuals-delivery'
import {
  buildStandbyLaunchKey,
  sharedStandbyPrewarmPool
} from '../../../provider-process/standby-prewarm'
import { sealSharedToolProcessChild } from '../environment/structured-session-child-env'
import {
  resolveHostStructuredAgentLaunchEnvironment,
  type LaunchEnvironmentSettings
} from '../launch/structured-agent-launch-support'
import { openCancellableStandbyHandle, prewarmAcpStandby } from './acp-standby-prewarm'

export { openCancellableStandbyHandle } from './acp-standby-prewarm'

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
  const accountHome = await context.resolveAccountHome?.('codex').catch(() => null)
  const accountHomePath =
    accountHome && 'path' in accountHome && typeof accountHome.path === 'string'
      ? accountHome.path
      : ''
  const codexHomePath = accountHomePath || environment.CODEX_HOME || getSystemCodexHomePath()
  const userArgs = codexStructuredLaunchArgs(structuredAgentConfiguredArgs('codex', settings))
  const args = [
    ...resolved.prefixArgs,
    ...codexOrcaHooksOffArgs(codexHomePath),
    ...userArgs,
    'app-server'
  ]
  const rawEnv: Record<string, string> = {
    ...environment,
    ...(accountHomePath ? { CODEX_HOME: accountHomePath } : {})
  }
  const paired = await withCliRuntimeOnPathAsync(resolved.command, rawEnv, {
    platform: process.platform
  })
  const sealed = sealSharedToolProcessChild(paired, [
    NATIVE_CHAT_SCRATCH_DIR_ENV,
    LEGACY_NATIVE_CHAT_VISUALS_DIR_ENV
  ])
  const launch = {
    command: resolved.command,
    args,
    cwd: workDir,
    env: sealed.env,
    envToDelete: sealed.envToDelete
  }
  const key = buildStandbyLaunchKey({
    kind: 'codex',
    command: launch.command,
    args: launch.args,
    cwd: launch.cwd,
    env: launch.env,
    envToDelete: launch.envToDelete
  })
  const started = await sharedStandbyPrewarmPool.prewarm({
    key,
    kind: 'codex',
    agent: 'codex',
    create: (signal) =>
      openCancellableStandbyHandle(() => openStandbyCodexAppServerConnection(launch), signal, {
        isAlive: (standby) => !standby.connection.closed,
        close: async (standby) => {
          await standby.connection.close().catch(() => undefined)
        }
      })
  })
  return { started }
}

/**
 * Zero-token standby prewarm for Codex (win32/darwin) and shared-tool-process ACP agents.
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
    const isAcp = !isCodex && acpLaunchSpecFor(agent) !== null
    if (!isCodex && !isAcp) {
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
  await sharedStandbyPrewarmPool.clear(reason)
}

export async function disposeAllStandbyPrewarm(): Promise<void> {
  await sharedStandbyPrewarmPool.disposeAll()
}
