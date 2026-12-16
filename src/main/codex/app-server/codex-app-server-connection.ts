import type { ProviderProcessSpawner } from '../../provider-process/provider-process-spawn'
import { spawnProcess } from '@orca/process-host'
import { spawnManagedProviderProcess } from '../../provider-process/managed-provider-process'
import { createClaudeChildTreeReaper } from '../../claude/child-process/claude-agent-sdk-exit-proof'
import type { ProviderProcessLaunch } from '../../provider-process/provider-process-launch'
import { buildCodexAppServerExitError } from './codex-app-server-exit-error'
import { withProviderSpawnAbsence } from '../../provider-process/provider-executable-missing'
import { afterProviderOutputDrains } from '../../provider-process/provider-exit-output-drain'
import { CodexAppServerTimeoutError } from './codex-app-server-session'
import { createCodexAppServerRecordDispatcher } from './codex-app-server-record-dispatch'
import { withProviderRequestTimeout } from '../../provider-process/provider-request-timeout'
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
  // Answers to this app's own requests pass a reattach's hold; everything else waits for the chat.
  let requestFloor = Number.POSITIVE_INFINITY
  const relayed = relayAs
    ? await openRelayedCodexAppServer(launch, relayAs, () => requestFloor)
    : null
  if (!relayed && !initialize && spawnImpl === spawnProcess) {
    const taken = await tryTakeStandbyCodexConnection(launch, handlers, standbyOptions)
    if (taken) {
      return taken
    }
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

  child.on('error', (error) => {
    handleUnexpectedEnd(error)
  })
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
    if (closing) {
      return Promise.reject(new Error(`codex app-server connection is closed (${method})`))
    }
    if (terminalError) {
      return Promise.reject(terminalError)
    }
    if (managed.rootVerdict === 'exited') {
      return Promise.reject(buildExitError())
    }
    if (keptInitialize !== null && method === 'initialize') {
      return Promise.resolve(keptInitialize)
    }
    if (preInitialized && method === 'initialize') {
      return Promise.resolve({})
    }
    const id = nextRequestId++
    const timeoutMs =
      options.timeoutMs === undefined ? DEFAULT_CODEX_REQUEST_TIMEOUT_MS : options.timeoutMs
    return new Promise<unknown>((resolve, reject) => {
      // Null requests are bounded by their caller; timed requests belong to this call.
      const timer =
        timeoutMs === null
          ? undefined
          : setTimeout(() => {
              dispatcher.timeOutPending(id)
              reject(
                withProviderRequestTimeout(
                  new CodexAppServerTimeoutError(
                    `codex app-server ${method} exceeded ${timeoutMs}ms`
                  ),
                  { method, timeoutMs }
                )
              )
            }, timeoutMs)
      dispatcher.addPending(id, { method, resolve, reject, timer, onReply: options.onReply })
      try {
        sendLine(params === undefined ? { method, id } : { method, id, params })
      } catch (error) {
        dispatcher.deletePending(id)
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  function writeResponse(payload: Record<string, unknown>): void {
    if (
      managed.rootVerdict === 'exited' ||
      terminalError ||
      child.stdin.destroyed ||
      !child.stdin.writable
    ) {
      return
    }
    try {
      sendLine(payload)
    } catch {
      // The turn that asked is already gone with the child.
    }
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

  const connection = buildCodexConnectionObject({
    managed,
    isClosed: () => closing || managed.rootVerdict === 'exited' || terminalError !== null,
    request,
    notify,
    writeResponse,
    pauseReading: recordReader.pause,
    resumeReading: recordReader.resume,
    close,
    relayed
  })

  preInitialized = await finishCodexConnectionStartup({
    child,
    connection,
    initialize,
    onSpawned: (pid) => activeHandlers.onSpawned?.(pid),
    close,
    buildExitError
  })
  const adoptHandlers = async (nextHandlers: CodexAppServerConnectionHandlers) => {
    if (connection.closed || child.pid === undefined) {
      throw new Error('standby codex app-server connection is no longer alive')
    }
    activeHandlers = nextHandlers
    await nextHandlers.onSpawned?.(child.pid)
    return connection
  }
  return { connection, adoptHandlers }
}

export const openStandbyCodexAppServerConnection = (
  launch: CodexAppServerLaunch,
  spawnImpl: ProviderProcessSpawner = spawnProcess
): Promise<StandbyCodexAppServerConnection> =>
  connectCodexAppServerWithAdopt(launch, {}, spawnImpl, true)

export const spawnCodexAppServerConnection = async (
  launch: CodexAppServerLaunch,
  handlers: CodexAppServerConnectionHandlers = {},
  spawnImpl: ProviderProcessSpawner = spawnProcess,
  standbyOptions?: CodexStandbyTakeOptions
): Promise<CodexAppServerConnection> =>
  (
    await connectCodexAppServerWithAdopt(
      launch,
      handlers,
      spawnImpl,
      false,
      undefined,
      standbyOptions
    )
  ).connection

export function spawnRelayedCodexAppServerConnection(
  relayAs: CodexAppServerRelayAs,
  standbyOptions?: CodexStandbyTakeOptions
): typeof spawnCodexAppServerConnection {
  return async (launch, handlers = {}) =>
    (
      await connectCodexAppServerWithAdopt(
        launch,
        handlers,
        spawnProcess,
        false,
        relayAs,
        standbyOptions
      )
    ).connection
}

export const openCodexAppServerConnection = async (
  launch: CodexAppServerLaunch,
  handlers: CodexAppServerConnectionHandlers = {},
  spawnImpl: ProviderProcessSpawner = spawnProcess
): Promise<CodexAppServerConnection> =>
  (await connectCodexAppServerWithAdopt(launch, handlers, spawnImpl, true)).connection
