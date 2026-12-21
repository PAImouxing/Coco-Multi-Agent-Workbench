import type { ProviderProcessSpawner } from '../../provider-process/provider-process-spawn'
import { spawnProcess } from '@orca/process-host'
import { spawnManagedProviderProcess } from '../../provider-process/managed-provider-process'
import { createClaudeChildTreeReaper } from '../../claude/child-process/claude-agent-sdk-exit-proof'
import type { ProviderProcessLaunch } from '../../provider-process/provider-process-launch'
import { buildCodexAppServerExitError } from './codex-app-server-exit-error'
import { withProviderSpawnAbsence } from '../../provider-process/provider-executable-missing'
import { afterProviderOutputDrains } from '../../provider-process/provider-exit-output-drain'
import { createCodexAppServerRecordDispatcher } from './codex-app-server-record-dispatch'
import { withLostProviderOutcome } from '../../provider-process/provider-process-exit-status'
import {
  attachCodexRecordReader,
  buildCodexConnectionObject,
  createCodexHandlerProxy,
  finishCodexConnectionStartup,
  tryTakeStandbyCodexConnection,
  type CodexStandbyTakeOptions,
  type StandbyCodexAppServerConnection
} from './codex-app-server-standby'
import type {
  CodexAppServerConnection,
  CodexAppServerConnectionHandlers
} from './codex-app-server-connection-types'
import {
  keptInitializeResult,
  openRelayedCodexAppServer,
  type CodexAppServerRelayAs
} from './codex-app-server-relay'
import {
  finalizeCodexConnectionLaunch,
  resolveCodexPreRequestOutcome,
  resolveRelayedOrStandbyCodexConnection,
  safeWriteCodexLine,
  sendCodexPendingRequest,
  type CodexConnectionTimingSlot
} from './codex-app-server-connection-timing'
import { providerRelayFrontPinned } from '../../provider-relay/provider-relay-front-pins'

// Structured chat needs a persistent transport for approvals and streamed turns.
export type CodexAppServerLaunch = ProviderProcessLaunch

export const DEFAULT_CODEX_REQUEST_TIMEOUT_MS = 30_000

export type { StandbyCodexAppServerConnection }

