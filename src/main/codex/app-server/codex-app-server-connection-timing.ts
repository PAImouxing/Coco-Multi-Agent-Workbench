import { withProviderRequestTimeout } from '../../provider-process/provider-request-timeout'
import { CodexAppServerTimeoutError } from './codex-app-server-session'
import type {
  CodexAppServerConnection,
  CodexAppServerConnectionHandlers
} from './codex-app-server-connection-types'
import {
  recordCodexConnectDone,
  type CodexConnectionPath
} from '../diagnostics/codex-timing-diagnostics'
import type { CodexAppServerRelayAs, OpenedCodexRelay } from './codex-app-server-relay'

export type CodexConnectionTimingSlot = {
  launchPath?: CodexConnectionPath
  connectDurationMs?: number
}

export function safeWriteCodexLine(params: {
  exited: boolean
  terminalError: Error | null
  stdin: { destroyed: boolean; writable: boolean; write: (chunk: string) => unknown }
  payload: Record<string, unknown>
}): void {
  if (params.exited || params.terminalError || params.stdin.destroyed || !params.stdin.writable) {
    return
  }
  try {
    params.stdin.write(`${JSON.stringify(params.payload)}\n`)
  } catch {
    // The turn that asked is already gone with the child.
  }
}

export function resolveCodexPreRequestOutcome(params: {
  method: string
  closing: boolean
  terminalError: Error | null
  exited: boolean
  keptInitialize: unknown
  preInitialized: boolean
  buildExitError: () => Error
}): Promise<unknown> | null {
  if (params.closing) {
    return Promise.reject(new Error(`codex app-server connection is closed (${params.method})`))
  }
  if (params.terminalError) {
    return Promise.reject(params.terminalError)
  }
  if (params.exited) {
    return Promise.reject(params.buildExitError())
  }
  if (params.keptInitialize !== null && params.method === 'initialize') {
    return Promise.resolve(params.keptInitialize)
  }
  if (params.preInitialized && params.method === 'initialize') {
    return Promise.resolve({})
  }
  return null
}

export function buildCodexRequestTimeoutError(method: string, timeoutMs: number): Error {
  return withProviderRequestTimeout(
    new CodexAppServerTimeoutError(`codex app-server ${method} exceeded ${timeoutMs}ms`),
    { method, timeoutMs }
  )
}

