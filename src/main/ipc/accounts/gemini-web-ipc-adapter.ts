import type * as BT from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { detectGeminiWebBrowser, type DetectedBrowser } from '../../gemini/web/browser-host'
import * as imgProto from '../../gemini/web/gemini-image-protocol'
import { GeminiWebUsageService } from '../../gemini/web/usage-service'
import { GeminiWebBridgeEngine } from '../../gemini/web/web-engine'
import type * as WT from '../../gemini/web/web-engine-types'
import * as EM from './gemini-web-ipc-event-mapper'
import * as G from './gemini-web-ipc-gesture'
import * as M from './gemini-web-ipc-mapper'
import {
  executeWebAdapterSend,
  subscribeWebAdapterEngineEvents,
  type WebAdapterSendParams
} from './gemini-web-ipc-runtime'

export type GeminiWebIpcAdapterOptions = {
  userDataDir: string
  onEvent?: (event: BT.GeminiDesktopBridgeEvent) => void
  engine?: GeminiWebBridgeEngine
  usageService?: GeminiWebUsageService
  detectBrowser?: () => Promise<DetectedBrowser | null>
  now?: () => number
  platform?: string
  isPackaged?: boolean
  resourcesPath?: string
  registerImageReader?: (reader: imgProto.GeminiImageReader) => void
  resetImageReader?: () => void
}

export class GeminiWebIpcAdapter {
  private readonly opts: GeminiWebIpcAdapterOptions
  private readonly engine: GeminiWebBridgeEngine
  private readonly usageService: GeminiWebUsageService
  private readonly now: () => number
  private readonly platform: string
  private readonly gestures: G.GeminiWebGestureStore
  private readonly unsubEngine: () => void
  private readonly unsubUsage: () => void
  private lastHealth: BT.GeminiDesktopHealthReport | null = null
  private currentMode: BT.GeminiDesktopUiMode = 'chat'
  private deepResearchEnabled = false
  private disposed = false
  private readonly pendingCompletions = new Set<Promise<void>>()
  private readonly eventBuffer: ReturnType<typeof EM.createRequestEventBuffer>

  constructor(options: GeminiWebIpcAdapterOptions) {
    this.opts = options
    this.now = options.now ?? (() => Date.now())
    this.platform = options.platform ?? process.platform
    this.gestures = new G.GeminiWebGestureStore(this.now)
    this.eventBuffer = EM.createRequestEventBuffer(
      () => this.disposed,
      (ev) => this.opts.onEvent?.(ev)
    )
    this.engine =
      options.engine ??
      new GeminiWebBridgeEngine({
        userDataDir: options.userDataDir,
        now: this.now,
        hostOptions: { isPackaged: options.isPackaged, resourcesPath: options.resourcesPath }
      })
    ;(options.registerImageReader ?? imgProto.registerGeminiImageReader)(
      this.engine.getAttachmentStore()
    )
    this.usageService =
      options.usageService ??
      new GeminiWebUsageService({
        fetcher: ({ preferredPath, trigger, signal }) =>
          this.engine.fetchOfficialUsage({
            preferredPath,
            signal,
            allowLaunch: trigger !== 'swr'
          }),
        now: this.now
      })
    this.unsubEngine = subscribeWebAdapterEngineEvents({
      engine: this.engine,
      usageService: this.usageService,
      eventBuffer: this.eventBuffer,
      getLastHealth: () => this.lastHealth,
      platform: this.platform,
      now: this.now,
      syncUsageAccountHint: (hint) => this.syncUsageAccountHint(hint)
    })
    this.unsubUsage = this.usageService.subscribe((snapshot) => {
      this.opts.onEvent?.({ type: 'official_usage_changed', snapshot })
    })
  }

  async detectInstalled(): Promise<{
    installed: boolean
    platform: string
    detectedPath?: string
  }> {
    const browser = await (this.opts.detectBrowser ?? detectGeminiWebBrowser)()
    return browser
      ? { installed: true, platform: this.platform, detectedPath: browser.executablePath }
      : { installed: false, platform: this.platform }
  }

  async openOfficialApp(): Promise<{ ok: boolean; message?: string }> {
    const res = await this.engine.openBrowserWindowForVerification()
    return res.ok ? { ok: true } : { ok: false, message: res.error.message }
  }

  getStatus = async () => this.mapStatus(await this.engine.getStatus())
  acceptConsent = async () => {
    this.usageService.invalidateCurrentAccount({ resetBinding: true })
    return this.mapStatus(await this.engine.acceptConsent())
  }
  revokeConsent = async () => {
    this.usageService.invalidateCurrentAccount({ resetBinding: true })
    return this.mapStatus(await this.engine.revokeConsent())
  }

  async runHealthCheck(options?: {
    clearCircuit?: boolean
  }): Promise<BT.GeminiDesktopHealthReport> {
    const wasCircuitTripped = (await this.engine.getStatus()).circuitTripped
    const res = await this.engine.runHealthCheck({
      resetCircuitOnHealthy: options?.clearCircuit === true,
      forceRefresh: true
    })
    if (res.ok) {
      this.currentMode = res.currentMode ?? this.currentMode
      this.deepResearchEnabled = res.deepResearchEnabled ?? this.deepResearchEnabled
      if (res.accountHint) {
        this.syncUsageAccountHint(res.accountHint)
      } else if (options?.clearCircuit === true && wasCircuitTripped && res.verified === true) {
        this.usageService.invalidateCurrentAccount({ resetBinding: true })
      }
    } else if (res.error.code === 'auth_wall') {
      this.usageService.invalidateCurrentAccount({ resetBinding: true })
    }
    this.lastHealth = M.mapWebHealthToDesktopHealth(res, await this.engine.getStatus(), this.now())
    return this.lastHealth
  }

