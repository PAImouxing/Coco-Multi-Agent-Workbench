import { GeminiWebAttachmentStore } from './attachment-store'
import type { GeminiWebUsageFetchResult } from './usage-service-types'
import * as controls from './web-engine-controls'
import {
  handleIncomingWebEnvelope,
  openOrReconnectBrowserWindow,
  runCheckRecoveryAndAutoHide,
  startGuardedWebSend,
  type GeminiWebSendParams,
  type GeminiWebStartSendResult
} from './web-engine-session'
import type * as T from './web-engine-types'
import * as lifecycle from './web-engine-lifecycle'
import type { GeminiWebMappedError } from './web-errors'
import * as mm from './web-multimodal'
import { GeminiWebStateStore } from './web-store'
import * as stream from './web-stream'
import { fetchGuardedWebOfficialUsage, type FetchWebOfficialUsageParams } from './web-usage-bridge'
import type { GeminiWebEnvelope } from './ws-protocol'

export type * from './web-engine-types'
export type {
  GeminiWebExpectedAnchor,
  GeminiWebSendParams,
  GeminiWebStartSendResult
} from './web-engine-session'
export type { ScanInteractiveCardsResult } from './web-multimodal'

export class GeminiWebBridgeEngine {
  private readonly store: GeminiWebStateStore
  private readonly attachmentStore: GeminiWebAttachmentStore
  private readonly now: () => number
  private readonly opts: T.GeminiWebBridgeEngineOptions
  private readonly listeners = new Set<(event: T.GeminiWebEngineEvent) => void>()
  private readonly host: ReturnType<typeof lifecycle.createWebHostController>
  private readonly pendingSendCancelers = new Set<() => void>()
  private readonly pendingEnvelopeTasks = new Set<Promise<void>>()
  private inFlight = false
  private activeStream: T.ActiveWebStreamState | null = null
  private readonly endedRequestIds = new Set<string>()
  private desiredControls: Omit<T.CheckWebRecoveryOptions, 'timeoutMs'> = {}
  private activeAccountHint: string | null = null
  private accountHintEpoch = 0

  constructor(options: T.GeminiWebBridgeEngineOptions) {
    this.opts = options
    this.now = options.now ?? (() => Date.now())
    this.store =
      options.store ?? new GeminiWebStateStore({ userDataDir: options.userDataDir, now: this.now })
    this.attachmentStore =
      options.attachmentStore ?? new GeminiWebAttachmentStore({ userDataDir: options.userDataDir })
    this.host = lifecycle.createWebHostController({
      opts: this.opts,
      store: this.store,
      onEnvelope: (env) => void this.handleIncomingEnvelope(env)
    })
  }

  getAttachmentStore = (): GeminiWebAttachmentStore => this.attachmentStore

