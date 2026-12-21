import type { ToastT } from 'sonner'
import type {
  NotificationCategory,
  NotificationSchedulerSnapshot,
  RateLimitSummary,
  ScheduledToastItem
} from './coco-notification-scheduler-types'

export type SchedulerInternalEntry = {
  key: string
  seq: number
  primaryId: string | number
  memberIds: (string | number)[]
  toast: ToastT
  persistent: boolean
  repeatCount: number
  rateLimitSummary: RateLimitSummary | null
  dedupeSignature: string | null
  category: NotificationCategory
  updatedAt: number
  remainingMs: number | null
  lastTickAt: number | null
  visible: boolean
}

export function sortSchedulerEntries(
  entries: readonly SchedulerInternalEntry[]
): SchedulerInternalEntry[] {
  const persistent = entries.filter((item) => item.persistent).sort((a, b) => a.seq - b.seq)
  const normal = entries
    .filter((item) => !item.persistent)
    .sort((a, b) => (b.updatedAt !== a.updatedAt ? b.updatedAt - a.updatedAt : b.seq - a.seq))
  // Why persistent first: flex-col-reverse anchors index 0 at the bottom so persistent tasks stay grounded.
  return [...persistent, ...normal]
}

export function toScheduledToastItem(
  entry: SchedulerInternalEntry,
  paused: boolean,
  queued: boolean
): ScheduledToastItem {
  return {
    key: entry.key,
    primaryId: entry.primaryId,
    memberIds: [...entry.memberIds],
    toast: entry.toast,
    persistent: entry.persistent,
    repeatCount: entry.repeatCount,
    rateLimitSummary: entry.rateLimitSummary ? { ...entry.rateLimitSummary } : null,
    remainingMs: entry.remainingMs,
    paused,
    queued
  }
}

export function applySchedulerLayout({
  entries,
  maxVisible,
  externalPersistentCount,
  hovered,
  expandedOverflow,
  frozenOrderKeys,
  paused,
  now
}: {
  entries: SchedulerInternalEntry[]
  maxVisible: number
  externalPersistentCount: number
  hovered: boolean
  expandedOverflow: boolean
  frozenOrderKeys: readonly string[] | null
  paused: boolean
  now: number
}): boolean {
  const ordered = sortSchedulerEntries(entries)
  const totalBudget = Math.max(0, maxVisible - externalPersistentCount)
  const visibleSet = new Set<string>()

  if (hovered && frozenOrderKeys !== null) {
    // Why: keep hovered layout frozen while strictly honoring totalBudget so external + toast never exceed maxVisible.
    const orderedKeys = new Set(ordered.map((item) => item.key))
    for (const key of frozenOrderKeys) {
      if (orderedKeys.has(key) && visibleSet.size < totalBudget) {
        visibleSet.add(key)
      }
    }
  } else {
    // Why: ordered places persistent items first; strictly cap visible toasts to totalBudget so external + toast never exceed maxVisible.
    // Overflow items stay in queuedItems (never expiring prematurely) and remain reachable via the overflow drawer.
    for (const item of ordered) {
      if (visibleSet.size >= totalBudget) {
        break
      }
      visibleSet.add(item.key)
    }
  }

  for (const entry of entries) {
    entry.visible = visibleSet.has(entry.key)
    entry.lastTickAt = !entry.persistent && entry.visible && !paused ? now : null
  }
  return ordered.length > visibleSet.size ? expandedOverflow : false
}

export function buildSchedulerSnapshot({
  entries,
  hovered,
  paused,
  expandedOverflow,
  frozenOrderKeys,
  now
}: {
  entries: readonly SchedulerInternalEntry[]
  hovered: boolean
  paused: boolean
  expandedOverflow: boolean
  frozenOrderKeys: readonly string[] | null
  now: number
}): NotificationSchedulerSnapshot {
  const ordered = sortSchedulerEntries(entries)
  let visibleEntries: SchedulerInternalEntry[]
  if (hovered && frozenOrderKeys !== null) {
    const byKey = new Map(ordered.map((item) => [item.key, item]))
    const frozen = frozenOrderKeys
      .map((key) => byKey.get(key))
      .filter((item): item is SchedulerInternalEntry => item !== undefined && item.visible)
    const frozenSet = new Set(frozen.map((item) => item.key))
    visibleEntries = [
      ...frozen,
      ...ordered.filter((item) => item.visible && !frozenSet.has(item.key))
    ]
  } else {
    visibleEntries = ordered.filter((item) => item.visible)
  }

  const queuedEntries = ordered.filter((item) => !item.visible)
  let nextDeadlineAt: number | null = null
  if (!paused) {
    for (const entry of visibleEntries) {
      if (!entry.persistent && entry.remainingMs !== null) {
        const deadline = now + Math.max(0, entry.remainingMs)
        if (nextDeadlineAt === null || deadline < nextDeadlineAt) {
          nextDeadlineAt = deadline
        }
      }
    }
  }
  return {
    visibleItems: visibleEntries.map((entry) => toScheduledToastItem(entry, paused, false)),
    queuedItems: queuedEntries.map((entry) => toScheduledToastItem(entry, paused, true)),
    overflowCount: queuedEntries.length,
    expandedOverflow,
    paused,
    hovered,
    nextDeadlineAt
  }
}
