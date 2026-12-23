import type { StandbyKind } from './standby-launch-key'
import {
  buildStandbyPoolSnapshot,
  clearStandbySlotTimer,
  createActiveStandbySlot,
  disposeStandbySlotAndCleanups,
  disposeStandbySlotHandleOnce,
  evictSlotForInsert,
  isStandbySlotReusable,
  normalizeStandbyMaxSlots,
  notifyStandbySlotTaken,
  registerStandbySlotCleanup,
  resolveFailedClaimMissReason,
  selectStandbySlotForTake
} from './standby-prewarm-slot-utils'
import type {
  ActiveStandbySlot,
  StandbyCreateFn,
  StandbyHandle,
  StandbyPoolSnapshot,
  StandbyTakeResult,
  StandbyTakenMeta
} from './standby-prewarm-types'

export {
  buildStandbyLaunchKey,
  type StandbyKind,
  type StandbyLaunchSignatureInput
} from './standby-launch-key'
export type {
  StandbyHandle,
  StandbyPoolSnapshot,
  StandbyTakeMissReason,
  StandbyTakeResult,
  StandbyTakenMeta
} from './standby-prewarm-types'

export const DEFAULT_STANDBY_IDLE_TTL_MS = 300_000
export const DEFAULT_STANDBY_FAILURE_COOLDOWN_MS = 60_000
export const DEFAULT_STANDBY_MAX_SLOTS = 2

/**
 * Bounded-slot, zero-token standby pool shared by Codex App-Server and ACP agents.
 * Why: keeps at most `maxSlots` pre-initialized children alive (LRU eviction when full) so taking
 * a slot transfers 100% exclusive process ownership to the chat without cross-agent thrashing.
 */
export class SingleSlotStandbyPool {
  private readonly maxSlots: number
  private readonly slots = new Map<string, ActiveStandbySlot>()
  private readonly inFlightTakes = new Set<ActiveStandbySlot>()
  private readonly retiringDisposes = new Set<Promise<void>>()
  private retirementTail: Promise<void> = Promise.resolve()
  private readonly failureCooldownUntil = new Map<string, number>()
  private readonly slotTakenListeners = new Set<(meta: StandbyTakenMeta) => void>()
  private disposed = false

  constructor(
    private readonly now: () => number = Date.now,
    maxSlots = 1
  ) {
    this.maxSlots = normalizeStandbyMaxSlots(maxSlots)
  }

  peekState(): StandbyPoolSnapshot {
    return buildStandbyPoolSnapshot(this.slots)
  }

  onSlotTaken(listener: (meta: StandbyTakenMeta) => void): () => void {
    this.slotTakenListeners.add(listener)
    return () => this.slotTakenListeners.delete(listener)
  }

  async prewarm<T>(args: {
    key: string
    kind: StandbyKind
    agent: string
    create: StandbyCreateFn<T>
    idleTtlMs?: number
    cooldownMs?: number
  }): Promise<boolean> {
    if (this.disposed) {
      return false
    }
    const nowMs = this.now()
    const cooldownUntil = this.failureCooldownUntil.get(args.key)
    if (cooldownUntil !== undefined && cooldownUntil > nowMs) {
      return false
    }
    const idleTtlMs = args.idleTtlMs ?? DEFAULT_STANDBY_IDLE_TTL_MS
    const cooldownMs = args.cooldownMs ?? DEFAULT_STANDBY_FAILURE_COOLDOWN_MS

    const existing = this.slots.get(args.key)
    if (existing && isStandbySlotReusable(existing)) {
      existing.lastUsedAt = nowMs
      this.slots.delete(args.key)
      this.slots.set(args.key, existing)
      this.refreshTimer(existing, idleTtlMs)
      return true
    }

    const evicted = evictSlotForInsert(this.slots, args.key, this.maxSlots)
    const slot = createActiveStandbySlot({
      key: args.key,
      kind: args.kind,
      agent: args.agent,
      nowMs
    })
    slot.timer = this.scheduleExpiry(slot, idleTtlMs)
    this.slots.set(slot.key, slot)

    const waitBeforeCreate = evicted
      ? this.retireSlot(evicted)
      : this.slots.size + this.retiringDisposes.size > this.maxSlots
        ? this.retirementTail
        : null

    slot.ready = (async (): Promise<StandbyHandle<unknown> | null> => {
      if (waitBeforeCreate) {
        await waitBeforeCreate.catch(() => undefined)
      }
      if (this.disposed || slot.abort.signal.aborted || !this.isSlotOwned(slot)) {
        this.dropSlot(slot)
        return null
      }
      try {
        const handle = await args.create(slot.abort.signal, (task) =>
          registerStandbySlotCleanup(slot, task)
        )
        if (
          this.disposed ||
          slot.abort.signal.aborted ||
          !this.isSlotOwned(slot) ||
          !handle.isAlive()
        ) {
          await disposeStandbySlotHandleOnce(slot, handle)
          this.dropSlot(slot)
          return null
        }
        slot.handle = handle
        slot.settled = true
        return handle
      } catch {
        slot.failed = true
        slot.settled = true
        if (!slot.abort.signal.aborted && !this.disposed) {
          this.failureCooldownUntil.set(args.key, this.now() + cooldownMs)
        }
        this.dropSlot(slot)
        return null
      }
    })()

    return true
  }

