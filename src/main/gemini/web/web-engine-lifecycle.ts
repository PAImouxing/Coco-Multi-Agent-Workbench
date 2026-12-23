import type { EnsureTransportResult } from './web-engine-session'
import type * as T from './web-engine-types'
import { isSafetyWallCode, type GeminiWebMappedError } from './web-errors'
import type { GeminiWebStateStore } from './web-store'
import * as stream from './web-stream'
import * as envHelper from './web-stream-envelope'
import type { GeminiWebEnvelope } from './ws-protocol'

export function trackBackgroundTask(tasks: Set<Promise<void>>, task: Promise<void>): Promise<void> {
  const tracked = task
    .catch(() => undefined)
    .finally(() => {
      tasks.delete(tracked)
    })
  tasks.add(tracked)
  return tracked
}

export function emitWebEngineEvent(
  listeners: Iterable<(event: T.GeminiWebEngineEvent) => void>,
  event: T.GeminiWebEngineEvent
): void {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch {
      // Isolate subscriber failures from engine transitions.
    }
  }
}

export async function teardownWebEngineHost(refs: {
  unsubscribeTransport: (() => void) | null
  hostShutdown: (() => Promise<void>) | null
  transport: T.GeminiWebEngineTransport | null
  clearWindowHelper: () => void
}): Promise<void> {
  refs.unsubscribeTransport?.()
  if (refs.hostShutdown) {
    await refs.hostShutdown().catch(() => undefined)
    // Clear managed window helper only when tearing down a host-owned session.
    refs.clearWindowHelper()
  } else if (refs.transport?.close) {
    await refs.transport.close().catch(() => undefined)
  }
}

export async function checkWebEngineConsent(
  store: GeminiWebStateStore
): Promise<{ ok: false; error: GeminiWebMappedError } | null> {
  await store.load()
  return store.hasValidConsent() ? null : envHelper.failWebError('consent_required')
}

export async function checkWebEngineGuard(
  store: GeminiWebStateStore
): Promise<{ ok: false; error: GeminiWebMappedError } | null> {
  const state = await store.load()
  if (!store.hasValidConsent()) {
    return envHelper.failWebError('consent_required')
  }
  return state.circuit.tripped
    ? envHelper.failWebError('circuit_tripped', state.circuit.message)
    : null
}

export async function runWithEngineGuard<R extends { ok: boolean }>(
  check: () => Promise<{ ok: false; error: GeminiWebMappedError } | null>,
  ensureTransport: () => Promise<EnsureTransportResult>,
  fn: (t: T.GeminiWebEngineTransport) => Promise<R>
): Promise<R | { ok: false; error: GeminiWebMappedError }> {
  const pre = await check()
  if (pre) {
    return pre
  }
  const ready = await ensureTransport()
  if (!ready.ok) {
    return ready
  }
  return (await check()) ?? fn(ready.transport)
}

export async function recordWebCardSafetyWall<
  R extends { ok: true } | { ok: false; error: GeminiWebMappedError }
>(
  deps: {
    store: GeminiWebStateStore
    now: () => number
    disconnect: () => Promise<void>
    emit: (event: T.GeminiWebEngineEvent) => void
    emitStatus: () => Promise<T.GeminiWebEngineStatus>
  },
  res: R,
  sessionId?: string
): Promise<R> {
  if (!res.ok && isSafetyWallCode(res.error.code)) {
    await deps.store.tripCircuit(res.error.code, res.error.message, deps.now())
    if (res.error.code === 'browser_rejected') {
      await deps.disconnect().catch(() => undefined)
    }
    deps.emit({ type: 'safety_wall', error: res.error, sessionId })
    void deps.emitStatus()
  }
  return res
}

export function resolveAccountHintAfterHealth(
  current: string | null,
  res:
    | { ok: true; accountHint?: string; verified?: boolean }
    | { ok: false; error: { code: string } },
  resetCircuitOnHealthy?: boolean
): string | null {
  if (res.ok && res.accountHint) {
    return res.accountHint
  }
  if (
    (res.ok && resetCircuitOnHealthy === true && res.verified === true) ||
    (!res.ok && res.error.code === 'auth_wall')
  ) {
    return null
  }
  return current
}

