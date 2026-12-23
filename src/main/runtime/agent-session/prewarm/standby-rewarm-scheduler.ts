export const DEFAULT_STANDBY_REWARM_DELAY_MS = 150
export const DEFAULT_STANDBY_REWARM_MAX_TARGETS = 16

type RecordedRewarmTarget<TRequest, TContext> = {
  request: TRequest
  context: TContext
}

/**
 * Debounced per-slot-key async rewarm scheduler triggered after a standby slot is claimed.
 * Why: replenishes the exact taken standby slot shortly after send takeover without blocking the
 * hot turn and cancels cleanly on explicit clear, shutdown, binary upgrade, or account switch.
 */
export class StandbyRewarmScheduler<TRequest, TContext> {
  private readonly targets = new Map<string, RecordedRewarmTarget<TRequest, TContext>>()
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  private epoch = 0

  constructor(
    private readonly runRewarm: (request: TRequest, context: TContext) => Promise<unknown>,
    private readonly delayMs = DEFAULT_STANDBY_REWARM_DELAY_MS,
    private readonly maxTargets = DEFAULT_STANDBY_REWARM_MAX_TARGETS
  ) {}

  currentEpoch(): number {
    return this.epoch
  }

  recordTarget(
    slotKey: string,
    request: TRequest,
    context: TContext,
    expectedEpoch?: number
  ): void {
    if (expectedEpoch !== undefined && expectedEpoch !== this.epoch) {
      return
    }
    const key = slotKey.trim()
    if (!key) {
      return
    }
    this.clearTimer(key)
    this.targets.delete(key)
    this.targets.set(key, { request, context })
    while (this.targets.size > this.maxTargets) {
      const oldestKey = this.targets.keys().next().value
      if (oldestKey === undefined) {
        break
      }
      this.clearTimer(oldestKey)
      this.targets.delete(oldestKey)
    }
  }

  scheduleForKey(slotKey: string): boolean {
    const key = slotKey.trim()
    if (!key || !this.targets.has(key)) {
      return false
    }
    this.clearTimer(key)
    const timer = setTimeout(() => {
      if (this.timers.get(key) === timer) {
        this.timers.delete(key)
      }
      const target = this.targets.get(key)
      if (!target) {
        return
      }
      void this.runRewarm(target.request, target.context).catch(() => undefined)
    }, this.delayMs)
    timer.unref?.()
    this.timers.set(key, timer)
    return true
  }

  cancelAll(): void {
    this.epoch += 1
    for (const timer of this.timers.values()) {
      clearTimeout(timer)
    }
    this.timers.clear()
    this.targets.clear()
  }

  private clearTimer(key: string): void {
    const existing = this.timers.get(key)
    if (existing) {
      clearTimeout(existing)
      this.timers.delete(key)
    }
  }
}