  /**
   * One-shot ownership transfer with structured miss diagnostics: moves the matching slot
   * synchronously into `inFlightTakes` so caller cancellation and shutdown share one dispose path.
   */
  async takeWithReason<T>(
    key: string,
    kind: StandbyKind,
    signal?: AbortSignal
  ): Promise<StandbyTakeResult<T>> {
    if (this.disposed) {
      return { handle: null, missReason: 'disposed' }
    }
    if (signal?.aborted) {
      return { handle: null, missReason: 'aborted' }
    }
    if (this.slots.size === 0) {
      return { handle: null, missReason: 'no_slot' }
    }

    const selected = selectStandbySlotForTake(this.slots, key, kind, this.maxSlots)
    if (!selected.slot) {
      if (selected.retire) {
        void this.retireSlot(selected.retire)
      }
      return { handle: null, missReason: selected.missReason }
    }
    return this.claimSlot<T>(selected.slot, signal)
  }

  async take<T>(
    key: string,
    kind: StandbyKind,
    signal?: AbortSignal
  ): Promise<StandbyHandle<T> | null> {
    return (await this.takeWithReason<T>(key, kind, signal)).handle
  }

  async clear(_reason?: string): Promise<void> {
    if (this.slots.size === 0) {
      return
    }
    const active = [...this.slots.values()]
    this.slots.clear()
    await Promise.all(active.map((slot) => this.retireSlot(slot)))
  }

  async disposeAll(): Promise<void> {
    this.disposed = true
    const active = [...this.slots.values()]
    this.slots.clear()
    const tasks: Promise<void>[] = active.map((slot) => this.retireSlot(slot))
    for (const taking of this.inFlightTakes) {
      tasks.push(this.retireSlot(taking))
    }
    for (const retiring of this.retiringDisposes) {
      tasks.push(retiring)
    }
    await Promise.all(tasks)
    this.failureCooldownUntil.clear()
  }

  /** Test-only helper to clear timers, handles, and cooldowns between cases. */
  async resetForTests(): Promise<void> {
    await this.disposeAll()
    this.disposed = false
  }

  private async claimSlot<T>(
    current: ActiveStandbySlot,
    signal?: AbortSignal
  ): Promise<StandbyTakeResult<T>> {
    this.slots.delete(current.key)
    clearStandbySlotTimer(current)
    this.inFlightTakes.add(current)

    let retiredTask: Promise<void> | null = null
    const ensureRetired = (): Promise<void> => {
      if (!retiredTask) {
        retiredTask = this.retireSlot(current)
      }
      return retiredTask
    }
    const onSignalAbort = (): void => {
      void ensureRetired()
    }
    signal?.addEventListener('abort', onSignalAbort, { once: true })
    if (signal?.aborted) {
      onSignalAbort()
    }

    let handle: StandbyHandle<unknown> | null = null
    try {
      handle = await current.ready
    } finally {
      signal?.removeEventListener('abort', onSignalAbort)
      this.inFlightTakes.delete(current)
    }

    if (
      this.disposed ||
      signal?.aborted ||
      current.abort.signal.aborted ||
      current.disposePromise !== null ||
      !handle ||
      !handle.isAlive()
    ) {
      const missReason = resolveFailedClaimMissReason({
        disposed: this.disposed,
        signalAborted: Boolean(signal?.aborted),
        slotAborted: current.abort.signal.aborted
      })
      if (handle && !current.handle) {
        current.handle = handle
      }
      // Why: keep failed/aborted take cleanup (including late open background cleanups) on the
      // retirement chain so subsequent prewarms honor maxSlots and disposeAll() awaits completion.
      const retiring = ensureRetired()
      if (missReason !== 'aborted' && missReason !== 'disposed') {
        await retiring
      }
      return { handle: null, missReason }
    }
    current.handle = null
    notifyStandbySlotTaken(this.slotTakenListeners, {
      key: current.key,
      kind: current.kind,
      agent: current.agent
    })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers partition standby handles by distinct kind + key signature
    return { handle: handle as StandbyHandle<T> }
  }

  private isSlotOwned(slot: ActiveStandbySlot): boolean {
    return this.slots.get(slot.key) === slot || this.inFlightTakes.has(slot)
  }

  private retireSlot(slot: ActiveStandbySlot): Promise<void> {
    clearStandbySlotTimer(slot)
    slot.abort.abort()
    const task = (async () => {
      const handle = slot.handle ?? (await slot.ready.catch(() => null))
      await disposeStandbySlotAndCleanups(slot, handle)
    })()
    this.retiringDisposes.add(task)
    this.retirementTail = this.retirementTail.then(
      () => task,
      () => task
    )
    void task.finally(() => this.retiringDisposes.delete(task))
    return task
  }

  private scheduleExpiry(
    slot: ActiveStandbySlot,
    idleTtlMs: number
  ): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      if (this.slots.get(slot.key) === slot) {
        this.slots.delete(slot.key)
        void this.retireSlot(slot)
      }
    }, idleTtlMs)
    timer.unref?.()
    return timer
  }

  private refreshTimer(slot: ActiveStandbySlot, idleTtlMs: number): void {
    clearStandbySlotTimer(slot)
    slot.timer = this.scheduleExpiry(slot, idleTtlMs)
  }

  private dropSlot(slot: ActiveStandbySlot): void {
    clearStandbySlotTimer(slot)
    if (this.slots.get(slot.key) === slot) {
      this.slots.delete(slot.key)
    }
  }
}

export const sharedStandbyPrewarmPool = new SingleSlotStandbyPool(
  Date.now,
  DEFAULT_STANDBY_MAX_SLOTS
)
