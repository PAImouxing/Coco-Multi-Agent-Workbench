import { join } from 'node:path'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  type GeminiDesktopCircuitReason,
  type GeminiDesktopCircuitState,
  type GeminiDesktopConsentState,
  type GeminiDesktopQuotaSnapshot,
  type GeminiDesktopSessionAnchor
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import { buildBridgeQuotaSnapshot } from './coco-gemini-bridge-quota'
import {
  readBridgeStateFile,
  recoverCrashedBridgeWalIfNeeded,
  writeBridgeStateFileAtomic
} from './coco-gemini-bridge-state-io'
import {
  acquireBridgeLockFile,
  defaultIsPidAlive,
  pruneBridgeTimestamps,
  releaseBridgeLockFile,
  type GeminiDesktopWalEntry,
  type GeminiDesktopWalStatus,
  type PersistedGeminiDesktopBridgeState
} from './coco-gemini-bridge-state-schema'

export type { GeminiDesktopWalEntry, GeminiDesktopWalStatus, PersistedGeminiDesktopBridgeState }

const STATE_FILE_NAME = 'coco-gemini-desktop-bridge.json'
const LOCK_FILE_NAME = 'coco-gemini-desktop-bridge.lock'

export class GeminiDesktopBridgeStore {
  private readonly statePath: string
  private readonly lockPath: string
  private readonly isPidAlive: (pid: number) => boolean
  private readonly processId: number
  private state: PersistedGeminiDesktopBridgeState | null = null
  private loaded = false
  private opQueue: Promise<void> = Promise.resolve()
  private memoryCircuit: GeminiDesktopCircuitState | null = null
  private readonly memoryUnknownSessions = new Set<string>()
  private readonly memoryFrozenSessions = new Map<string, string>()

  constructor(options: {
    userDataDir: string
    isPidAlive?: (pid: number) => boolean
    processId?: number
  }) {
    this.statePath = join(options.userDataDir, STATE_FILE_NAME)
    this.lockPath = join(options.userDataDir, LOCK_FILE_NAME)
    this.isPidAlive = options.isPidAlive ?? defaultIsPidAlive
    this.processId = options.processId ?? process.pid
  }

  private runSerialized<T>(task: () => Promise<T>): Promise<T> {
    const next = this.opQueue.then(task, task)
    this.opQueue = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }

  private applyMemoryGuards(
    state: PersistedGeminiDesktopBridgeState
  ): PersistedGeminiDesktopBridgeState {
    if (this.memoryCircuit?.tripped) {
      state.circuit = { ...this.memoryCircuit }
    }
    for (const id of this.memoryUnknownSessions) {
      if (!state.unknownSendSessionIds.includes(id)) {
        state.unknownSendSessionIds.push(id)
      }
    }
    for (const [id, reason] of this.memoryFrozenSessions) {
      if (!state.frozenSessions[id]) {
        state.frozenSessions[id] = reason
      }
    }
    return state
  }

  private async loadInternal(
    now: number,
    options?: { forceReload?: boolean; activeRequestId?: string }
  ): Promise<PersistedGeminiDesktopBridgeState> {
    if (!options?.forceReload && this.loaded && this.state) {
      this.state.sendTimestamps = pruneBridgeTimestamps(this.state.sendTimestamps, now)
      return this.applyMemoryGuards(this.state)
    }

    const parsed = await readBridgeStateFile(this.statePath, now)
    // Crash recovery: both `invoking` and `streaming` uncommitted WALs become `unknown_send_result`
    // unless another alive Coco process currently holds the cross-process lock.
    const needsSave = await recoverCrashedBridgeWalIfNeeded({
      parsed,
      activeRequestId: options?.activeRequestId,
      lockPath: this.lockPath,
      processId: this.processId,
      now,
      isPidAlive: this.isPidAlive
    })

    this.state = this.applyMemoryGuards(parsed)
    this.loaded = true
    if (needsSave) {
      await writeBridgeStateFileAtomic(this.statePath, this.processId, this.state)
    }
    return this.state
  }

  async load(
    now = Date.now(),
    options?: { forceReload?: boolean; activeRequestId?: string }
  ): Promise<PersistedGeminiDesktopBridgeState> {
    return await this.runSerialized(() => this.loadInternal(now, options))
  }

  private async mutate<T>(
    now: number,
    updater: (state: PersistedGeminiDesktopBridgeState) => T,
    activeRequestId?: string
  ): Promise<T> {
    return await this.runSerialized(async () => {
      const state = await this.loadInternal(now, { forceReload: true, activeRequestId })
      const result = updater(state)
      this.state = state
      await writeBridgeStateFileAtomic(this.statePath, this.processId, state)
      return result
    })
  }

