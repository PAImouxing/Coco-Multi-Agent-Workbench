import type { ToastT } from 'sonner'
import {
  applySchedulerLayout,
  buildSchedulerSnapshot,
  sortSchedulerEntries,
  toScheduledToastItem,
  type SchedulerInternalEntry
} from './coco-notification-scheduler-layout'
import { upsertScheduledToast } from './coco-notification-lifecycle'
import {
  DEDUPE_WINDOW_MS,
  DEFAULT_SUCCESS_INFO_DURATION_MS,
  DEFAULT_WARNING_ERROR_DURATION_MS,
  MAX_VISIBLE_NOTIFICATIONS,
  RATE_LIMIT_MAX_NORMAL_PER_CATEGORY,
  RATE_LIMIT_WINDOW_MS,
  RESUME_MIN_REMAINING_MS,
  type NotificationCategory,
  type NotificationSchedulerOptions,
  type NotificationSchedulerSnapshot,
  type ScheduledToastItem
} from './coco-notification-scheduler-types'

export class CocoNotificationScheduler {
  private readonly maxVisible: number
  private readonly successInfoDurationMs: number
  private readonly warningErrorDurationMs: number
  private readonly resumeMinRemainingMs: number
  private readonly dedupeWindowMs: number
  private readonly rateLimitWindowMs: number
  private readonly rateLimitThreshold: number

  private entries: SchedulerInternalEntry[] = []
  private idToKey = new Map<string | number, string>()
  private toastRefById = new Map<string | number, ToastT>()
  private recentByCategory = new Map<NotificationCategory, number[]>()
  private nextSeq = 1
  private hovered = false
  private focusWithin = false
  private documentHidden = false
  private expandedOverflow = false
  private externalPersistentCount = 0
  private frozenOrderKeys: string[] | null = null

  constructor(options?: NotificationSchedulerOptions) {
    this.maxVisible = options?.maxVisible ?? MAX_VISIBLE_NOTIFICATIONS
    this.successInfoDurationMs = options?.successInfoDurationMs ?? DEFAULT_SUCCESS_INFO_DURATION_MS
    this.warningErrorDurationMs =
      options?.warningErrorDurationMs ?? DEFAULT_WARNING_ERROR_DURATION_MS
    this.resumeMinRemainingMs = options?.resumeMinRemainingMs ?? RESUME_MIN_REMAINING_MS
    this.dedupeWindowMs = options?.dedupeWindowMs ?? DEDUPE_WINDOW_MS
    this.rateLimitWindowMs = options?.rateLimitWindowMs ?? RATE_LIMIT_WINDOW_MS
    this.rateLimitThreshold = options?.rateLimitThreshold ?? RATE_LIMIT_MAX_NORMAL_PER_CATEGORY
  }

  private isPaused(): boolean {
    return this.hovered || this.focusWithin || this.documentHidden
  }

  private advanceVisibleTimers(now: number): void {
    const paused = this.isPaused()
    for (const entry of this.entries) {
      if (entry.persistent || entry.remainingMs === null || !entry.visible || paused) {
        entry.lastTickAt = null
        continue
      }
      if (entry.lastTickAt !== null && now > entry.lastTickAt) {
        entry.remainingMs = Math.max(0, entry.remainingMs - (now - entry.lastTickAt))
      }
      entry.lastTickAt = now
    }
  }

  private applyResumeFloor(wasPaused: boolean, now: number): void {
    if (!wasPaused || this.isPaused()) {
      return
    }
    for (const entry of this.entries) {
      if (!entry.persistent && entry.visible && entry.remainingMs !== null) {
        if (entry.remainingMs < this.resumeMinRemainingMs) {
          entry.remainingMs = this.resumeMinRemainingMs
        }
        entry.lastTickAt = now
      }
    }
  }

  private resetInteractionIfEmpty(): void {
    if (this.entries.length > 0) {
      return
    }
    this.hovered = false
    this.focusWithin = false
    this.frozenOrderKeys = null
    this.expandedOverflow = false
  }

  private recomputeLayout(now: number): void {
    this.resetInteractionIfEmpty()
    this.expandedOverflow = applySchedulerLayout({
      entries: this.entries,
      maxVisible: this.maxVisible,
      externalPersistentCount: this.externalPersistentCount,
      hovered: this.hovered,
      expandedOverflow: this.expandedOverflow,
      frozenOrderKeys: this.frozenOrderKeys,
      paused: this.isPaused(),
      now
    })
  }

  resetInteractionState(now: number): void {
    if (!this.hovered && !this.focusWithin && !this.frozenOrderKeys && !this.expandedOverflow) {
      return
    }
    const wasPaused = this.isPaused()
    this.advanceVisibleTimers(now)
    this.hovered = false
    this.focusWithin = false
    this.frozenOrderKeys = null
    this.expandedOverflow = false
    this.applyResumeFloor(wasPaused, now)
    this.recomputeLayout(now)
  }

  private recordCategoryArrival(category: NotificationCategory, now: number): number {
    const cutoff = now - this.rateLimitWindowMs
    const timestamps = (this.recentByCategory.get(category) ?? []).filter((ts) => ts >= cutoff)
    timestamps.push(now)
    this.recentByCategory.set(category, timestamps)
    return timestamps.length
  }