export function sendCodexPendingRequest(params: {
  id: number
  method: string
  reqParams?: Record<string, unknown>
  timeoutMs: number | null
  onReply?: (result?: unknown) => void
  addPending: (
    id: number,
    entry: {
      method: string
      resolve: (value: unknown) => void
      reject: (reason?: unknown) => void
      timer: ReturnType<typeof setTimeout> | undefined
      onReply?: (result?: unknown) => void
    }
  ) => void
  timeOutPending: (id: number) => void
  deletePending: (id: number) => void
  sendLine: (payload: Record<string, unknown>) => void
}): Promise<unknown> {
  const {
    id,
    method,
    reqParams,
    timeoutMs,
    onReply,
    addPending,
    timeOutPending,
    deletePending,
    sendLine
  } = params
  return new Promise<unknown>((resolve, reject) => {
    const timer =
      timeoutMs === null
        ? undefined
        : setTimeout(() => {
            timeOutPending(id)
            reject(buildCodexRequestTimeoutError(method, timeoutMs))
          }, timeoutMs)
    addPending(id, { method, resolve, reject, timer, onReply })
    try {
      sendLine(reqParams === undefined ? { method, id } : { method, id, params: reqParams })
    } catch (error) {
      deletePending(id)
      clearTimeout(timer)
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
}

export function recordCodexStandbyHit(params: {
  sessionId?: string
  connectDurationMs?: number
  connectStartedAt: number
}): void {
  recordCodexConnectDone({
    ...(params.sessionId ? { sessionId: params.sessionId } : {}),
    path: 'standby_hit',
    connectMs: params.connectDurationMs ?? Math.max(0, Date.now() - params.connectStartedAt)
  })
}

export async function attemptCodexStandbyTake<
  T extends { readonly connection: CodexAppServerConnection }
>(params: {
  eligible: boolean
  sessionId?: string
  connectStartedAt: number
  onStandbyMiss?: (reason: string) => void
  take: (onStandbyMiss: (reason: string) => void) => Promise<T | null>
}): Promise<{ taken: T | null; standbyMissReason?: string }> {
  if (!params.eligible) {
    return { taken: null }
  }
  let standbyMissReason: string | undefined
  const taken = await params.take((reason) => {
    standbyMissReason = reason
    params.onStandbyMiss?.(reason)
  })
  if (taken) {
    recordCodexStandbyHit({
      sessionId: params.sessionId,
      connectDurationMs: taken.connection.connectDurationMs,
      connectStartedAt: params.connectStartedAt
    })
  }
  return { taken, ...(standbyMissReason ? { standbyMissReason } : {}) }
}

export async function resolveRelayedOrStandbyCodexConnection<
  T extends { readonly connection: CodexAppServerConnection }
>(params: {
  relayAs?: CodexAppServerRelayAs
  initialize: boolean
  isDefaultSpawn: boolean
  allowStandby: boolean
  frontPinned: boolean
  connectStartedAt: number
  onStandbyMiss?: (reason: string) => void
  openRelayed: (relayAs: CodexAppServerRelayAs) => Promise<OpenedCodexRelay | null>
  takeStandby: (onStandbyMiss: (reason: string) => void) => Promise<T | null>
}): Promise<{
  relayed: OpenedCodexRelay | null
  taken: T | null
  standbyMissReason?: string
}> {
  const { relayAs } = params
  // Why: on Windows each chat owns an isolated app-server via relayAs; reattach existing kept
  // sessions first, then let brand-new chats claim a zero-credential standby before relay spawn.
  const preferStandbyOverRelaySpawn =
    Boolean(relayAs) &&
    !params.initialize &&
    params.isDefaultSpawn &&
    params.allowStandby &&
    !relayAs?.attach &&
    !relayAs?.markers &&
    !params.frontPinned

  if (relayAs && preferStandbyOverRelaySpawn) {
    if (relayAs.only !== 'spawn') {
      const reattached = await params.openRelayed({ ...relayAs, only: 'reattach' })
      if (reattached) {
        return { relayed: reattached, taken: null }
      }
    }
    if (relayAs.only === 'reattach') {
      return { relayed: null, taken: null }
    }
    const { taken, standbyMissReason } = await attemptCodexStandbyTake({
      eligible: true,
      sessionId: relayAs.chatKey,
      connectStartedAt: params.connectStartedAt,
      onStandbyMiss: params.onStandbyMiss,
      take: params.takeStandby
    })
    if (taken) {
      return { relayed: null, taken }
    }
    const spawnedRelay = await params.openRelayed({ ...relayAs, only: 'spawn' })
    return {
      relayed: spawnedRelay,
      taken: null,
      ...(standbyMissReason ? { standbyMissReason } : {})
    }
  }

  const relayed = relayAs ? await params.openRelayed(relayAs) : null
  const { taken, standbyMissReason } = await attemptCodexStandbyTake({
    eligible: !relayed && !params.initialize && params.isDefaultSpawn,
    sessionId: relayAs?.chatKey,
    connectStartedAt: params.connectStartedAt,
    onStandbyMiss: params.onStandbyMiss,
    take: params.takeStandby
  })
  return {
    relayed,
    taken,
    ...(standbyMissReason ? { standbyMissReason } : {})
  }
}

export function finalizeCodexConnectionLaunch(params: {
  relayed: boolean
  reattached: boolean
  initialize: boolean
  connectStartedAt: number
  sessionId?: string
  standbyMissReason?: string
  setTiming: (next: CodexConnectionTimingSlot) => void
  connection: CodexAppServerConnection
  getPid: () => number | undefined
  setHandlers: (next: CodexAppServerConnectionHandlers) => void
}) {
  const launchPath: CodexConnectionPath = params.relayed
    ? params.reattached
      ? 'relay_reattach'
      : 'relay_spawn'
    : 'direct_spawn'
  const connectDurationMs = Math.max(0, Date.now() - params.connectStartedAt)
  params.setTiming({ launchPath, connectDurationMs })
  if (!params.initialize) {
    const standbyMissReason = params.standbyMissReason ?? (params.relayed ? 'relayed' : undefined)
    recordCodexConnectDone({
      ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      path: launchPath,
      connectMs: connectDurationMs,
      ...(standbyMissReason ? { standbyMissReason } : {})
    })
  }
  const adoptHandlers = async (
    nextHandlers: CodexAppServerConnectionHandlers,
    nextTiming?: { launchPath: CodexConnectionPath; connectDurationMs: number }
  ): Promise<CodexAppServerConnection> => {
    const pid = params.getPid()
    if (params.connection.closed || pid === undefined) {
      throw new Error('standby codex app-server connection is no longer alive')
    }
    params.setHandlers(nextHandlers)
    await nextHandlers.onSpawned?.(pid)
    if (nextTiming) {
      params.setTiming({
        launchPath: nextTiming.launchPath,
        connectDurationMs: nextTiming.connectDurationMs
      })
    }
    return params.connection
  }
  return { connection: params.connection, adoptHandlers }
}
