import { DEFAULT_CODEX_REQUEST_TIMEOUT_MS } from '../../app-server/codex-app-server-connection'
import { restateKeptCodexBackgroundWork } from '../threads/codex-kept-turn-ordinals'
import type { KeptCodexSnapshot } from '../threads/codex-kept-snapshot'
import { reopenKeptCodexState, type KeptCodexHelperLeads } from '../threads/codex-kept-reopen'
import type { AgentSessionAccountKind } from '../../../../shared/agent-session/failures/agent-session-availability'
import {
  throwIfSignalAborted,
  waitForPromiseWithSignal
} from '../../../../shared/concurrency/abort-signal-reason'
import type { StructuredAgentSessionAcquireInput } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import type {
  StructuredAgentSessionProviderOpenInput,
  StructuredAgentSessionProviderOpenResult
} from '../../../native-chat/agent-session-wire/startup/structured-agent-session-provider-open-contract'
import { initializeCodexAppServerConnection } from '../../app-server/codex-app-server-handshake'
import type { CodexAppServerConnection } from '../../app-server/codex-app-server-connection-types'
import type { CodexSubagentExecutions } from '../background-work/codex-subagent-executions'
import type { CodexDispatchEchoes } from '../turns/codex-structured-dispatch-echo'
import type { CodexJournalTranslator } from '../journal/codex-structured-journal-contracts'
import { openCodexThread } from '../threads/codex-structured-thread-open'
import { codexOpenCatchUps } from '../threads/codex-structured-thread-catch-up'
import { prepareCodexThreadSkills } from '../launch/codex-structured-skill-roots'
import { codexReadOnlyMcpOff } from '../prompts/codex-structured-read-only'
import { NATIVE_CHAT_SCRATCH_DIR_ENV } from '../../../native-chat/conversation-files/native-chat-visuals-delivery'
import { CodexSkillReport } from '../catalog/codex-structured-skill-report'
import { openedCodexServiceTier } from '../catalog/codex-structured-service-tier'
import {
  prefetchCodexConfiguredLaunchDefaults,
  readCodexConfiguredLaunchDefaults
} from '../launch/codex-configured-launch-defaults'
import {
  assertCodexConnectionOpen,
  type CodexAcquisitionRegistry,
  type CodexAcquisitionAttempt,
  type CodexSession,
  type CodexStructuredLaunch,
  type CodexStructuredSessionAdapterDeps
} from './codex-structured-session-state'
import type { CodexStructuredSessionTeardown } from './codex-structured-session-teardown'
import {
  buildOpenedCodexSession,
  finalizeCodexOpenResult,
  invalidateCodexStartupLaunchCaches
} from './codex-structured-session-open-result'

type CodexOpenContext = {
  input: StructuredAgentSessionAcquireInput
  deps: CodexStructuredSessionAdapterDeps
  launch: CodexStructuredLaunch
  account: AgentSessionAccountKind | undefined
  sessions: Map<string, CodexSession>
  acquisitions: CodexAcquisitionRegistry
  attempt: CodexAcquisitionAttempt
  connection: CodexAppServerConnection
  translator: CodexJournalTranslator | null
  dispatchEchoes: CodexDispatchEchoes
  subagentExecutions: CodexSubagentExecutions
  setPrimaryThreadId: (threadId: string) => void
  forceCloseUnexpected: CodexStructuredSessionTeardown['forceCloseUnexpected']
  unbindReadingControl?: () => void
}

