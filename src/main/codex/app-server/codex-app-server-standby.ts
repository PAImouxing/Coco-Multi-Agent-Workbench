import { awaitProviderChildSpawn } from '../../provider-process/provider-child'
import { resolveCliBinaryFingerprint } from '../../agent-launch/preflight/agent-cli-version-cache'
import {
  buildStandbyLaunchKey,
  sharedStandbyPrewarmPool
} from '../../provider-process/standby-prewarm'
import {
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV,
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV
} from '../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import type { ProviderProcessLaunch } from '../../provider-process/provider-process-launch'
import type { ManagedProviderProcess } from '../../provider-process/managed-provider-process'
import type {
  CodexAppServerConnection,
  CodexAppServerConnectionHandlers
} from './codex-app-server-connection-types'
import type { CodexConnectionPath } from '../diagnostics/codex-timing-diagnostics'
import { createCodexRecordReader } from './codex-agent-message-delta-merging'
import type { createCodexAppServerRecordDispatcher } from './codex-app-server-record-dispatch'
import { initializeCodexAppServerConnection } from './codex-app-server-handshake'
import { CodexAppServerHandshakeExitUnprovenError } from './codex-app-server-handshake-exit-proof'
import type { OpenedCodexRelay } from './codex-app-server-relay'
import {
  CodexAppServerTimeoutError,
  CodexAppServerUnsupportedError
} from './codex-app-server-session'

export type StandbyCodexAppServerConnection = {
  readonly connection: CodexAppServerConnection
  adoptHandlers: (
    nextHandlers: CodexAppServerConnectionHandlers,
    timing?: { launchPath: CodexConnectionPath; connectDurationMs: number }
  ) => Promise<CodexAppServerConnection>
}

export function createCodexHandlerProxy(
  read: () => CodexAppServerConnectionHandlers
): CodexAppServerConnectionHandlers {
  return {
    get onNotification() {
      return read().onNotification
    },
    get onServerRequest() {
      return read().onServerRequest
    },
    get onUnhandledFrame() {
      return read().onUnhandledFrame
    },
    get onExit() {
      return read().onExit
    },
    get onClose() {
      return read().onClose
    },
    get onSpawned() {
      return read().onSpawned
    }
  }
}

export function attachCodexRecordReader(input: {
  stdout: ManagedProviderProcess['child']['stdout']
  dispatcher: ReturnType<typeof createCodexAppServerRecordDispatcher>
  handlers: CodexAppServerConnectionHandlers
  onFatal: (error: Error) => void
}) {
  return createCodexRecordReader({
    stdout: input.stdout,
    onRecord: (parsed, line) => {
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        input.handlers.onUnhandledFrame?.('frame:invalid-json', line)
        return
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: guarded non-null, non-array object record above
      input.dispatcher.dispatch(parsed as Record<string, unknown>)
    },
    onRejected: (rejected) => {
      if (rejected.kind === 'invalid-json') {
        input.handlers.onUnhandledFrame?.('frame:invalid-json', rejected.line)
      } else {
        input.dispatcher.rejectOversized(rejected)
      }
    },
    onFatal: input.onFatal
  })
}

export function buildCodexConnectionObject(input: {
  managed: ManagedProviderProcess
  isClosed: () => boolean
  request: CodexAppServerConnection['request']
  notify: CodexAppServerConnection['notify']
  writeResponse: (payload: Record<string, unknown>) => void
  pauseReading: () => void
  resumeReading: () => void
  close: () => Promise<boolean>
  relayed: OpenedCodexRelay | null
  getTiming?: () => { launchPath?: CodexConnectionPath; connectDurationMs?: number }
}): CodexAppServerConnection {
  const { managed } = input
  const connection: CodexAppServerConnection = {
    get pid() {
      return managed.child.pid
    },
    get watcherPid() {
      return managed.child.watcherPid
    },
    get closed() {
      return input.isClosed()
    },
    get launchPath() {
      return input.getTiming?.().launchPath
    },
    get connectDurationMs() {
      return input.getTiming?.().connectDurationMs
    },
    get processTreeUnproven() {
      const result = connection.closeResult
      return result?.root === 'exited' && result.tree !== 'exited'
    },
    get closeResult() {
      const result = managed.lastCloseResult
      return result && managed.rootVerdict === 'exited'
        ? { ...result, root: 'exited' as const }
        : result
    },
    request: input.request,
    notify: input.notify,
    respond: (id, result) => input.writeResponse({ id, result }),
    respondWithError: (id, code, message) => input.writeResponse({ id, error: { code, message } }),
    pauseReading: input.pauseReading,
    resumeReading: input.resumeReading,
    close: input.close,
    ...(input.relayed ? { relay: input.relayed.connectionRelay } : {})
  }
  return connection
}

