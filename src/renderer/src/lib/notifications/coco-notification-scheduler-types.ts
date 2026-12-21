import type { ToastT } from 'sonner'

export const DEFAULT_SUCCESS_INFO_DURATION_MS = 3000
export const DEFAULT_WARNING_ERROR_DURATION_MS = 6000
export const RESUME_MIN_REMAINING_MS = 1500
export const DEDUPE_WINDOW_MS = 3000
export const RATE_LIMIT_WINDOW_MS = 5000
export const RATE_LIMIT_MAX_NORMAL_PER_CATEGORY = 5
export const MAX_VISIBLE_NOTIFICATIONS = 3
export const MAX_STACK_VIEWPORT_RATIO = 0.45

export type NotificationCategory = 'success' | 'info' | 'warning' | 'error' | 'default'

export type RateLimitSummary = {
  category: NotificationCategory
  count: number
}

export type ScheduledToastItem = {
  key: string
  primaryId: string | number
  memberIds: (string | number)[]
  toast: ToastT
  persistent: boolean
  repeatCount: number
  rateLimitSummary: RateLimitSummary | null
  remainingMs: number | null
  paused: boolean
  queued: boolean
}

export type NotificationSchedulerSnapshot = {
  visibleItems: ScheduledToastItem[]
  queuedItems: ScheduledToastItem[]
  overflowCount: number
  expandedOverflow: boolean
  paused: boolean
  hovered: boolean
  nextDeadlineAt: number | null
}

export type NotificationSchedulerOptions = {
  maxVisible?: number
  successInfoDurationMs?: number
  warningErrorDurationMs?: number
  resumeMinRemainingMs?: number
  dedupeWindowMs?: number
  rateLimitWindowMs?: number
  rateLimitThreshold?: number
}

export type ResolvedToastLifecycle = {
  persistent: boolean
  durationMs: number | null
}