async function connectCodexAppServerWithAdopt(
  launch: CodexAppServerLaunch,
  handlers: CodexAppServerConnectionHandlers = {},
  spawnImpl: ProviderProcessSpawner,
  initialize: boolean,
  relayAs?: CodexAppServerRelayAs,
  standbyOptions?: CodexStandbyTakeOptions
): Promise<StandbyCodexAppServerConnection> {
  const connectStartedAt = Date.now()
  // Answers to this app's own requests pass a reattach's hold; everything else waits for the chat.
  let requestFloor = Number.POSITIVE_INFINITY
  const { relayed, taken, standbyMissReason } = await resolveRelayedOrStandbyCodexConnection({
    relayAs,
    initialize,
    isDefaultSpawn: spawnImpl === spawnProcess,
    allowStandby: standbyOptions?.allowStandby !== false,
    frontPinned: relayAs ? providerRelayFrontPinned(relayAs.chatKey) : false,
    connectStartedAt,
    onStandbyMiss: standbyOptions?.onStandbyMiss,
    openRelayed: (nextRelayAs) =>
      openRelayedCodexAppServer(launch, nextRelayAs, () => requestFloor),
    takeStandby: (onStandbyMiss) =>
      tryTakeStandbyCodexConnection(launch, handlers, { ...standbyOptions, onStandbyMiss })
  })
  if (taken) {
    return taken
  }
  const managed =
    relayed?.managed ??
    spawnManagedProviderProcess(launch, {
      spawnImpl,
      site: 'codex-app-server-teardown'
    })
  const { child } = managed
  // The daemon reaps a relayed agent's group itself.
  const tree = relayed
    ? undefined
    : createClaudeChildTreeReaper(child, {
        site: 'codex-app-server-child-close',
        exited: () => managed.rootVerdict === 'exited',
        supervised: managed.supervised
      })
  const reattached = relayed?.reattached === true
  const keptInitialize = reattached ? keptInitializeResult(relayed.child) : null
  requestFloor = relayed?.child.attachResult?.maxClientRequestId ?? 0

  let activeHandlers: CodexAppServerConnectionHandlers = handlers
  let preInitialized = false
  const handlerProxy = createCodexHandlerProxy(() => activeHandlers)

  // A reattached agent already saw the last app's requests; new ids start above them.
  let nextRequestId = requestFloor + 1
  let closing = false
  let closesInFlight = 0
  let exitReported = false
  // Several listeners can report one failure; preserve its first, specific cause.
  let terminalError: Error | null = null

  function buildExitError(cause?: Error, protocolFailure = false): Error {
    const error = buildCodexAppServerExitError(managed.stderrTail(), cause, protocolFailure)
    return withLostProviderOutcome(withProviderSpawnAbsence(error, managed.spawnAbsence), child)
  }

  const dispatcher = createCodexAppServerRecordDispatcher({
    handlers: handlerProxy,
    writeResponse,
    previousAppRequestsThrough: requestFloor,
    onProtocolFailure: (error) => {
      handleUnexpectedEnd(error, true)
      void managed.close()
    }
  })

  // Pending calls fail once output drained, so an answer written just before exit still settles
  // its call; the owner is notified only once root exit is proven.
  function handleUnexpectedEnd(cause?: Error, protocolFailure = false): void {
    if (!terminalError) {
      const error = buildExitError(cause, protocolFailure)
      terminalError = error
      activeHandlers.onClose?.(error)
      if (protocolFailure) {
        dispatcher.failPending(error)
      } else {
        afterProviderOutputDrains(child.stdout, () => dispatcher.failPending(error), child)
      }
    }
    withLostProviderOutcome(terminalError, child)
    if (managed.rootVerdict === 'exited' && closesInFlight === 0 && !exitReported) {
      exitReported = true
      activeHandlers.onExit?.(terminalError, { expected: closing })
    }
  }

  child.on('error', (error) => handleUnexpectedEnd(error))
  managed.onExit(() => handleUnexpectedEnd())
  child.stdin.on('error', (error) => {
    // Broken pipes invalidate the transport; during close, fail calls without claiming root exit.
    if (closing) {
      dispatcher.failPending(error)
      return
    }
    handleUnexpectedEnd(error)
    void managed.close()
  })

  const recordReader = attachCodexRecordReader({
    stdout: child.stdout,
    dispatcher,
    handlers: handlerProxy,
    onFatal: (error) => {
      handleUnexpectedEnd(error, true)
      void managed.close()
    }
  })

  function sendLine(payload: Record<string, unknown>): void {
    child.stdin.write(`${JSON.stringify(payload)}\n`)
  }

  function notify(method: string, params?: Record<string, unknown>): void {
    if (managed.rootVerdict === 'exited' || terminalError) {
      return
    }
    // The kept or pre-initialized standby agent was already initialized before chat takeover.
    if ((keptInitialize !== null || preInitialized) && method === 'initialized') {
      return
    }
    try {
      sendLine(params === undefined ? { method } : { method, params })
    } catch {
      // Fire-and-forget; the next request surfaces a dead child.
    }
  }

  function request(
    method: string,
    params?: Record<string, unknown>,
    options: { timeoutMs?: number | null; onReply?: (result?: unknown) => void } = {}
  ): Promise<unknown> {
    const immediate = resolveCodexPreRequestOutcome({
      method,
      closing,
      terminalError,
      exited: managed.rootVerdict === 'exited',
      keptInitialize,
      preInitialized,
      buildExitError
    })
    if (immediate) {
      return immediate
    }
    const id = nextRequestId++
    const timeoutMs =
      options.timeoutMs === undefined ? DEFAULT_CODEX_REQUEST_TIMEOUT_MS : options.timeoutMs
    return sendCodexPendingRequest({
      id,
      method,
      reqParams: params,
      timeoutMs,
      onReply: options.onReply,
      addPending: dispatcher.addPending,
      timeOutPending: dispatcher.timeOutPending,
      deletePending: dispatcher.deletePending,
      sendLine
    })
  }

  function writeResponse(payload: Record<string, unknown>): void {
    safeWriteCodexLine({
      exited: managed.rootVerdict === 'exited',
      terminalError,
      stdin: child.stdin,
      payload
    })
  }

  function close(): Promise<boolean> {
    if (!closing) {
      activeHandlers.onClose?.(terminalError ?? new Error('codex app-server connection closed'))
    }
    closing ||= managed.rootVerdict !== 'exited'
    closesInFlight += 1
    return managed
      .close(tree)
      .then((result) => {
        if (result.root === 'exited' && !exitReported) {
          exitReported = true
          activeHandlers.onExit?.(terminalError ?? buildExitError(), { expected: closing })
        }
        dispatcher.failPending(new Error('codex app-server connection closed'))
        return result.root === 'exited' || result.killDelivered === true
      })
      .finally(() => {
        closesInFlight -= 1
        if (managed.rootVerdict === 'exited') {
          handleUnexpectedEnd()
        }
      })
  }

  let connectionTiming: CodexConnectionTimingSlot = {}
  const connection = buildCodexConnectionObject({
    managed,
    isClosed: () => closing || managed.rootVerdict === 'exited' || terminalError !== null,
    request,
    notify,
    writeResponse,
    pauseReading: recordReader.pause,
    resumeReading: recordReader.resume,
    close,
    relayed,
    getTiming: () => connectionTiming
  })

  preInitialized = await finishCodexConnectionStartup({
    child,
    connection,
    initialize,
    launch,
    onSpawned: (pid) => activeHandlers.onSpawned?.(pid),
    close,
    buildExitError
  })
  return finalizeCodexConnectionLaunch({
    relayed: Boolean(relayed),
    reattached,
    initialize,
    connectStartedAt,
    sessionId: relayAs?.chatKey,
    ...(standbyMissReason ? { standbyMissReason } : {}),
    setTiming: (next) => {
      connectionTiming = next
    },
    connection,
    getPid: () => child.pid,
    setHandlers: (next) => {
      activeHandlers = next
    }
  })
}