  issueHumanGestureToken = (params: G.IssueGestureTokenParams): G.IssueGestureTokenResult =>
    this.gestures.issue(params)

  sendMessage = (params: WebAdapterSendParams): Promise<BT.GeminiDesktopSendResult> =>
    executeWebAdapterSend(
      {
        engine: this.engine,
        usageService: this.usageService,
        gestures: this.gestures,
        eventBuffer: this.eventBuffer,
        pendingCompletions: this.pendingCompletions,
        now: this.now,
        isDisposed: () => this.disposed,
        getTurnFlags: () => ({
          deepResearchEnabled: this.deepResearchEnabled,
          currentMode: this.currentMode
        })
      },
      params
    )

  stopGeneration = async (sessionId: string): Promise<{ ok: boolean; stopped: boolean }> => {
    const res = await this.engine.stopGeneration(sessionId)
    return { ok: res.ok, stopped: res.confirmedStopped }
  }

  async cancelSessionWait(sessionId: string): Promise<{ ok: true; cancelledActiveRun: boolean }> {
    const cancelledActiveRun = (await this.engine.getStatus()).inFlight
      ? (await this.engine.stopGeneration(sessionId)).confirmedStopped
      : false
    return { ok: true, cancelledActiveRun }
  }

  async listControls(): Promise<BT.GeminiDesktopControlActionResult> {
    const res = await this.engine.listControls()
    if (!res.ok) {
      return M.mapWebControlFailure(res.error)
    }
    this.currentMode = res.data.currentMode ?? this.currentMode
    this.deepResearchEnabled = res.data.deepResearchEnabled ?? this.deepResearchEnabled
    return {
      ok: true,
      controls: M.mapWebControlsToDesktopControls(res.data),
      foregroundUnchanged: true
    }
  }

  selectModel = (p: { modelLabel?: string; modelTier?: string; thinkingLevel?: string }) =>
    this.runControl(() =>
      this.engine.selectModel({
        model: (p.modelLabel ?? p.modelTier ?? '').trim() || undefined,
        thinkingLevel: p.thinkingLevel?.trim() || undefined
      })
    )

  toggleDeepResearch = (p: { desiredEnabled?: boolean }) =>
    this.runControl(
      () => this.engine.toggleDeepResearch(p.desiredEnabled ?? !this.deepResearchEnabled),
      (d) => {
        this.deepResearchEnabled = d.enabled
      }
    )

  setMode = (p: { mode: BT.GeminiDesktopUiMode }) =>
    this.runControl(
      () => this.engine.setMode(p.mode),
      (d) => {
        this.currentMode = d.mode
      }
    )

  async clickCardAction(params: {
    expectedCardFingerprint: string
    buttonName: string
    sessionId?: string
    customInputText?: string
    windowVisible: boolean
  }): Promise<BT.GeminiDesktopCardActionResult> {
    const blocked = G.checkCardClickGate(params)
    if (blocked) {
      return blocked
    }
    const res = await this.engine.clickInteractiveCard({
      cardId: params.expectedCardFingerprint,
      sessionId: params.sessionId ?? '',
      actionId: params.buttonName,
      customInputText: params.customInputText
    })
    return res.ok ? { ok: true, foregroundUnchanged: true } : M.mapWebControlFailure(res.error)
  }

  getOfficialUsage = (): BT.GeminiDesktopOfficialUsageSnapshot | null =>
    this.usageService.getSnapshot()
  openUsagePopover = (): BT.GeminiDesktopOfficialUsageSnapshot | null =>
    this.usageService.openPopover()
  refreshOfficialUsage = (): Promise<BT.GeminiDesktopOfficialUsageRefreshResult> =>
    this.usageService.manualRefresh()
  checkRecovery = async (): Promise<WT.GeminiWebRecoveryResult> => {
    const wasCircuitTripped = (await this.engine.getStatus()).circuitTripped
    const res = await this.engine.checkRecoveryAndAutoHide()
    if (res.ok && res.status === 'ready') {
      if (res.accountHint) {
        this.syncUsageAccountHint(res.accountHint)
      } else if (wasCircuitTripped) {
        this.usageService.invalidateCurrentAccount({ resetBinding: true })
      }
    }
    return res
  }

  private syncUsageAccountHint(hint?: string | null): void {
    if (typeof hint === 'string' && hint.trim().length > 0) {
      this.usageService.setAccountKey(hint.trim())
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.eventBuffer.clearAll()
    this.unsubEngine()
    this.unsubUsage()
    this.gestures.clear()
    ;(this.opts.resetImageReader ?? imgProto.resetGeminiImageReader)()
    await this.engine.dispose()
    this.pendingCompletions.clear()
  }

  private mapStatus = (status: WT.GeminiWebEngineStatus): BT.GeminiDesktopStatusSnapshot =>
    M.mapWebStatusToDesktopStatus(status, this.lastHealth, this.platform, this.now())

  private async runControl<D>(
    fn: () => Promise<WT.GeminiWebControlActionResult<D>>,
    onOk?: (data: D) => void
  ): Promise<BT.GeminiDesktopControlActionResult> {
    const res = await fn()
    if (!res.ok) {
      return M.mapWebControlFailure(res.error)
    }
    onOk?.(res.data)
    return this.listControls()
  }
}