  setMemoryEmergencyLock(
    reasonCode: GeminiDesktopCircuitReason,
    message: string,
    sessionId: string | undefined,
    now = Date.now()
  ): void {
    this.memoryCircuit = { tripped: true, reasonCode, message, trippedAt: now }
    if (sessionId) {
      this.memoryUnknownSessions.add(sessionId)
    }
    if (this.state) {
      this.applyMemoryGuards(this.state)
    }
  }

  private async setConsent(
    accepted: boolean,
    now: number,
    activeRequestId?: string
  ): Promise<GeminiDesktopConsentState> {
    return await this.mutate(
      now,
      (state) => {
        state.consent = {
          accepted,
          version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
          ...(accepted ? { acceptedAt: now } : { revokedAt: now })
        }
        return state.consent
      },
      activeRequestId
    )
  }

  async acceptConsent(
    now = Date.now(),
    activeRequestId?: string
  ): Promise<GeminiDesktopConsentState> {
    return await this.setConsent(true, now, activeRequestId)
  }

  async revokeConsent(
    now = Date.now(),
    activeRequestId?: string
  ): Promise<GeminiDesktopConsentState> {
    return await this.setConsent(false, now, activeRequestId)
  }

  async getQuotaSnapshot(
    now: number,
    inFlight: boolean,
    options?: { forceReload?: boolean; activeRequestId?: string }
  ): Promise<GeminiDesktopQuotaSnapshot> {
    const state = await this.load(now, options)
    return buildBridgeQuotaSnapshot(state.sendTimestamps, now, inFlight)
  }

  async commitSendWalAndQuota(entry: GeminiDesktopWalEntry, now = Date.now()): Promise<void> {
    await this.mutate(
      now,
      (state) => {
        state.sendTimestamps = [...pruneBridgeTimestamps(state.sendTimestamps, now), now]
        state.activeWal = entry
      },
      entry.requestId
    )
  }

  async updateWalStatus(
    requestId: string,
    status: GeminiDesktopWalStatus,
    now = Date.now()
  ): Promise<void> {
    await this.mutate(
      now,
      (state) => {
        if (state.activeWal && state.activeWal.requestId === requestId) {
          state.activeWal = { ...state.activeWal, status }
        }
      },
      requestId
    )
  }

  async markUnknownSendResult(
    requestId: string,
    sessionId: string,
    message: string,
    now = Date.now(),
    reasonCode: GeminiDesktopCircuitReason = 'unknown_send_result'
  ): Promise<void> {
    this.memoryUnknownSessions.add(sessionId)
    await this.mutate(
      now,
      (state) => {
        if (!state.unknownSendSessionIds.includes(sessionId)) {
          state.unknownSendSessionIds.push(sessionId)
        }
        if (state.activeWal?.requestId === requestId) {
          state.activeWal = null
        }
        state.circuit = { tripped: true, reasonCode, message, trippedAt: now }
      },
      requestId
    )
  }

  async clearActiveWal(requestId: string, now = Date.now()): Promise<void> {
    await this.mutate(
      now,
      (state) => {
        if (state.activeWal?.requestId === requestId) {
          state.activeWal = null
        }
      },
      requestId
    )
  }

  async setSessionAnchor(
    sessionId: string,
    anchor: GeminiDesktopSessionAnchor,
    now = Date.now(),
    activeRequestId?: string
  ): Promise<void> {
    await this.mutate(
      now,
      (state) => {
        state.sessionAnchors[sessionId] = anchor
      },
      activeRequestId
    )
  }

  async freezeSession(
    sessionId: string,
    reason: string,
    now = Date.now(),
    activeRequestId?: string
  ): Promise<void> {
    this.memoryFrozenSessions.set(sessionId, reason)
    await this.mutate(
      now,
      (state) => {
        state.frozenSessions[sessionId] = reason
      },
      activeRequestId
    )
  }

  async tripCircuit(
    reasonCode: GeminiDesktopCircuitReason,
    message: string,
    now = Date.now(),
    activeRequestId?: string
  ): Promise<GeminiDesktopCircuitState> {
    return await this.mutate(
      now,
      (state) => {
        state.circuit = { tripped: true, reasonCode, message, trippedAt: now }
        return state.circuit
      },
      activeRequestId
    )
  }

  /** Re-checking clears exception circuit trips ONLY; it never resets quota or cooldown counters. */
  async clearCircuitBreaker(
    now = Date.now(),
    activeRequestId?: string
  ): Promise<GeminiDesktopCircuitState> {
    this.memoryCircuit = null
    return await this.mutate(
      now,
      (state) => {
        if (state.circuit.tripped) {
          state.circuit = { tripped: false }
        }
        return state.circuit
      },
      activeRequestId
    )
  }

  async acquireCrossProcessLock(now = Date.now()): Promise<boolean> {
    return await acquireBridgeLockFile({
      lockPath: this.lockPath,
      processId: this.processId,
      now,
      isPidAlive: this.isPidAlive
    })
  }

  async releaseCrossProcessLock(): Promise<void> {
    await releaseBridgeLockFile(this.lockPath, this.processId)
  }
}