export async function finishCodexConnectionStartup(input: {
  child: ManagedProviderProcess['child']
  connection: CodexAppServerConnection
  initialize: boolean
  onSpawned?: (pid: number) => void | Promise<void>
  close: () => Promise<boolean>
  buildExitError: (cause?: Error) => Error
}): Promise<boolean> {
  let handshaking = false
  try {
    await awaitProviderChildSpawn(input.child)
    if (input.child.pid !== undefined) {
      await input.onSpawned?.(input.child.pid)
    }
    if (input.initialize) {
      handshaking = true
      // Direct opens cannot expose the connection for cancellation until initialization finishes.
      await initializeCodexAppServerConnection(input.connection, 15_000)
      return true
    }
    return false
  } catch (error) {
    if ((await input.close()) !== true) {
      throw new CodexAppServerHandshakeExitUnprovenError(input.connection, error)
    }
    throw !handshaking ||
      error instanceof CodexAppServerUnsupportedError ||
      error instanceof CodexAppServerTimeoutError
      ? error
      : input.buildExitError(error instanceof Error ? error : new Error(String(error)))
  }
}

export type CodexStandbyTakeOptions = {
  signal?: AbortSignal
  allowStandby?: boolean
}

export async function tryTakeStandbyCodexConnection(
  launch: ProviderProcessLaunch,
  handlers: CodexAppServerConnectionHandlers,
  options?: CodexStandbyTakeOptions
): Promise<StandbyCodexAppServerConnection | null> {
  if (options?.allowStandby === false) {
    return null
  }
  if (options?.signal?.aborted) {
    throw new Error('codex app-server connection aborted before spawn')
  }
  const taken = await takeStandbyCodexConnection(launch, handlers, options?.signal)
  if (taken) {
    return taken
  }
  if (options?.signal?.aborted) {
    throw new Error('codex app-server connection aborted before spawn')
  }
  return null
}

export async function takeStandbyCodexConnection(
  launch: ProviderProcessLaunch,
  handlers: CodexAppServerConnectionHandlers,
  signal?: AbortSignal
): Promise<StandbyCodexAppServerConnection | null> {
  if (
    signal?.aborted ||
    typeof launch.cwd !== 'string' ||
    launch.cwd.length === 0 ||
    launch.env?.ORCA_TERMINAL_HANDLE ||
    launch.env?.[ORCA_AGENT_SESSION_TOOL_TOKEN_ENV] ||
    launch.env?.[BOT_TOOLS_TOKEN_ENV] ||
    launch.env?.[MCP_TOKEN_ENV]
  ) {
    return null
  }
  const binaryFingerprint = await resolveCliBinaryFingerprint({
    program: launch.command,
    prefixArgs: launch.args,
    cwd: launch.cwd,
    env: launch.env
  })
  if (!binaryFingerprint || signal?.aborted) {
    return null
  }
  const key = buildStandbyLaunchKey({
    kind: 'codex',
    command: launch.command,
    args: launch.args,
    cwd: launch.cwd,
    env: launch.env,
    envToDelete: launch.envToDelete,
    binaryFingerprint: binaryFingerprint.fingerprint
  })
  const standby = await sharedStandbyPrewarmPool.take<StandbyCodexAppServerConnection>(
    key,
    'codex',
    signal
  )
  if (!standby) {
    return null
  }
  if (signal?.aborted) {
    await standby.dispose().catch(() => undefined)
    return null
  }
  try {
    const adoptStartedAt = Date.now()
    const adopted = await standby.value.adoptHandlers(handlers, {
      launchPath: 'standby_hit',
      connectDurationMs: Math.max(0, Date.now() - adoptStartedAt)
    })
    if (signal?.aborted) {
      await standby.dispose().catch(() => undefined)
      return null
    }
    return { connection: adopted, adoptHandlers: standby.value.adoptHandlers }
  } catch {
    await standby.dispose().catch(() => undefined)
    return null
  }
}
