import type { StandbyKind } from './standby-launch-key'
import type {
  ActiveStandbySlot,
  StandbyHandle,
  StandbyPoolSnapshot,
  StandbyTakeMissReason,
  StandbyTakenMeta
} from './standby-prewarm-types'

export function normalizeStandbyMaxSlots(maxSlots: number): number {
  if (!Number.isFinite(maxSlots)) {
    return 1
  }
  return Math.max(1, Math.floor(maxSlots))
}

export function isStandbySlotReusable(slot: ActiveStandbySlot): boolean {
  return !slot.failed && (!slot.settled || slot.handle?.isAlive() === true)
}

export function createActiveStandbySlot(args: {
  key: string
  kind: StandbyKind
  agent: string
  nowMs: number
}): ActiveStandbySlot {
  return {
    key: args.key,
    kind: args.kind,
    agent: args.agent,
    createdAt: args.nowMs,
    lastUsedAt: args.nowMs,
    settled: false,
    failed: false,
    handle: null,
    disposePromise: null,
    cleanupTasks: [],
    abort: new AbortController(),
    timer: null,
    ready: Promise.resolve(null)
  }
}

export function clearStandbySlotTimer(slot: ActiveStandbySlot): void {
  if (slot.timer) {
    clearTimeout(slot.timer)
    slot.timer = null
  }
}

export function registerStandbySlotCleanup(slot: ActiveStandbySlot, task: Promise<void>): void {
  slot.cleanupTasks.push(task.catch(() => undefined))
}

export function disposeStandbySlotHandleOnce(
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

export async function disposeStandbySlotAndCleanups(
  slot: ActiveStandbySlot,
  handle: StandbyHandle<unknown> | null
): Promise<void> {
  await disposeStandbySlotHandleOnce(slot, handle)
  await Promise.all(slot.cleanupTasks)
}

/** Finds the least recently used slot; ties keep insertion order (oldest first). */
export function findLruStandbySlot(
  slots: ReadonlyMap<string, ActiveStandbySlot>
): ActiveStandbySlot | null {
  let victim: ActiveStandbySlot | null = null
  for (const slot of slots.values()) {
    if (!victim || slot.lastUsedAt < victim.lastUsedAt) {
      victim = slot
    }
  }
  return victim
}

export function evictSlotForInsert(
  slots: Map<string, ActiveStandbySlot>,
  key: string,
  maxSlots: number
): ActiveStandbySlot | null {
  const existing = slots.get(key)
  if (existing) {
    slots.delete(key)
    return existing
  }
  if (slots.size >= maxSlots) {
    const victim = findLruStandbySlot(slots)
    if (victim) {
      slots.delete(victim.key)
      return victim
    }
  }
  return null
}

/** Finds the most recently active slot for snapshot reporting; ties prefer latest inserted. */
export function findLatestStandbySlot(
  slots: ReadonlyMap<string, ActiveStandbySlot>
): ActiveStandbySlot | null {
  let latest: ActiveStandbySlot | null = null
  for (const slot of slots.values()) {
    if (!latest || slot.lastUsedAt >= latest.lastUsedAt) {
      latest = slot
    }
  }
  return latest
}

export function buildStandbyPoolSnapshot(
  slots: ReadonlyMap<string, ActiveStandbySlot>
): StandbyPoolSnapshot {
  const latest = findLatestStandbySlot(slots)
  if (!latest) {
    return {
      hasSlot: false,
      key: null,
      kind: null,
      agent: null,
      settled: false,
      slotCount: 0
    }
  }
  return {
    hasSlot: true,
    key: latest.key,
    kind: latest.kind,
    agent: latest.agent,
    settled: latest.settled,
    slotCount: slots.size
  }
}

export function selectStandbySlotForTake(
  slots: Map<string, ActiveStandbySlot>,
  key: string,
  kind: StandbyKind,
  maxSlots: number
):
  | { slot: ActiveStandbySlot; missReason?: undefined; retire?: undefined }
  | { slot?: undefined; missReason: StandbyTakeMissReason; retire?: ActiveStandbySlot } {
  if (maxSlots === 1) {
    const current = slots.values().next().value
    if (!current) {
      return { missReason: 'no_slot' }
    }
    if (current.kind !== kind) {
      slots.delete(current.key)
      return { missReason: 'kind_mismatch', retire: current }
    }
    if (current.key !== key) {
      slots.delete(current.key)
      return { missReason: 'key_mismatch', retire: current }
    }
    return { slot: current }
  }
  const matched = slots.get(key)
  if (!matched || matched.kind !== kind) {
    return { missReason: classifyMultiSlotTakeMiss(slots, kind) }
  }
  return { slot: matched }
}

export function classifyMultiSlotTakeMiss(
  slots: ReadonlyMap<string, ActiveStandbySlot>,
  kind: StandbyKind
): StandbyTakeMissReason {
  if (slots.size === 0) {
    return 'no_slot'
  }
  for (const slot of slots.values()) {
    if (slot.kind === kind) {
      return 'key_mismatch'
    }
  }
  return 'kind_mismatch'
}

export function resolveFailedClaimMissReason(input: {
  disposed: boolean
  signalAborted: boolean
  slotAborted: boolean
}): StandbyTakeMissReason {
  if (input.disposed) {
    return 'disposed'
  }
  if (input.signalAborted || input.slotAborted) {
    return 'aborted'
  }
  return 'dead_handle'
}

export function notifyStandbySlotTaken(
  listeners: ReadonlySet<(meta: StandbyTakenMeta) => void>,
  meta: StandbyTakenMeta
): void {
  for (const listener of listeners) {
    try {
      listener(meta)
    } catch {
      // Why: listener errors must never break or fail standby handle ownership transfer.
    }
  }
}