export function resolveAccountHintAfterRecovery(
  current: string | null,
  res: T.GeminiWebRecoveryResult,
  wasCircuitTripped: boolean
): string | null {
  if (!res.ok || res.status !== 'ready') {
    return current
  }
  return res.accountHint ?? (wasCircuitTripped ? null : current)
}

export async function establishWebEngineTransport(deps: {
  opts: T.GeminiWebBridgeEngineOptions
  store: GeminiWebStateStore
  epoch: number
  getEpoch: () => number
  hasStaleSession: () => boolean
  teardownStaleHost: () => Promise<void>
  onEnvelope: (env: GeminiWebEnvelope) => void
  onConnected: (connected: {
    windowHelper: T.GeminiWebWindowControl | null
    shutdown: () => Promise<void>
    transport: T.GeminiWebEngineTransport
  }) => void
}): Promise<EnsureTransportResult> {
  if (deps.hasStaleSession()) {
    await deps.teardownStaleHost()
    if (deps.getEpoch() !== deps.epoch) {
      return envHelper.failWebError('ws_disconnected', '连接建立期间已被取消或释放')
    }
  }
  const connected = await stream.connectGeminiWebHost(deps.opts, deps.onEnvelope)
  if (!connected.ok) {
    return connected
  }
  if (deps.getEpoch() !== deps.epoch) {
    await connected.shutdown().catch(() => undefined)
    await deps.store.load()
    if (!deps.store.hasValidConsent()) {
      return envHelper.failWebError('consent_required')
    }
    return envHelper.failWebError('ws_disconnected', '连接建立期间已被取消或释放')
  }
  deps.onConnected(connected)
  return { ok: true, transport: connected.transport }
}

export function createWebHostController(deps: {
  opts: T.GeminiWebBridgeEngineOptions
  store: GeminiWebStateStore
  onEnvelope: (env: GeminiWebEnvelope) => void
}) {
  let transport: T.GeminiWebEngineTransport | null = deps.opts.transport ?? null
  let windowHelper: T.GeminiWebWindowControl | null = deps.opts.windowHelper ?? null
  let hostShutdown: (() => Promise<void>) | null = null
  let unsubscribeTransport: (() => void) | null =
    transport?.subscribeEvent?.(deps.onEnvelope) ?? null
  let connectingPromise: Promise<EnsureTransportResult> | null = null
  let connectEpoch = 0

  const teardownStaleHost = async (): Promise<void> => {
    const refs = {
      unsubscribeTransport,
      hostShutdown,
      transport,
      clearWindowHelper: () => {
        windowHelper = null
      }
    }
    unsubscribeTransport = null
    hostShutdown = null
    transport = null
    await teardownWebEngineHost(refs)
  }

  const disconnect = async (): Promise<void> => {
    connectEpoch += 1
    connectingPromise = null
    await teardownStaleHost()
  }

  const ensure = (): Promise<EnsureTransportResult> => {
    if (transport?.isConnected()) {
      return Promise.resolve({ ok: true, transport })
    }
    if (connectingPromise) {
      return connectingPromise
    }
    const epoch = connectEpoch
    const promise = establishWebEngineTransport({
      opts: deps.opts,
      store: deps.store,
      epoch,
      getEpoch: () => connectEpoch,
      hasStaleSession: () => Boolean(hostShutdown || unsubscribeTransport || transport),
      teardownStaleHost,
      onEnvelope: deps.onEnvelope,
      onConnected: (c) => {
        windowHelper = c.windowHelper
        hostShutdown = c.shutdown
        transport = c.transport
      }
    })
      .catch((err): EnsureTransportResult => envHelper.failWebError('ws_disconnected', err))
      .finally(() => {
        if (connectingPromise === promise) {
          connectingPromise = null
        }
      })
    connectingPromise = promise
    return promise
  }

  return {
    getTransport: () => transport,
    getWindowHelper: () => windowHelper,
    isConnected: () => transport?.isConnected() === true,
    hasManagedHost: () => hostShutdown !== null,
    ensure,
    disconnect
  }
}