/** The host owns the open promise and closes the spawned child if this rejects. */
export async function openCodexStructuredSession(
  start: CodexOpenContext,
  openInput: StructuredAgentSessionProviderOpenInput
): Promise<StructuredAgentSessionProviderOpenResult> {
  const { input, deps, launch, sessions, acquisitions, attempt, connection, translator } = start
  const sessionId = input.identity.sessionId
  const generation = attempt.acquisitionGeneration
  if (
    generation === undefined ||
    openInput.sessionId !== sessionId ||
    openInput.fence !== input.fence ||
    openInput.acquisitionGeneration !== generation
  ) {
    throw new Error('codex open does not match the spawned child')
  }
  const current = (): void => {
    throwIfSignalAborted(openInput.signal)
    if (attempt.exitError) {
      throw attempt.exitError
    }
    acquisitions.assertCurrent(sessionId, attempt)
    assertCodexConnectionOpen(connection, sessionId)
  }
  current()
  const openStartedAt = Date.now()
  const initStartedAt = Date.now()
  try {
    await waitForPromiseWithSignal(
      initializeCodexAppServerConnection(connection, null),
      openInput.signal
    )
  } catch (error) {
    invalidateCodexStartupLaunchCaches(launch, openInput.signal)
    throw error
  }
  const initializeMs = Math.max(0, Date.now() - initStartedAt)
  current()
  if (launch.cwd) {
    // Why: overlap cold-start config/read with MCP/skill setup and thread open; standby hits deduplicate.
    prefetchCodexConfiguredLaunchDefaults(connection, launch.cwd)
  }
  // Why: read-only MCP inspection and extra skill roots setup hit independent RPCs; run them concurrently.
  const [mcpOff, preparedSkills] = await waitForPromiseWithSignal(
    Promise.all([
      launch.readOnly ? codexReadOnlyMcpOff(connection, launch.cwd) : Promise.resolve(null),
      prepareCodexThreadSkills(connection, launch, {
        sessionId,
        ...(deps.logger ? { logger: deps.logger } : {})
      })
    ]),
    openInput.signal
  )
  current()
  if (!preparedSkills.rootsTaken) {
    launch.linkedSkillsRefused?.()
  }
  const mergedThreadConfig =
    mcpOff || preparedSkills.threadConfig
      ? { ...launch.threadConfig, ...mcpOff, ...preparedSkills.threadConfig }
      : launch.threadConfig
  const threadLaunch = mergedThreadConfig ? { ...launch, threadConfig: mergedThreadConfig } : launch
  const commandEnv = {
    ...launch.commandEnv,
    ...(launch.visuals ? { [NATIVE_CHAT_SCRATCH_DIR_ENV]: launch.visuals.folder } : {})
  }
  const threadOpenStartedAt = Date.now()
  let opened: Awaited<ReturnType<typeof openCodexThread>>
  try {
    opened = await waitForPromiseWithSignal(
      openCodexThread(
        connection,
        { ...threadLaunch, commandEnv },
        // Long rollout/MCP setup relies on the host ceiling and cancellation unless a timeout is supplied.
        deps.requestTimeoutMs ?? null,
        openInput.signal
      ),
      openInput.signal
    )
  } catch (error) {
    invalidateCodexStartupLaunchCaches(launch, openInput.signal)
    throw error
  }
  const threadOpenMs = Math.max(0, Date.now() - threadOpenStartedAt)
  current()
  start.setPrimaryThreadId(opened.threadId)
  attempt.window.appliedSettings.observe(opened)
  const returnedTurns = Array.isArray(opened.thread?.turns) ? opened.thread.turns : []
  // A kept app-server's output since the last ack is replayed in order instead of history catch-up.
  const keptRunning = connection.relay?.reattached === true
  // A kept run on a shared server replays nothing: it catches up from history, then reads its
  // running state (numbering, commands, helpers) as a replayed one does.
  const rebuilt = connection.relay?.rebuilt === true
  const leads: KeptCodexHelperLeads = { spawned: new Map(), working: new Map() }
  const catchUp = codexOpenCatchUps(attempt, openInput.signal, {
    connection,
    sessionId,
    subagentExecutions: start.subagentExecutions,
    assertCurrent: current,
    ...(deps.requestTimeoutMs !== undefined ? { timeoutMs: deps.requestTimeoutMs } : {}),
    ...(deps.logger ? { logger: deps.logger } : {})
  })
  if (
    !keptRunning &&
    translator &&
    input.events &&
    (returnedTurns.length > 0 || (launch.resumeThreadId !== null && !opened.supersededThreadId))
  ) {
    await waitForPromiseWithSignal(
      catchUp(input.events, opened.threadId, {
        returnedTurns,
        paginate: opened.historyMode === 'paginated' || returnedTurns.length === 0,
        liveTurns: rebuilt,
        // What it sees of its helpers leads their rebuild.
        ...(rebuilt
          ? {
              onSpawn: (child, turnId, item) =>
                leads.spawned.set(child, { threadId: opened.threadId, turnId, item }),
              onHelperCards: (cards) => Object.assign(leads, cards),
              onTurnIds: (turnIds, turnStarts) => Object.assign(leads, { turnIds, turnStarts })
            }
          : {}),
        onReceipt: (clientMessageId, providerIdentity) =>
          deps.onDispatchSettledLate?.({ sessionId, clientMessageId, providerIdentity })
      }),
      openInput.signal
    )
    current()
  }
  // The agent's own state first; the replay released after it only fills in content.
  const events = input.events
  const keptHelpers: Parameters<typeof reopenKeptCodexState>[0]['helpers'] =
    rebuilt && events
      ? {
          leads,
          executions: start.subagentExecutions,
          catchUp: (threadId, helper, onSpawn, onTurnIds, timeoutMs) =>
            catchUp(events, threadId, { liveTurns: true, helper, onSpawn, onTurnIds, timeoutMs })
        }
      : undefined
  const kept: KeptCodexSnapshot =
    (keptRunning || rebuilt) && translator
      ? await waitForPromiseWithSignal(
          reopenKeptCodexState({
            connection,
            translator,
            sessionId,
            threadId: opened.threadId,
            journal: events?.journalHistory?.() ?? null,
            timeoutMs: deps.requestTimeoutMs ?? DEFAULT_CODEX_REQUEST_TIMEOUT_MS,
            signal: openInput.signal,
            ...(keptHelpers ? { helpers: keptHelpers } : {}),
            onError: (threadId, error) =>
              deps.logger?.warn('reading a kept thread at reattach failed', {
                scope: 'codex-kept-snapshot',
                sessionId,
                threadId,
                error
              })
          }),
          openInput.signal
        )
      : { turns: [], spawns: [] }
  current()
  const keptTurns = kept.turns
  const serviceTier = await waitForPromiseWithSignal(
    openedCodexServiceTier(opened, () =>
      readCodexConfiguredLaunchDefaults(connection, deps.requestTimeoutMs, launch.cwd)
    ),
    openInput.signal
  )
  current()
  const session = buildOpenedCodexSession({
    sessionId,
    input,
    deps,
    launch,
    account: start.account,
    connection,
    attempt,
    generation,
    opened,
    keptTurns,
    serviceTier,
    dispatchEchoes: start.dispatchEchoes,
    translator,
    subagentExecutions: start.subagentExecutions,
    forceCloseUnexpected: start.forceCloseUnexpected,
    unbindReadingControl: start.unbindReadingControl
  })
  current()
  sessions.set(sessionId, session)
  for (const event of attempt.window.drain()) {
    event()
  }
  restateKeptCodexBackgroundWork(
    session.backgroundTasks,
    keptTurns,
    connection.relay?.endedWork()?.command,
    connection.relay?.openWork()?.command ?? kept.open,
    kept.spawns,
    start.subagentExecutions
  )
  kept.settleUnrebuilt?.()
  connection.relay?.releaseOutput()
  current()
  acquisitions.deleteIfCurrent(sessionId, attempt)
  session.skillReport = new CodexSkillReport({
    connection,
    cwd: launch.cwd,
    sessionId,
    isCurrent: () => sessions.get(sessionId) === session && !session.ended,
    publish: () => input.events?.publish(),
    ...(deps.requestTimeoutMs !== undefined ? { timeoutMs: deps.requestTimeoutMs } : {}),
    ...(deps.logger ? { logger: deps.logger } : {})
  })
  session.skillReport.refresh()
  return finalizeCodexOpenResult({
    sessionId,
    connection,
    session,
    opened,
    resumeThreadId: launch.resumeThreadId,
    fence: input.fence,
    deps,
    initializeMs,
    threadOpenMs,
    openStartedAt,
    keptRunning
  })
}
