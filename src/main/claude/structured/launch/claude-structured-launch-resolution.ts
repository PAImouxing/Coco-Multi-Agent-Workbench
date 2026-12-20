import { claudeBotSessionOptions } from './claude-bot-session-options'
import { withSessionMcpToolsEnv } from '../../../mcp-servers/session-mcp-tools'
import { prepareClaudeLaunchAccount, withClaudeLaunchAccountPin } from './claude-launch-account'
import { assertStructuredAgentResolutionCurrent } from '../../../native-chat/agent-launch/structured-agent-command-resolution'
import { activeProviderContext } from '../../../../shared/agent-session/conversation-context/agent-session-provider-context'
import { getClaudeProfileRouter } from '../../../claude-accounts/profiles/routing/claude-profile-installed-router'
import { requireLegacyAgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { keptClaudeAgentAccountHome } from '../../relay/claude-kept-agent-account'
import { claudeStructuredPermissionOptions } from './claude-structured-permission-options'
import {
  agentSessionProviderHandleKey,
  agentSessionProviderHandleRoot,
  claudeProviderHandleLeafUuid
} from '../../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle-encoding'
import {
  claudeChildEnvAsync,
  claudeProbeEnvAsync,
  resolveClaudeChildEnvSources,
  type ClaudeChildEnvSources,
  type ClaudeEnvDeps
} from './claude-structured-child-env'
import { withClaudeArtifactDefault, withClaudeToolSearchDefault } from './claude-artifact-env'
import { claudeDiscoveryOptions } from './claude-discovery-options'
import { claudeInChromeDefaultArgs } from '../../configuration/claude-in-chrome-default'
import { claudeConfigDirEnvPatch } from './claude-config-dir-pin'
import { claudeOwnServerNames } from '../../../bots/bot-tools-claude'
import {
  deliverHostMcpServers,
  noteSessionIgnoresHostMcp
} from '../../../mcp-servers/session-host-mcp-delivery'
import { noteClaudeMcpConfigRefused } from '../../../mcp-servers/mcp-agent-problems'
import { resolveClaudeLaunchFlags } from './claude-structured-launch-flags'
import { withNativeChatVisualsEnv } from '../../../native-chat/conversation-files/native-chat-visuals-delivery'
import { claudeLaunchResumesTranscript } from './claude-structured-launch-home'
import type { StructuredAgentLaunchPartResolver } from '../../../runtime/agent-session/launch/structured-agent-launch-composition'
import { claudeSessionIdForOrcaSession } from '../lifecycle/claude-structured-session-id'
import {
  pendingAgentSessionRewindFork,
  type AgentSessionRewindFork
} from '../../../../shared/agent-session/lifecycle/rewind/agent-session-rewind'
import {
  CLAUDE_SESSION_STATE_EVENTS_ENV,
  CLAUDE_STRUCTURED_BASE_OPTIONS,
  type ClaudeStructuredInvocation,
  type ClaudeStructuredLaunch,
  type ClaudeStructuredLaunchPartDeps,
  type ClaudeStructuredSdkOptions
} from './claude-structured-launch-types'

export {
  CLAUDE_SESSION_STATE_EVENTS_ENV,
  CLAUDE_STRUCTURED_BASE_OPTIONS,
  type ClaudeStructuredInvocation,
  type ClaudeStructuredLaunch,
  type ClaudeStructuredLaunchPartDeps,
  type ClaudeStructuredSdkOptions
} from './claude-structured-launch-types'

/** Share binary/env resolution with catalog probes; inherited env drift heals on refresh. */
export async function resolveClaudeStructuredInvocation(
  deps: ClaudeEnvDeps & Pick<ClaudeStructuredLaunchPartDeps, 'resolveAuthPolicy'>,
  decorateEnv: (env: Record<string, string>) => Record<string, string> = (env) => env,
  /** Already resolved by a caller that needed them earlier; read again otherwise. */
  resolvedSources?: ClaudeChildEnvSources,
  options?: Parameters<typeof claudeChildEnvAsync>[2]
): Promise<ClaudeStructuredInvocation> {
  const sources = resolvedSources ?? (await resolveClaudeChildEnvSources(deps))
  assertStructuredAgentResolutionCurrent(deps.operation)
  deps.signal?.throwIfAborted()
  const auth = await deps.resolveAuthPolicy()
  assertStructuredAgentResolutionCurrent(deps.operation)
  deps.signal?.throwIfAborted()
  // Preserve proxy credentials alongside ANTHROPIC_BASE_URL for every account.
  const env = await claudeChildEnvAsync(sources, decorateEnv, options)
  assertStructuredAgentResolutionCurrent(deps.operation)
  deps.signal?.throwIfAborted()
  return { command: sources.command, prefixArgs: sources.prefixArgs, env, account: auth.account }
}

export function claudeStructuredLaunchPart(
  deps: ClaudeStructuredLaunchPartDeps
): StructuredAgentLaunchPartResolver<ClaudeStructuredLaunch> {
  return async (basis, identity) => {
    const { record } = basis
    const accountHome =
      keptClaudeAgentAccountHome(record) ?? requireLegacyAgentSessionAccountHome(record.accountHome)
    const router = getClaudeProfileRouter()
    const active = activeProviderContext(record)
    const head = active.head?.handle ?? null
    if (
      head &&
      (!identity.providerHandle ||
        agentSessionProviderHandleRoot(identity.providerHandle) !==
          agentSessionProviderHandleRoot(head))
    ) {
      throw new Error('claude durable resume identity changed before spawn')
    }
    const fork = pendingAgentSessionRewindFork(record.rewind, head?.nativeId)
    const providerSessionId = fork
      ? fork.sessionId
      : head
        ? head.nativeId
        : claudeSessionIdForOrcaSession(
            identity.sessionId,
            active.pendingClear ? record.providerContextBoundary?.operationId : undefined
          )
    const continuesChain = head?.nativeId === providerSessionId
    const cwd = await basis.launchDirectory()
    const envDeps: ClaudeEnvDeps & Pick<ClaudeStructuredLaunchPartDeps, 'resolveAuthPolicy'> = {
      ...(deps.resolveCommand ? { resolveCommand: deps.resolveCommand } : {}),
      resolveEnv: () => basis.launchEnv(),
      resolveInheritedEnv: basis.baseEnvironment,
      refreshEnvironmentAfterMiss: basis.refreshAfterMissingProgram,
      resolveWorkingDirectory: () => cwd,
      resolveAuthPolicy: deps.resolveAuthPolicy
    }
    const sources = await resolveClaudeChildEnvSources(envDeps)
    // Overlap the version probe with remaining launch preparation.
    const probeEnv = await claudeProbeEnvAsync(sources)
    const probeLaunch = {
      command: sources.command,
      prefixArgs: sources.prefixArgs,
      cwd,
      env: await withClaudeLaunchAccountPin(router, probeEnv, accountHome.path)
    }
    const [
      launchArgs,
      { thinkingDisplayArgs, visuals, promptSuggestions, refused },
      linked,
      tools
    ] = await Promise.all([
      deps.resolveLaunchArgs(),
      resolveClaudeLaunchFlags(
        { ...deps, prepareVisuals: basis.visuals },
        record.sessionId,
        probeLaunch
      ),
      basis.linkedSkills(),
      // Claude's agent runs under the terminal daemon wherever it can.
      basis.toolServers(true)
    ])
    noteClaudeMcpConfigRefused(refused.mcpConfig)
    // Refused, Orca's servers go nowhere this launch, so no list edit is this chat's.
    noteSessionIgnoresHostMcp(basis.record.sessionId, refused.mcpConfig)
    const discovery = claudeDiscoveryOptions({
      configuredArgs: launchArgs,
      ...(deps.attachmentDirectory ? { attachmentDirectory: deps.attachmentDirectory } : {}),
      visuals: visuals && {
        pluginDir: visuals.pluginDir,
        scratchDirectory: visuals.visuals.folder
      },
      linkedRoot: linked.root
    })
    const permission = claudeStructuredPermissionOptions(basis.permissionMode ?? 'ask')
    // --resume fails without a transcript; --session-id collides with an existing one.
    const leafUuid = head && continuesChain ? claudeProviderHandleLeafUuid(head) : null
    const resumes = async (claudeConfigDir: string): Promise<boolean> =>
      (head !== null || active.pendingClear) &&
      (await claudeLaunchResumesTranscript({
        router,
        leafUuid,
        providerSessionId,
        claudeConfigDir,
        recordHome: accountHome.path,
        cwd,
        hasTranscript: deps.hasTranscript
      }))
    // Fixed homes can be checked before the final account-routing recheck.
    const resumedWithoutRouter = router ? undefined : await resumes(accountHome.path)
    // Resolve auth after awaited launch preparation; account routing is rechecked below.
    const {
      command,
      prefixArgs,
      env: baseEnv
    } = await resolveClaudeStructuredInvocation(
      envDeps,
      (base) =>
        withNativeChatVisualsEnv(
          {
            ...withClaudeToolSearchDefault(withClaudeArtifactDefault(base)),
            // The turn translator relies on Claude's authoritative idle frame when no result arrives.
            [CLAUDE_SESSION_STATE_EVENTS_ENV]: '1'
          },
          visuals?.visuals ?? null
        ),
      sources,
      { runtimeOnPath: false }
    )
    const accountRecipe = await prepareClaudeLaunchAccount(router, baseEnv, accountHome.path)
    const launchHome = accountRecipe.home
    // Read the config of the account directory the spawn pins, as session acquisition does.
    const launchEnv = { ...baseEnv, ...claudeConfigDirEnvPatch(launchHome, { env: baseEnv }) }
    const chromeArgs = await claudeInChromeDefaultArgs(launchEnv, [...prefixArgs, ...launchArgs])
    const resumesTranscript = resumedWithoutRouter ?? (await resumes(launchHome))
    if (fork?.throughEntryId && !resumesTranscript) {
      // Fork sources must pass the same account-history check as resumes.
      await claudeLaunchResumesTranscript({
        router,
        leafUuid: fork.throughEntryId,
        providerSessionId: fork.sourceSessionId,
        claudeConfigDir: launchHome,
        recordHome: accountHome.path,
        cwd,
        hasTranscript: deps.hasTranscript
      })
    }
    // Refused, no host server reaches Claude, so none is recorded as Orca's or leaks its token.
    const offered = refused.mcpConfig ? tools.beside(tools.hostNames).tools : tools
    // The host list's servers the launch account's own Claude config doesn't already name.
    const delivered = await deliverHostMcpServers(record.sessionId, 'Claude Code', offered, () =>
      claudeOwnServerNames(launchEnv.CLAUDE_CONFIG_DIR?.trim() || null, cwd)
    )
    const env = withSessionMcpToolsEnv(baseEnv, delivered)
    return {
      launch: {
        pathToClaudeCodeExecutable: command,
        prefixArgs,
        account: accountRecipe.route === 'managed' ? 'managed' : 'system',
        accountRecipe,
        options: {
          ...CLAUDE_STRUCTURED_BASE_OPTIONS,
          ...permission,
          ...discovery,
          ...(await claudeBotSessionOptions(basis, linked.projects, delivered, refused)),
          ...(promptSuggestions ? { promptSuggestions } : {}),
          extraArgs: {
            ...discovery.extraArgs,
            ...CLAUDE_STRUCTURED_BASE_OPTIONS.extraArgs,
            ...permission.extraArgs,
            ...thinkingDisplayArgs,
            ...chromeArgs
          },
          // Claude owns where a resumed conversation continues; the stored leaf is Orca's bookkeeping.
          ...(resumesTranscript
            ? { resume: providerSessionId }
            : { sessionId: providerSessionId, ...(fork ? claudeRewindForkOptions(fork) : {}) })
        },
        claudeConfigDir: launchHome,
        providerSessionId,
        resumeLeafUuid: resumesTranscript ? leafUuid : null,
        resumesTranscript,
        cliFlag: async (flag, ...budget) =>
          deps.cliFlags ? deps.cliFlags.check(flag, probeLaunch, ...budget) : 'unknown',
        continuesChain,
        // A token this app's tool relay issued for this run ends with it, so the agent does too.
        ...(delivered.appBound ? { appBoundGrants: true as const } : {}),
        ...(sources.configuredProgram ? { configuredProgram: sources.configuredProgram } : {}),
        ...(fork && head && !continuesChain
          ? { forkedFromKey: agentSessionProviderHandleKey(head) }
          : {})
      },
      env,
      inheritedEnvToDelete: refused.envToDelete,
      // The agent runtime follows Orca's CLI directory on PATH so another orca cannot shadow it.
      cliRuntimeCommand: command
    }
  }
}

/** Until Claude writes the rewind's session, each launch forks it from the kept conversation. */
function claudeRewindForkOptions(
  fork: AgentSessionRewindFork
): Pick<ClaudeStructuredSdkOptions, 'resume' | 'resumeSessionAt' | 'forkSession'> {
  return fork.throughEntryId
    ? { resume: fork.sourceSessionId, resumeSessionAt: fork.throughEntryId, forkSession: true }
    : {}
}