export const openStandbyCodexAppServerConnection = (
  launch: CodexAppServerLaunch,
  spawnImpl: ProviderProcessSpawner = spawnProcess
): Promise<StandbyCodexAppServerConnection> =>
  connectCodexAppServerWithAdopt(launch, {}, spawnImpl, true)

export const spawnCodexAppServerConnection = (
  launch: CodexAppServerLaunch,
  handlers: CodexAppServerConnectionHandlers = {},
  spawnImpl: ProviderProcessSpawner = spawnProcess,
  standbyOptions?: CodexStandbyTakeOptions
): Promise<CodexAppServerConnection> =>
  connectCodexAppServerWithAdopt(
    launch,
    handlers,
    spawnImpl,
    false,
    undefined,
    standbyOptions
  ).then((res) => res.connection)

export function spawnRelayedCodexAppServerConnection(
  relayAs: CodexAppServerRelayAs,
  standbyOptions?: CodexStandbyTakeOptions
): typeof spawnCodexAppServerConnection {
  return (launch, handlers = {}) =>
    connectCodexAppServerWithAdopt(
      launch,
      handlers,
      spawnProcess,
      false,
      relayAs,
      standbyOptions
    ).then((res) => res.connection)
}

export const openCodexAppServerConnection = (
  launch: CodexAppServerLaunch,
  handlers: CodexAppServerConnectionHandlers = {},
  spawnImpl: ProviderProcessSpawner = spawnProcess
): Promise<CodexAppServerConnection> =>
  connectCodexAppServerWithAdopt(launch, handlers, spawnImpl, true).then((res) => res.connection)
