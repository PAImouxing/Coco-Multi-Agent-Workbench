import * as U from './usage-service-types'
import type {
  AccountState,
  FetchOutcome,
  FetchTrigger,
  GeminiWebUsageFetcher,
  GeminiWebUsageFetchResult,
  GeminiWebUsageServiceOptions,
  GeminiWebUsageSnapshot,
  ManualRefreshResult,
  UsageListener
} from './usage-service-types'

export type {
  GeminiWebUsageFetcher,
  GeminiWebUsageFetchResult,
  GeminiWebUsageServiceOptions,
  GeminiWebUsageSnapshot,
  GeminiWebUsageSourcePath,
  GeminiWebUsageTierItem
} from './usage-service-types'

export class GeminiWebUsageService {
  readonly normalTurnThreshold: number
  readonly autoAgeMs: number
  readonly autoCooldownMs: number
  readonly swrFreshMs: number
  readonly manualCooldownMs: number
  private readonly fetcher: GeminiWebUsageFetcher
  private readonly now: () => number
  private readonly accounts = new Map<string, AccountState>()
  private readonly listeners = new Set<UsageListener>()
  private accountKey: string
  private activeSendCount = 0
  private inFlight: {
    accountKey: string
    controller: AbortController
    promise: Promise<FetchOutcome>
  } | null = null

  constructor(options: GeminiWebUsageServiceOptions) {
    this.fetcher = options.fetcher
    this.now = options.now ?? (() => Date.now())
    this.normalTurnThreshold = options.normalTurnThreshold ?? 3
    this.autoAgeMs = options.autoAgeMs ?? 300_000
    this.autoCooldownMs = options.autoCooldownMs ?? 180_000
    this.swrFreshMs = options.swrFreshMs ?? 90_000
    this.manualCooldownMs = options.manualCooldownMs ?? 30_000
    this.accountKey = options.accountKey ?? 'default'
    this.account(this.accountKey)
  }