  subscribe(listener: (event: T.GeminiWebEngineEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async getStatus(): Promise<T.GeminiWebEngineStatus> {
    const state = await this.store.load()
    return {
      connected: this.host.isConnected(),
      inFlight: this.inFlight,
      consentAccepted: this.store.hasValidConsent(),
      circuitTripped: state.circuit.tripped,
      cooldownRemainingMs: this.store.getCooldownRemainingMs(this.now()),
      state
    }
  }

  acceptConsent = () => {
    this.setAccountHint(null, true)
    return this.store.acceptConsent(this.now()).then(() => this.emitStatus())
  }
  revokeConsent = async () => {
    this.setAccountHint(null, true)
    await this.store.revokeConsent(this.now())
    await this.host.disconnect()
    return this.emitStatus()
  }
  clearUnknownSendSession = async (sessionId: string) => {
    await this.store.clearUnknownSend(sessionId)
    void this.emitStatus()
  }
  listControls = (timeoutMs?: number) =>
    this.withGuardedTransport((t) => controls.listWebControls(t, timeoutMs))
  selectModel = (p: controls.SelectWebModelParams) =>
    this.saveControl(
      (t) => controls.selectWebModel(t, p),
      (d) => (d.model ? { expectedModel: d.model } : {})
    )
  toggleDeepResearch = (on: boolean, timeoutMs?: number) =>
    this.saveControl(
      (t) => controls.toggleWebDeepResearch(t, on, timeoutMs),
      (d) => ({ expectedDeepResearch: d.enabled })
    )
  setMode = (mode: controls.GeminiWebMode, timeoutMs?: number) =>
    this.saveControl(
      (t) => controls.setWebMode(t, mode, timeoutMs),
      (d) => ({ expectedMode: d.mode })
    )
  openBrowserWindowForVerification = (): Promise<T.GeminiWebWindowResult> =>
    openOrReconnectBrowserWindow({
      checkConsent: () => lifecycle.checkWebEngineConsent(this.store),
      hasWindowHelper: () => Boolean(this.host.getWindowHelper()),
      hasManagedHost: this.host.hasManagedHost,
      isConnected: this.host.isConnected,
      disconnect: this.host.disconnect,
      ensureTransport: this.host.ensure,
      showWindow: () => controls.invokeWebWindowHelper(this.host.getWindowHelper(), 'show')
    })
  hideBrowserWindow = () => controls.invokeWebWindowHelper(this.host.getWindowHelper(), 'hide')
  scanInteractiveCards = (sessionId: string, timeoutMs?: number) =>
    this.runGuardedCardAction((t) => mm.scanWebInteractiveCards(t, sessionId, timeoutMs), sessionId)
  clickInteractiveCard = (params: T.GeminiWebCardClickParams, timeoutMs?: number) =>
    this.runGuardedCardAction(
      (t) => mm.clickWebInteractiveCard(t, params, timeoutMs),
      params.sessionId
    )

  checkRecoveryAndAutoHide = async (
    optionsOrTimeout?: number | T.CheckWebRecoveryOptions
  ): Promise<T.GeminiWebRecoveryResult> => {
    const wasTripped = (await this.store.load()).circuit.tripped
    const res = await runCheckRecoveryAndAutoHide({
      optionsOrTimeout,
      desiredControls: this.desiredControls,
      defaultTimeoutMs: this.opts.sendTimeoutMs ?? 15_000,
      store: this.store,
      windowHelper: this.host.getWindowHelper,
      ensureTransport: this.host.ensure,
      disconnect: this.host.disconnect,
      now: this.now,
      emit: this.emitEvent,
      emitStatus: this.emitStatus
    })
    this.setAccountHint(
      lifecycle.resolveAccountHintAfterRecovery(this.activeAccountHint, res, wasTripped),
      wasTripped && res.ok && res.status === 'ready'
    )
    return res
  }

  runHealthCheck = (options?: controls.InspectWebHealthOptions) =>
    lifecycle.runWithEngineGuard(
      () => lifecycle.checkWebEngineConsent(this.store),
      this.host.ensure,
      async (t) => {
        const res = await controls.inspectWebHealth(t, this.store, this.now, options)
        const resetBoundary =
          (!res.ok && res.error.code === 'auth_wall') ||
          (res.ok && options?.resetCircuitOnHealthy === true && res.verified === true)
        this.setAccountHint(
          lifecycle.resolveAccountHintAfterHealth(
            this.activeAccountHint,
            res,
            options?.resetCircuitOnHealthy
          ),
          resetBoundary
        )
        void this.emitStatus()
        return res
      }
    )

  startSendMessage = (params: GeminiWebSendParams): Promise<GeminiWebStartSendResult> =>
    startGuardedWebSend({
      params,
      opts: this.opts,
      store: this.store,
      attachmentStore: this.attachmentStore,
      now: this.now,
      isInFlight: () => this.inFlight,
      setInFlight: (v) => {
        this.inFlight = v
      },
      setActiveStream: (s) => {
        this.activeStream = s
      },
      endedRequestIds: this.endedRequestIds,
      pendingSendCancelers: this.pendingSendCancelers,
      ensureTransport: this.host.ensure,
      emitStatus: this.emitStatus
    })

  async sendMessage(params: GeminiWebSendParams): Promise<T.GeminiWebSendResult> {
    const started = await this.startSendMessage(params)
    return started.ok ? started.completion : started
  }

  stopGeneration = (sessionId: string): Promise<T.GeminiWebStopResult> =>
    stream.stopWebGeneration(this.host.getTransport(), sessionId, this.opts.stopTimeoutMs ?? 10_000)

  fetchOfficialUsage = async (
    params: FetchWebOfficialUsageParams = {}
  ): Promise<GeminiWebUsageFetchResult | null> => {
    const epochBefore = this.accountHintEpoch
    const res = await fetchGuardedWebOfficialUsage({
      store: this.store,
      isConnected: this.host.isConnected,
      ensureTransport: this.host.ensure,
      params
    })
    const hint = typeof res?.accountHint === 'string' ? res.accountHint.trim() : ''
    if (
      hint &&
      !this.activeAccountHint &&
      this.accountHintEpoch === epochBefore &&
      this.store.hasValidConsent()
    ) {
      this.setAccountHint(hint)
    }
    return res
  }

  async dispose(): Promise<void> {
    for (const cancel of this.pendingSendCancelers) {
      cancel()
    }
    this.pendingSendCancelers.clear()
    await this.host.disconnect()
    await Promise.allSettled(this.pendingEnvelopeTasks)
    this.listeners.clear()
  }

  private emitEvent = (ev: T.GeminiWebEngineEvent): void =>
    lifecycle.emitWebEngineEvent(this.listeners, ev)

  private async runGuardedCardAction<
    R extends { ok: true } | { ok: false; error: GeminiWebMappedError }
  >(fn: (t: T.GeminiWebEngineTransport) => Promise<R>, sessionId?: string) {
    return lifecycle.recordWebCardSafetyWall(
      {
        store: this.store,
        now: this.now,
        disconnect: this.host.disconnect,
        emit: this.emitEvent,
        emitStatus: this.emitStatus
      },
      await this.withGuardedTransport(fn),
      sessionId
    )
  }

  private withGuardedTransport = <R extends { ok: boolean }>(
    fn: (t: T.GeminiWebEngineTransport) => Promise<R>
  ) =>
    lifecycle.runWithEngineGuard(
      () => lifecycle.checkWebEngineGuard(this.store),
      this.host.ensure,
      fn
    )

  private async saveControl<D>(
    fn: (t: T.GeminiWebEngineTransport) => Promise<T.GeminiWebControlActionResult<D>>,
    toPatch: (data: D) => Omit<T.CheckWebRecoveryOptions, 'timeoutMs'>
  ): Promise<T.GeminiWebControlActionResult<D>> {
    const res = await this.withGuardedTransport(fn)
    if (res.ok) {
      Object.assign(this.desiredControls, toPatch(res.data))
    }
    return res
  }

  private setAccountHint(next: string | null, forceEpoch = false): void {
    if (forceEpoch || next !== this.activeAccountHint) {
      this.accountHintEpoch += 1
    }
    this.activeAccountHint = next
  }

  private handleIncomingEnvelope = (env: GeminiWebEnvelope): Promise<void> =>
    lifecycle.trackBackgroundTask(
      this.pendingEnvelopeTasks,
      handleIncomingWebEnvelope({
        env,
        activeStream: this.activeStream,
        activeAccountHint: this.activeAccountHint,
        endedRequestIds: this.endedRequestIds,
        store: this.store,
        now: this.now,
        disconnect: this.host.disconnect,
        onAuthWall: () => this.setAccountHint(null, true),
        onBindAccountHint: (hint) => {
          if (!this.activeAccountHint) {
            this.setAccountHint(hint)
          }
        },
        emit: this.emitEvent,
        emitStatus: this.emitStatus
      })
    )

  private emitStatus = async (): Promise<T.GeminiWebEngineStatus> => {
    const status = await this.getStatus()
    lifecycle.emitWebEngineEvent(this.listeners, { type: 'status', status })
    return status
  }
}
