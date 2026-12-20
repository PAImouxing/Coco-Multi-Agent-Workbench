import type { StandbyKind } from './standby-launch-key'
import type {
  ActiveStandbySlot,
  StandbyHandle,
  StandbyPoolSnapshot,
  StandbyTakeMissReason,
  StandbyTakeResult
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
  StandbyTakeResult
} from './standby-prewarm-types'

export const DEFAULT_STANDBY_IDLE_TTL_MS = 60_000
export const DEFAULT_STANDBY_FAILURE_COOLDOWN_MS = 60_000

/**
 * Single-slot, zero-token standby pool shared by Codex App-Server and ACP agents.
 * Why: keeps at most one pre-initialized child alive (peak <= 1) so taking it transfers
 * 100% exclusive process ownership to the chat (preserving Windows Stop and crash isolation).
 */
export class SingleSlotStandbyPool {
  private slot: ActiveStandbySlot | null = null
  private readonly inFlightTakes = new Set<ActiveStandbySlot>()
  private readonly retiringDisposes = new Set<Promise<void>>()
  private retirementTail: Promise<void> = Promise.resolve()
  private readonly failureCooldownUntil = new Map<string, number>()
  private disposed = false

  constructor(private readonly now: () => number = Date.now) {}

  peekState(): StandbyPoolSnapshot {
    if (!this.slot) {
      return { hasSlot: false, key: null, kind: null, agent: null, settled: false }
    }
    return {
      hasSlot: true,
      key: this.slot.key,
      kind: this.slot.kind,
      agent: this.slot.agent,
      settled: this.slot.settled
    }
  }

  async prewarm<T>(args: {
    key: string
    kind: StandbyKind
    agent: string
    create: (signal: AbortSignal) => Promise<StandbyHandle<T>>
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

    if (
      this.slot &&
      this.slot.key === args.key &&
      !this.slot.failed &&
      (!this.slot.settled || this.slot.handle?.isAlive() === true)
    ) {
      this.refreshTimer(this.slot, idleTtlMs)
      return true
    }

    // Synchronously swap the single slot and serialize creation behind previous slot retirement
    // so peak live standby handles never exceed 1 even under rapid concurrent prewarm() calls.
    const previous = this.slot
    const abort = new AbortController()
    const slot: ActiveStandbySlot = {
      key: args.key,
      kind: args.kind,
      agent: args.agent,
      createdAt: nowMs,
      settled: false,
      failed: false,
      handle: null,
      disposePromise: null,
      abort,
      timer: null,
      ready: Promise.resolve(null)
    }
    slot.timer = this.scheduleExpiry(slot, idleTtlMs)
    this.slot = slot

    const waitBeforeCreate = previous
      ? this.retireSlot(previous)
      : this.retiringDisposes.size > 0
        ? this.retirementTail
        : null

    slot.ready = (async (): Promise<StandbyHandle<unknown> | null> => {
      if (waitBeforeCreate) {
        await waitBeforeCreate.catch(() => undefined)
      }
      const stillOwnedBeforeCreate = this.slot === slot || this.inFlightTakes.has(slot)
      if (this.disposed || abort.signal.aborted || !stillOwnedBeforeCreate) {
        if (this.slot === slot) {
          this.dropSlot(slot)
        }
        return null
      }
      try {
        const handle = await args.create(abort.signal)
        const stillOwned = this.slot === slot || this.inFlightTakes.has(slot)
        if (this.disposed || abort.signal.aborted || !stillOwned || !handle.isAlive()) {
          await this.disposeSlotHandleOnce(slot, handle)
          if (this.slot === slot) {
            this.dropSlot(slot)
          }
          return null
        }
        slot.handle = handle
        slot.settled = true
        return handle
      } catch {
        slot.failed = true
        slot.settled = true
        if (!abort.signal.aborted && !this.disposed) {
          this.failureCooldownUntil.set(args.key, this.now() + cooldownMs)
        }
        if (this.slot === slot) {
          this.dropSlot(slot)
        }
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
    const current = this.slot
    if (!current) {
      return { handle: null, missReason: 'no_slot' }
    }
    if (current.kind !== kind) {
      this.slot = null
      void this.retireSlot(current)
      return { handle: null, missReason: 'kind_mismatch' }
    }
    if (current.key !== key) {
      this.slot = null
      void this.retireSlot(current)
      return { handle: null, missReason: 'key_mismatch' }
    }
    this.slot = null
    if (current.timer) {
      clearTimeout(current.timer)
      current.timer = null
    }
    this.inFlightTakes.add(current)

    const onSignalAbort = (): void => {
      current.abort.abort()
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
      await this.disposeSlotHandleOnce(current, handle)
      const missReason: StandbyTakeMissReason = this.disposed
        ? 'disposed'
        : signal?.aborted || current.abort.signal.aborted
          ? 'aborted'
          : 'dead_handle'
      return { handle: null, missReason }
    }
    current.handle = null
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers partition standby handles by distinct kind + key signature
    return { handle: handle as StandbyHandle<T> }
  }

  async take<T>(
    key: string,
    kind: StandbyKind,
    signal?: AbortSignal
  ): Promise<StandbyHandle<T> | null> {
    return (await this.takeWithReason<T>(key, kind, signal)).handle
  }

  async clear(_reason?: string): Promise<void> {
    const current = this.slot
    if (!current) {
      return
    }
    this.slot = null
    await this.retireSlot(current)
  }

  async disposeAll(): Promise<void> {
    this.disposed = true
    const current = this.slot
    this.slot = null
    const tasks: Promise<void>[] = []
    if (current) {
      tasks.push(this.retireSlot(current))
    }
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

  private disposeSlotHandleOnce(
    slot: ActiveStandbySlot,
    handle: StandbyHandle<unknown> | null
  ): Promise<void> {
    if (slot.disposePromise) {
      return slot.disposePromise
    }
    const target = handle ?? slot.handle
    slot.handle = null
    if (!target) {
      return Promise.resolve()
    }
    const task = target.dispose().catch(() => undefined)
    slot.disposePromise = task
    return task
  }

  private retireSlot(slot: ActiveStandbySlot): Promise<void> {
    if (slot.timer) {
      clearTimeout(slot.timer)
      slot.timer = null
    }
    slot.abort.abort()
    const task = (async () => {
      const handle = slot.handle ?? (await slot.ready.catch(() => null))
      await this.disposeSlotHandleOnce(slot, handle)
    })()
    this.retiringDisposes.add(task)
    this.retirementTail = this.retirementTail.then(
      () => task,
      () => task
    )
    void task.finally(() => {
      this.retiringDisposes.delete(task)
    })
    return task
  }

  private scheduleExpiry(
    slot: ActiveStandbySlot,
    idleTtlMs: number
  ): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      if (this.slot === slot) {
        this.slot = null
        void this.retireSlot(slot)
      }
    }, idleTtlMs)
    timer.unref?.()
    return timer
  }

  private refreshTimer(slot: ActiveStandbySlot, idleTtlMs: number): void {
    if (slot.timer) {
      clearTimeout(slot.timer)
    }
    slot.timer = this.scheduleExpiry(slot, idleTtlMs)
  }

  private dropSlot(slot: ActiveStandbySlot): void {
    if (slot.timer) {
      clearTimeout(slot.timer)
      slot.timer = null
    }
    if (this.slot === slot) {
      this.slot = null
    }
  }
}

export const sharedStandbyPrewarmPool = new SingleSlotStandbyPool()