  getSnapshot(): GeminiWebUsageSnapshot | null {
    const state = this.account(this.accountKey)
    return state.snapshot
      ? U.projectSnapshot(state.snapshot, state.turnsSinceSync, this.now())
      : null
  }
  getAccountKey = (): string => this.accountKey
  canAcceptAccountHint = (accountHint?: string | null): boolean =>
    U.canAcceptUsageAccountHint(this.accountKey, accountHint)
  subscribe(listener: UsageListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  setAccountKey(accountKey: string): void {
    if (accountKey === this.accountKey) {
      return
    }
    this.abortInFlight(false)
    this.accountKey = accountKey
    this.account(accountKey)
    this.emit()
  }

  invalidateCurrentAccount(options?: { resetBinding?: boolean }): void {
    this.abortInFlight(false)
    this.accounts.set(this.accountKey, U.createEmptyAccountState())
    if (options?.resetBinding) {
      this.accountKey = 'default'
      this.accounts.set('default', U.createEmptyAccountState())
    }
    this.emit()
  }

  private isSendInFlight = (): boolean => this.activeSendCount > 0
  notifySendStarted = (): void => {
    this.activeSendCount += 1
    this.abortInFlight(true)
  }
  notifySendEnded = (): void => {
    this.activeSendCount = Math.max(0, this.activeSendCount - 1)
  }
  setSendInFlight(inFlight: boolean): void {
    if (inFlight) {
      if (this.activeSendCount === 0) {
        this.activeSendCount = 1
      }
      this.abortInFlight(true)
    } else {
      this.activeSendCount = 0
    }
  }

  async recordTurnCompleted(options?: {
    highCost?: boolean
  }): Promise<GeminiWebUsageSnapshot | null> {
    const state = this.account(this.accountKey)
    state.turnsSinceSync += 1
    if (state.snapshot) {
      this.emit()
    }
    const nowMs = this.now()
    const cur = state.snapshot
      ? U.projectSnapshot(state.snapshot, state.turnsSinceSync, nowMs)
      : null
    const ageDue = cur === null || cur.expired || nowMs - cur.fetchedAt >= this.autoAgeMs
    if (
      !options?.highCost &&
      state.turnsSinceSync < this.normalTurnThreshold &&
      !ageDue &&
      !state.pendingAutoSync
    ) {
      return cur
    }
    if (
      this.isSendInFlight() ||
      (state.lastAutoSyncAt !== null && nowMs - state.lastAutoSyncAt < this.autoCooldownMs)
    ) {
      state.pendingAutoSync = true
      return cur
    }
    await this.runFetch('auto')
    return this.getSnapshot()
  }

  openPopover(): GeminiWebUsageSnapshot | null {
    const cur = this.getSnapshot()
    if (cur !== null && !cur.expired && this.now() - cur.fetchedAt < this.swrFreshMs) {
      return cur
    }
    if (!this.isSendInFlight() && !this.inFlight) {
      void this.runFetch('swr')
    }
    return cur
  }

  async manualRefresh(): Promise<ManualRefreshResult> {
    if (this.isSendInFlight()) {
      return { ok: false, reason: 'send_in_flight', snapshot: this.getSnapshot() }
    }
    const state = this.account(this.accountKey)
    const elapsed =
      state.lastManualSyncAt === null ? this.manualCooldownMs : this.now() - state.lastManualSyncAt
    if (elapsed < this.manualCooldownMs) {
      return {
        ok: false,
        reason: 'cooldown',
        cooldownRemainingMs: this.manualCooldownMs - elapsed,
        snapshot: this.getSnapshot()
      }
    }
    const outcome = await this.runFetch('manual')
    const activeState = this.account(this.accountKey)
    if (outcome === 'ok') {
      // Record manual cooldown on the active account (including first-time account binding).
      activeState.lastManualSyncAt = activeState.snapshot?.fetchedAt ?? this.now()
      return { ok: true, snapshot: this.getSnapshot() }
    }
    if (outcome === 'error') {
      // Failed manual refreshes also trigger the 30s cooldown to prevent rapid retries.
      activeState.lastManualSyncAt = this.now()
    }
    return { ok: false, reason: outcome, snapshot: this.getSnapshot() }
  }

  recordRateLimitBanner(input: {
    text: string
    resetsAt?: number | null
    resetText?: string | null
    accountKey?: string
  }): GeminiWebUsageSnapshot {
    const targetKey = input.accountKey ?? this.accountKey
    if (targetKey === this.accountKey) {
      // Abort in-flight fetch so a late response cannot overwrite the rate-limit banner.
      this.abortInFlight(false)
    }
    const state = this.account(targetKey)
    return this.commitSnapshot(
      state,
      targetKey,
      U.createRateLimitBannerFetchResult(input, state.snapshot?.items ?? [])
    )
  }

  private account(key: string): AccountState {
    let state = this.accounts.get(key)
    if (!state) {
      state = U.createEmptyAccountState()
      this.accounts.set(key, state)
    }
    return state
  }
  private abortInFlight(markPending: boolean): void {
    if (!this.inFlight) {
      return
    }
    const active = this.inFlight
    this.inFlight = null
    if (markPending) {
      this.account(active.accountKey).pendingAutoSync = true
    }
    active.controller.abort()
  }

  private handleFetchFailure(
    state: AccountState,
    targetKey: string,
    trigger: FetchTrigger,
    allowUnavailableCommit: boolean
  ): FetchOutcome {
    if (state.snapshot && state.snapshot.status !== 'unavailable') {
      state.snapshot = { ...state.snapshot, stale: true }
      if (targetKey === this.accountKey) {
        this.emit()
      }
    } else if (allowUnavailableCommit) {
      this.commitSnapshot(state, targetKey, {
        sourcePath: state.preferredPath ?? '/usage',
        status: 'unavailable'
      })
    }
    if (trigger === 'auto') {
      // Apply auto cooldown and keep pendingAutoSync so failures do not hammer background tabs.
      state.lastAutoSyncAt = this.now()
      state.pendingAutoSync = true
    }
    return 'error'
  }

  private runFetch(trigger: FetchTrigger): Promise<FetchOutcome> {
    if (this.isSendInFlight()) {
      return Promise.resolve('aborted')
    }
    if (this.inFlight?.accountKey === this.accountKey) {
      return this.inFlight.promise
    }
    const targetKey = this.accountKey
    const state = this.account(targetKey)
    const controller = new AbortController()
    const isStaleOrAborted = (): boolean =>
      controller.signal.aborted || this.accountKey !== targetKey || this.isSendInFlight()
    const promise = U.invokeUsageFetcher(this.fetcher, {
      accountKey: targetKey,
      preferredPath: state.preferredPath,
      trigger,
      signal: controller.signal
    })
      .then((res): FetchOutcome => {
        if (isStaleOrAborted()) {
          return 'aborted'
        }
        if (res === null) {
          return this.handleFetchFailure(state, targetKey, trigger, true)
        }
        const resolvedKey = U.resolveAccountHintKey(res.accountHint, targetKey)
        if (targetKey !== 'default' && resolvedKey !== targetKey) {
          // Never switch back to or display another account's usage when the active account is already bound.
          return this.handleFetchFailure(state, targetKey, trigger, false)
        }
        const commitState = resolvedKey === targetKey ? state : this.account(resolvedKey)
        if (resolvedKey !== this.accountKey) {
          this.accountKey = resolvedKey
        }
        commitState.turnsSinceSync = 0
        commitState.pendingAutoSync = false
        const snap = this.commitSnapshot(commitState, resolvedKey, res)
        if (snap.status !== 'unavailable' && res.sourcePath !== 'rate_limit_banner') {
          commitState.preferredPath = res.sourcePath
        }
        commitState.lastAutoSyncAt =
          trigger === 'auto' ? snap.fetchedAt : commitState.lastAutoSyncAt
        return 'ok'
      })
      .catch((): FetchOutcome => {
        if (isStaleOrAborted()) {
          return 'aborted'
        }
        return this.handleFetchFailure(state, targetKey, trigger, false)
      })
      .finally(() => {
        if (this.inFlight?.controller === controller) {
          this.inFlight = null
        }
      })
    this.inFlight = { accountKey: targetKey, controller, promise }
    return promise
  }

  private commitSnapshot(
    state: AccountState,
    accountKey: string,
    res: GeminiWebUsageFetchResult
  ): GeminiWebUsageSnapshot {
    const nowMs = this.now()
    state.snapshot = U.buildUsageSnapshot(accountKey, res, state.turnsSinceSync, nowMs)
    if (accountKey === this.accountKey) {
      this.emit()
    }
    return U.projectSnapshot(state.snapshot, state.turnsSinceSync, nowMs)
  }

  private emit(): void {
    const snapshot = this.getSnapshot()
    for (const listener of this.listeners) {
      listener(snapshot)
    }
  }
}
