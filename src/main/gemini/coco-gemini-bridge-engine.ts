import { randomUUID } from 'node:crypto'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  GEMINI_DESKTOP_BRIDGE_MAX_WAIT_MS,
  type GeminiDesktopBridgeEvent,
  type GeminiDesktopHealthReport,
  type GeminiDesktopSendResult,
  type GeminiDesktopSessionAnchor,
  type GeminiDesktopStatusSnapshot
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import * as bridgeControls from './coco-gemini-bridge-controls'
import { executeGeminiBridgeHealthCheck } from './coco-gemini-bridge-health'
import {
  HumanGestureTokenStore,
  checkLockedSendPreconditions,
  computeGeminiBridgeTextDigest
} from './coco-gemini-bridge-preconditions'
import type { ActiveBridgeRun } from './coco-gemini-bridge-reply-poller'
import { executeThreePhaseBridgeSend } from './coco-gemini-bridge-send-tx'
import {
  createBridgeSendFailFn,
  executeBridgeStopGeneration,
  type BridgeSendMessageInput,
  type GeminiDesktopBridgeEngineOptions
} from './coco-gemini-bridge-state-io'
import { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import {
  NativeGeminiDesktopBridgeTransport,
  type GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport'

export { computeGeminiBridgeTextDigest }
export type { GeminiDesktopBridgeEngineOptions }

export class GeminiDesktopBridgeEngine {
  private readonly platform: NodeJS.Platform
  private readonly store: GeminiDesktopBridgeStore
  private readonly transport: GeminiDesktopBridgeTransport
  private readonly now: () => number
  private readonly pollIntervalMs: number
  private readonly maxWaitMs: number
  private readonly listeners = new Set<(event: GeminiDesktopBridgeEvent) => void>()
  private readonly gestureTokens = new HumanGestureTokenStore()
  private readonly sessionAnchors = new Map<string, GeminiDesktopSessionAnchor>()
  private readonly discardedSessions = new Set<string>()
  private readonly controls: bridgeControls.BridgeControlsController
  private lastHealth: GeminiDesktopHealthReport | null = null
  private activeRun: ActiveBridgeRun | null = null
  private sendLockHeld = false
  private controlLockHeld = false

  constructor(options: GeminiDesktopBridgeEngineOptions) {
    this.platform = options.platform ?? process.platform
    this.store = options.store ?? new GeminiDesktopBridgeStore({ userDataDir: options.userDataDir })
    this.transport = options.transport ?? new NativeGeminiDesktopBridgeTransport()
    this.now = options.now ?? (() => Date.now())
    this.pollIntervalMs = options.pollIntervalMs ?? 50
    this.maxWaitMs = options.maxWaitMs ?? GEMINI_DESKTOP_BRIDGE_MAX_WAIT_MS
    if (options.onEvent) {
      this.listeners.add(options.onEvent)
    }
    this.controls = bridgeControls.createBridgeControlsController({
      store: this.store,
      transport: this.transport,
      now: this.now,
      getState: () => ({
        sendLockHeld: this.sendLockHeld,
        controlLockHeld: this.controlLockHeld,
        activeRun: this.activeRun,
        lastHealth: this.lastHealth
      }),
      setControlLockHeld: (held) => {
        this.controlLockHeld = held
      },
      getSessionAnchor: (id) => this.sessionAnchors.get(id) ?? null,
      onHealthUpdated: async (nextHealth) => {
        this.lastHealth = nextHealth
        await this.emitStatusChanged().catch(() => undefined)
      }
    })
  }

  subscribe(listener: (event: GeminiDesktopBridgeEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(event: GeminiDesktopBridgeEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // Isolate listener failures from engine state transitions.
      }
    }
  }

  private async emitStatusChanged(): Promise<GeminiDesktopStatusSnapshot> {
    const snapshot = await this.getStatus()
    this.emit({ type: 'status_changed', snapshot })
    return snapshot
  }

  private isInFlight = (): boolean =>
    this.sendLockHeld || this.controlLockHeld || this.activeRun !== null

  getStatus = (): Promise<GeminiDesktopStatusSnapshot> =>
    bridgeControls.buildGeminiBridgeStatusSnapshot({
      platform: this.platform,
      store: this.store,
      now: this.now(),
      inFlight: this.isInFlight(),
      activeRequestId: this.activeRun?.requestId,
      lastHealth: this.lastHealth
    })

  acceptConsent = async (): Promise<GeminiDesktopStatusSnapshot> => {
    await this.store.acceptConsent(this.now(), this.activeRun?.requestId)
    return await this.emitStatusChanged()
  }

  async revokeConsent(): Promise<GeminiDesktopStatusSnapshot> {
    const run = this.activeRun
    await this.store.revokeConsent(this.now(), run?.requestId)
    this.gestureTokens.clear()
    if (run) {
      run.consentRevoked = true
      run.abortController.abort()
    }
    return await this.emitStatusChanged()
  }

  issueHumanGestureToken(
    params: Omit<Parameters<HumanGestureTokenStore['issue']>[0], 'now'>
  ): ReturnType<HumanGestureTokenStore['issue']> {
    return this.gestureTokens.issue({ ...params, now: this.now() })
  }

  setSessionAnchor = (sessionId: string, anchor: GeminiDesktopSessionAnchor): void => {
    this.sessionAnchors.set(sessionId, anchor)
  }
  getSessionAnchor = (sessionId: string): GeminiDesktopSessionAnchor | undefined =>
    this.sessionAnchors.get(sessionId)

  async runHealthCheck(options?: { clearCircuit?: boolean }): Promise<GeminiDesktopHealthReport> {
    this.lastHealth = await executeGeminiBridgeHealthCheck({
      now: this.now(),
      inFlight: this.isInFlight(),
      clearCircuit: options?.clearCircuit,
      activeRequestId: this.activeRun?.requestId,
      store: this.store,
      transport: this.transport
    })
    await this.emitStatusChanged()
    return this.lastHealth
  }

  private async releaseRun(reqId: string, clearWal: boolean): Promise<void> {
    try {
      if (clearWal) {
        await this.store.clearActiveWal(reqId, this.now())
      }
    } catch {
      // Never allow WAL cleanup disk failure to leak the single-flight lock.
    } finally {
      if (this.activeRun?.requestId === reqId) {
        this.activeRun = null
      }
      this.sendLockHeld = false
      await this.store.releaseCrossProcessLock().catch(() => undefined)
      await this.emitStatusChanged().catch(() => undefined)
    }
  }

  async sendMessage(params: BridgeSendMessageInput): Promise<GeminiDesktopSendResult> {
    const now = this.now()
    const fail = createBridgeSendFailFn({
      store: this.store,
      now: this.now,
      isInFlight: () => this.isInFlight(),
      getActiveRequestId: () => this.activeRun?.requestId
    })
    const sessionId = params.sessionId.trim()
    const textDigest = computeGeminiBridgeTextDigest(params.text)
    if (this.isInFlight()) {
      return await fail(
        'single_flight_busy',
        '已有桌面端桥接请求正在执行（全应用单飞不排队），请等待完成后再发。'
      )
    }
    // Clear stale discard flag synchronously before first await so in-flight cancelSessionWait() is preserved.
    this.discardedSessions.delete(sessionId)
    if (!(await this.store.acquireCrossProcessLock(now))) {
      return await fail(
        'single_flight_busy',
        '检测到另一个 Coco 窗口正在使用桌面端桥接（全应用跨实例单飞互斥），请稍后再试。'
      )
    }
    this.sendLockHeld = true
    let handedOff = false
    const run: ActiveBridgeRun = {
      requestId: randomUUID(),
      sessionId,
      phase: 'preparing',
      abortController: new AbortController(),
      discarded: this.discardedSessions.has(sessionId),
      stopRequested: false
    }
    this.activeRun = run
    const opts = { activeRequestId: run.requestId }
    const isDiscarded = (): boolean => run.discarded || this.discardedSessions.has(sessionId)
    const failDiscarded = () =>
      fail('session_discarded', '该会话已删除或取消，已终止发送（未点击发送按钮）。')
    try {
      if (isDiscarded()) {
        return await failDiscarded()
      }
      const state = await this.store.load(now, { forceReload: true, ...opts })
      const quota = await this.store.getQuotaSnapshot(now, false, opts)
      const preErr = checkLockedSendPreconditions({
        state,
        quota,
        sessionId,
        text: params.text,
        textDigest,
        gestureToken: params.gestureToken,
        windowVisible: params.windowVisible,
        senderId: params.senderId,
        now: this.now(),
        gestureTokens: this.gestureTokens
      })
      if (preErr) {
        const extra =
          preErr.code === 'session_anchor_mismatch' ? { sessionFrozen: true } : undefined
        return await fail(preErr.code, preErr.message, extra)
      }
      if (isDiscarded()) {
        return await failDiscarded()
      }
      return await executeThreePhaseBridgeSend({
        run,
        sessionId,
        text: params.text,
        textDigest,
        expectedAnchor: params.expectedAnchor ?? null,
        boundAnchor: this.sessionAnchors.get(sessionId) ?? state.sessionAnchors[sessionId] ?? null,
        pollIntervalMs: this.pollIntervalMs,
        maxWaitMs: this.maxWaitMs,
        now: this.now,
        store: this.store,
        transport: this.transport,
        isConsentActive: async () => {
          const { consent } = await this.store.load(this.now(), { forceReload: true, ...opts })
          return consent.accepted && consent.version === GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
        },
        runHealthCheck: () => this.runHealthCheck(),
        emitStatusChanged: () => this.emitStatusChanged(),
        emit: (event) => this.emit(event),
        isSessionDiscarded: (id) => this.discardedSessions.has(id),
        updateSessionAnchor: async (id, anchor) => {
          this.sessionAnchors.set(id, anchor)
          await this.store.setSessionAnchor(id, anchor, this.now(), run.requestId)
        },
        freezeSession: (id, reason) =>
          this.store.freezeSession(id, reason, this.now(), run.requestId),
        onHandoffToPoller: () => {
          handedOff = true
        },
        releaseRunLock: (reqId, options) => this.releaseRun(reqId, options?.clearWal !== false),
        fail
      })
    } finally {
      if (!handedOff) {
        await this.releaseRun(run.requestId, false)
      }
    }
  }

  async stopGeneration(sessionId: string): Promise<{ ok: boolean; stopped: boolean }> {
    const run = this.activeRun
    if (!run || run.sessionId !== sessionId) {
      return { ok: true, stopped: true }
    }
    return await executeBridgeStopGeneration({
      run,
      sessionId,
      transport: this.transport,
      store: this.store,
      now: this.now,
      isStillActiveRun: () => this.activeRun?.requestId === run.requestId,
      emit: (event) => this.emit(event),
      emitStatusChanged: () => this.emitStatusChanged()
    })
  }

  cancelSessionWait(sessionId: string): { ok: true; cancelledActiveRun: boolean } {
    this.discardedSessions.add(sessionId)
    const run = this.activeRun
    const matched = Boolean(run && run.sessionId === sessionId)
    if (matched && run) {
      run.discarded = true
      run.abortController.abort()
    }
    return { ok: true, cancelledActiveRun: matched }
  }

  listControls = (id?: string) => this.controls.listControls(id)
  selectModel = (p: bridgeControls.BridgeSelectModelInput) => this.controls.selectModel(p)
  toggleDeepResearch = (p: bridgeControls.BridgeToggleDeepResearchInput) =>
    this.controls.toggleDeepResearch(p)
  clickCardAction = (p: bridgeControls.BridgeClickCardActionInput) =>
    this.controls.clickCardAction(p)

  dispose(): void {
    if (this.activeRun) {
      this.activeRun.discarded = true
      this.activeRun.abortController.abort()
    }
    this.transport.dispose?.()
    this.gestureTokens.clear()
  }
}