  private removeStaleMemberIds(activeIds: Set<string | number>): void {
    this.entries = this.entries.filter((entry) => {
      const members = entry.memberIds.filter((id) => activeIds.has(id))
      if (members.length === 0) {
        return false
      }
      entry.memberIds = members
      const latestMember = members.at(-1)
      if (!activeIds.has(entry.primaryId) && latestMember !== undefined) {
        entry.primaryId = latestMember
      }
      return true
    })
    for (const [id] of this.idToKey) {
      if (!activeIds.has(id)) {
        this.idToKey.delete(id)
        this.toastRefById.delete(id)
      }
    }
  }

  syncToasts(rawToasts: readonly ToastT[], now: number): void {
    this.advanceVisibleTimers(now)
    this.removeStaleMemberIds(new Set(rawToasts.map((item) => item.id)))
    const ctx = {
      entries: this.entries,
      idToKey: this.idToKey,
      toastRefById: this.toastRefById,
      allocateSeq: () => this.nextSeq++,
      recordCategoryArrival: (category: NotificationCategory, ts: number) =>
        this.recordCategoryArrival(category, ts),
      isPaused: () => this.isPaused(),
      successInfoDurationMs: this.successInfoDurationMs,
      warningErrorDurationMs: this.warningErrorDurationMs,
      dedupeWindowMs: this.dedupeWindowMs,
      rateLimitThreshold: this.rateLimitThreshold
    }
    for (let index = rawToasts.length - 1; index >= 0; index -= 1) {
      upsertScheduledToast(ctx, rawToasts[index], now)
    }
    this.recomputeLayout(now)
  }

  setHovered(hovered: boolean, now: number): void {
    if (this.hovered === hovered) {
      return
    }
    const wasPaused = this.isPaused()
    this.advanceVisibleTimers(now)
    this.hovered = hovered
    this.frozenOrderKeys = hovered
      ? sortSchedulerEntries(this.entries)
          .filter((item) => item.visible)
          .map((item) => item.key)
      : null
    this.applyResumeFloor(wasPaused, now)
    this.recomputeLayout(now)
  }

  setFocusWithin(focusWithin: boolean, now: number): void {
    if (this.focusWithin === focusWithin) {
      return
    }
    const wasPaused = this.isPaused()
    this.advanceVisibleTimers(now)
    this.focusWithin = focusWithin
    this.applyResumeFloor(wasPaused, now)
    this.recomputeLayout(now)
  }

  setDocumentHidden(hidden: boolean, now: number): void {
    if (this.documentHidden === hidden) {
      return
    }
    const wasPaused = this.isPaused()
    this.advanceVisibleTimers(now)
    this.documentHidden = hidden
    this.applyResumeFloor(wasPaused, now)
    this.recomputeLayout(now)
  }

  setExpandedOverflow(expanded: boolean, now: number): void {
    if (this.expandedOverflow === expanded) {
      return
    }
    this.advanceVisibleTimers(now)
    this.expandedOverflow = expanded
    this.recomputeLayout(now)
  }

  setExternalPersistentCount(count: number, now: number): void {
    const normalized = Math.max(0, Math.floor(count))
    if (this.externalPersistentCount === normalized) {
      return
    }
    this.advanceVisibleTimers(now)
    this.externalPersistentCount = normalized
    this.recomputeLayout(now)
  }

  dismissKey(key: string, now: number): (string | number)[] {
    this.advanceVisibleTimers(now)
    const index = this.entries.findIndex((item) => item.key === key)
    if (index === -1) {
      return []
    }
    const [removed] = this.entries.splice(index, 1)
    for (const id of removed.memberIds) {
      this.idToKey.delete(id)
      this.toastRefById.delete(id)
    }
    if (this.frozenOrderKeys) {
      this.frozenOrderKeys = this.frozenOrderKeys.filter((itemKey) => itemKey !== key)
    }
    this.recomputeLayout(now)
    return removed.memberIds
  }

  collectExpired(now: number): ScheduledToastItem[] {
    this.advanceVisibleTimers(now)
    if (this.isPaused()) {
      return []
    }
    const expired: SchedulerInternalEntry[] = []
    this.entries = this.entries.filter((entry) => {
      if (
        !entry.persistent &&
        entry.visible &&
        entry.remainingMs !== null &&
        entry.remainingMs <= 0
      ) {
        expired.push(entry)
        return false
      }
      return true
    })
    if (expired.length === 0) {
      return []
    }
    for (const entry of expired) {
      for (const id of entry.memberIds) {
        this.idToKey.delete(id)
        this.toastRefById.delete(id)
      }
    }
    this.recomputeLayout(now)
    return expired.map((entry) => toScheduledToastItem(entry, false, false))
  }

  getSnapshot(now: number): NotificationSchedulerSnapshot {
    this.advanceVisibleTimers(now)
    return buildSchedulerSnapshot({
      entries: this.entries,
      hovered: this.hovered,
      paused: this.isPaused(),
      expandedOverflow: this.expandedOverflow,
      frozenOrderKeys: this.frozenOrderKeys,
      now
    })
  }
}
