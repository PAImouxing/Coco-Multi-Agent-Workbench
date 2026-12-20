import type { AgentSessionAccountKind } from '../../../../shared/agent-session/failures/agent-session-availability'
import { codexMessageInputOptions } from '../../../../shared/agent-session/options/codex-message-compiler'
import { invalidateResolvedCliTarget } from '../../../agent-launch/preflight/agent-cli-version-cache'
import type { StructuredAgentSessionAcquireInput } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import type { StructuredAgentSessionProviderOpenResult } from '../../../native-chat/agent-session-wire/startup/structured-agent-session-provider-open-contract'
import type { CodexAppServerConnection } from '../../app-server/codex-app-server-connection-types'
import { recordCodexThreadReady } from '../../diagnostics/codex-timing-diagnostics'
import { codexProviderHandleLink } from '../acquisition/codex-structured-owner-identity'
import {
  CodexBackgroundTaskTracker,
  codexChildWorkSink
} from '../background-work/codex-background-task-tracker'
import type { CodexSubagentExecutions } from '../background-work/codex-subagent-executions'
import { codexAcquireCatalogAccess } from '../catalog/codex-structured-acquire-catalog'
import {
  CODEX_DEFAULT_SERVICE_TIER,
  reportedCodexThreadOptions
} from '../catalog/codex-structured-service-tier'
import {
  reportedCodexSessionOptions,
  restoredCodexSessionOptions
} from '../catalog/codex-structured-session-options'
import type { CodexJournalTranslator } from '../journal/codex-structured-journal-contracts'
import { invalidateCodexDeadPipeMcpCache } from '../launch/codex-dead-pipe-mcp'
import type { KeptCodexSnapshot } from '../threads/codex-kept-snapshot'
import type { CodexOpenedThread } from '../threads/codex-structured-thread-open'
import type { CodexDispatchEchoes } from '../turns/codex-structured-dispatch-echo'
import {
  codexSessionLifecycle,
  type CodexAcquisitionAttempt,
  type CodexSession,
  type CodexStructuredLaunch,
  type CodexStructuredSessionAdapterDeps
} from './codex-structured-session-state'
import type { CodexStructuredSessionTeardown } from './codex-structured-session-teardown'

export function invalidateCodexStartupLaunchCaches(
  launch: CodexStructuredLaunch,
  signal: AbortSignal | undefined
): void {
  if (signal?.aborted) {
    return
  }
  invalidateCodexDeadPipeMcpCache()
  invalidateResolvedCliTarget({
    program: launch.command,
    prefixArgs: launch.args,
    cwd: launch.cwd,
    env: launch.env
  })
}

export function buildOpenedCodexSession(params: {
  sessionId: string
  input: StructuredAgentSessionAcquireInput
  deps: CodexStructuredSessionAdapterDeps
  launch: CodexStructuredLaunch
  account: AgentSessionAccountKind | undefined
  connection: CodexAppServerConnection
  attempt: CodexAcquisitionAttempt
  generation: string
  opened: CodexOpenedThread
  keptTurns: KeptCodexSnapshot['turns']
  serviceTier: string | undefined
  dispatchEchoes: CodexDispatchEchoes
  translator: CodexJournalTranslator | null
  subagentExecutions: CodexSubagentExecutions
  forceCloseUnexpected: CodexStructuredSessionTeardown['forceCloseUnexpected']
  unbindReadingControl: (() => void) | undefined
}): CodexSession {
  const {
    sessionId,
    input,
    deps,
    launch,
    connection,
    attempt,
    generation,
    opened,
    keptTurns,
    serviceTier
  } = params
  const catalogAccess = codexAcquireCatalogAccess(deps, launch, sessionId)
  return {
    ...(launch.readOnly ? { readOnly: launch.readOnly } : {}),
    events: input.events,
    account: params.account,
    codexHome: launch.codexHome,
    connection,
    ...codexSessionLifecycle(input.fence, generation),
    threadId: opened.threadId,
    historyMode: opened.historyMode,
    permissions: {
      acquiredMode: input.permissionMode ?? 'ask',
      ...(opened.sandbox ? { acquiredSandbox: opened.sandbox } : {}),
      launchSandboxIntact: true,
      cwd: launch.cwd,
      ...(launch.visuals ? { visualsFolder: launch.visuals.folder } : {})
    },
    // A kept turn still running is Stop's to interrupt, as when it started live.
    activeTurnIds: new Set(
      keptTurns.flatMap((turn) =>
        turn.threadId === opened.threadId && turn.status === 'inProgress' ? [turn.turnId] : []
      )
    ),
    abortedTurnIds: new Set(),
    prompts: attempt.window.prompts,
    options: restoredCodexSessionOptions(input.options),
    reportedOptions: reportedCodexThreadOptions(opened),
    nativeDefaults: serviceTier ? { serviceTier } : {},
    appliedTurnOptions: {
      ...(opened.model ? { model: opened.model } : {}),
      ...(opened.effort ? { effort: opened.effort } : {}),
      ...(serviceTier ? { serviceTier } : {})
    },
    appliedTurnInputOptions: codexMessageInputOptions(input.options ?? {}, {
      serviceTier: CODEX_DEFAULT_SERVICE_TIER,
      interactionMode: 'default'
    }),
    appliedSettings: attempt.window.appliedSettings,
    ...(catalogAccess ? { catalogAccess } : {}),
    dispatchEchoes: params.dispatchEchoes,
    translator: params.translator,
    backgroundTasks: new CodexBackgroundTaskTracker(
      opened.threadId,
      params.subagentExecutions,
      codexChildWorkSink(sessionId, deps, input.events)
    ),
    forceCloseUnexpected: (reason) =>
      params.forceCloseUnexpected(sessionId, input.fence, generation, reason),
    ...(params.unbindReadingControl ? { unbindReadingControl: params.unbindReadingControl } : {})
  }
}

export function finalizeCodexOpenResult(params: {
  sessionId: string
  connection: CodexAppServerConnection
  session: CodexSession
  opened: Pick<CodexOpenedThread, 'threadId' | 'supersededThreadId'>
  resumeThreadId: string | null
  fence: number
  deps: CodexStructuredSessionAdapterDeps
  initializeMs: number
  threadOpenMs: number
  openStartedAt: number
  keptRunning: boolean
}): StructuredAgentSessionProviderOpenResult {
  const { sessionId, connection, session, opened, resumeThreadId, fence, deps } = params
  const { threadId, supersededThreadId } = opened
  recordCodexThreadReady({
    sessionId,
    ...(connection.launchPath ? { path: connection.launchPath } : {}),
    ...(connection.connectDurationMs !== undefined
      ? { connectMs: connection.connectDurationMs }
      : {}),
    initializeMs: params.initializeMs,
    threadOpenMs: params.threadOpenMs,
    openTotalMs: Math.max(0, Date.now() - params.openStartedAt),
    resumed: !supersededThreadId && resumeThreadId !== null,
    keptRunning: params.keptRunning
  })
  return {
    link: codexProviderHandleLink({
      threadId,
      ...(supersededThreadId
        ? { resumed: false, supersedesThreadId: supersededThreadId }
        : { resumed: resumeThreadId !== null }),
      fence,
      linkId: deps.mintLinkId?.(),
      observedAt: deps.now?.() ?? Date.now()
    }),
    reportedOptions: reportedCodexSessionOptions(session)
  }
}
