import type { ToastT } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { SchedulerInternalEntry } from './coco-notification-scheduler-layout'
import {
  DEFAULT_SUCCESS_INFO_DURATION_MS,
  DEFAULT_WARNING_ERROR_DURATION_MS,
  type NotificationCategory,
  type NotificationSchedulerOptions,
  type RateLimitSummary,
  type ResolvedToastLifecycle
} from './coco-notification-scheduler-types'

export function normalizeCategory(type: ToastT['type']): NotificationCategory {
  if (type === 'success' || type === 'info' || type === 'warning' || type === 'error') {
    return type
  }
  return 'default'
}

export function extractPlainText(node: ToastT['title']): string | null {
  if (node === undefined || node === null) {
    return ''
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  return null
}

export function buildDedupeSignature(toast: ToastT, persistent: boolean): string | null {
  if (persistent || toast.jsx || toast.action || toast.cancel) {
    return null
  }
  const titleText = extractPlainText(toast.title)
  const descText = extractPlainText(toast.description)
  if (titleText === null || descText === null) {
    return null
  }
  const trimmedTitle = titleText.trim()
  if (!trimmedTitle) {
    return null
  }
  return `${normalizeCategory(toast.type)}|${trimmedTitle}|${descText.trim()}`
}

export function isRateLimitEligible(toast: ToastT, persistent: boolean): boolean {
  return !persistent && !toast.jsx && !toast.action && !toast.cancel
}

export function resolveToastLifecycle(
  toast: ToastT,
  previous?: { type?: ToastT['type']; persistent: boolean; duration?: number },
  options?: Pick<NotificationSchedulerOptions, 'successInfoDurationMs' | 'warningErrorDurationMs'>
): ResolvedToastLifecycle {
  const successInfoMs = options?.successInfoDurationMs ?? DEFAULT_SUCCESS_INFO_DURATION_MS
  const warningErrorMs = options?.warningErrorDurationMs ?? DEFAULT_WARNING_ERROR_DURATION_MS

  if (toast.type === 'loading') {
    return { persistent: true, durationMs: null }
  }

  // Why: Sonner merges existing toast properties on same-id updates; a loading/persistent task
  // turning into a completion success without an explicit action should become a 3s auto-dismiss toast.
  const promotedToSuccess =
    previous !== undefined &&
    toast.type === 'success' &&
    (previous.type === 'loading' || (previous.persistent && !toast.action)) &&
    (toast.duration === undefined ||
      (toast.duration === Number.POSITIVE_INFINITY &&
        previous.duration === Number.POSITIVE_INFINITY))

  if (promotedToSuccess) {
    return { persistent: false, durationMs: successInfoMs }
  }

  if (toast.duration === Number.POSITIVE_INFINITY) {
    return { persistent: true, durationMs: null }
  }

  if (typeof toast.duration === 'number' && Number.isFinite(toast.duration) && toast.duration > 0) {
    return { persistent: false, durationMs: toast.duration }
  }

  if (toast.type === 'warning' || toast.type === 'error') {
    return { persistent: false, durationMs: warningErrorMs }
  }
  return { persistent: false, durationMs: successInfoMs }
}

export function formatRateLimitSummaryTitle(summary: RateLimitSummary): string {
  switch (summary.category) {
    case 'error':
      return translate('notifications.rateLimit.errorSummary', '已折叠 {{count}} 条错误通知', {
        count: summary.count
      })
    case 'warning':
      return translate('notifications.rateLimit.warningSummary', '已折叠 {{count}} 条警告通知', {
        count: summary.count
      })
    case 'success':
      return translate('notifications.rateLimit.successSummary', '已折叠 {{count}} 条完成提示', {
        count: summary.count
      })
    case 'info':
    case 'default':
      return translate('notifications.rateLimit.infoSummary', '已折叠 {{count}} 条通知', {
        count: summary.count
      })
  }
}

export type UpsertContext = {
  entries: SchedulerInternalEntry[]
  idToKey: Map<string | number, string>
  toastRefById: Map<string | number, ToastT>
  allocateSeq: () => number
  recordCategoryArrival: (category: NotificationCategory, now: number) => number
  isPaused: () => boolean
  successInfoDurationMs: number
  warningErrorDurationMs: number
  dedupeWindowMs: number
  rateLimitThreshold: number
}

function updateExistingEntry(
  ctx: UpsertContext,
  entry: SchedulerInternalEntry,
  toast: ToastT,
  now: number
): void {
  if (ctx.toastRefById.get(toast.id) === toast) {
    return
  }
  ctx.toastRefById.set(toast.id, toast)
  if (entry.rateLimitSummary) {
    entry.toast = toast
    entry.updatedAt = now
    return
  }
  const lifecycle = resolveToastLifecycle(
    toast,
    { type: entry.toast.type, persistent: entry.persistent, duration: entry.toast.duration },
    {
      successInfoDurationMs: ctx.successInfoDurationMs,
      warningErrorDurationMs: ctx.warningErrorDurationMs
    }
  )
  entry.toast = toast
  entry.persistent = lifecycle.persistent
  entry.category = normalizeCategory(toast.type)
  entry.dedupeSignature = buildDedupeSignature(toast, lifecycle.persistent)
  entry.updatedAt = now
  entry.remainingMs = lifecycle.durationMs
  entry.lastTickAt = entry.visible && !ctx.isPaused() ? now : null
}

export function upsertScheduledToast(ctx: UpsertContext, toast: ToastT, now: number): void {
  const existingKey = ctx.idToKey.get(toast.id)
  if (existingKey) {
    const existing = ctx.entries.find((item) => item.key === existingKey)
    if (existing) {
      updateExistingEntry(ctx, existing, toast, now)
      return
    }
    ctx.idToKey.delete(toast.id)
  }

  ctx.toastRefById.set(toast.id, toast)
  const lifecycle = resolveToastLifecycle(toast, undefined, {
    successInfoDurationMs: ctx.successInfoDurationMs,
    warningErrorDurationMs: ctx.warningErrorDurationMs
  })
  const category = normalizeCategory(toast.type)
  const signature = buildDedupeSignature(toast, lifecycle.persistent)

  if (signature) {
    const duplicate = ctx.entries.find(
      (item) =>
        !item.persistent &&
        item.rateLimitSummary === null &&
        item.dedupeSignature === signature &&
        now - item.updatedAt <= ctx.dedupeWindowMs
    )
    if (duplicate) {
      duplicate.repeatCount += 1
      duplicate.memberIds.push(toast.id)
      duplicate.toast = toast
      duplicate.updatedAt = now
      duplicate.remainingMs = lifecycle.durationMs
      duplicate.lastTickAt = duplicate.visible && !ctx.isPaused() ? now : null
      ctx.idToKey.set(toast.id, duplicate.key)
      return
    }
  }

  if (
    isRateLimitEligible(toast, lifecycle.persistent) &&
    ctx.recordCategoryArrival(category, now) > ctx.rateLimitThreshold
  ) {
    const summary = ctx.entries.find((item) => item.rateLimitSummary?.category === category)
    if (summary?.rateLimitSummary) {
      summary.rateLimitSummary.count += 1
      summary.memberIds.push(toast.id)
      summary.toast = toast
      summary.updatedAt = now
      summary.remainingMs = lifecycle.durationMs
      summary.lastTickAt = summary.visible && !ctx.isPaused() ? now : null
      ctx.idToKey.set(toast.id, summary.key)
      return
    }
    const seq = ctx.allocateSeq()
    const summaryKey = `rate-limit:${category}:${seq}`
    ctx.entries.push({
      key: summaryKey,
      seq,
      primaryId: toast.id,
      memberIds: [toast.id],
      toast,
      persistent: false,
      repeatCount: 1,
      rateLimitSummary: { category, count: 1 },
      dedupeSignature: null,
      category,
      updatedAt: now,
      remainingMs: lifecycle.durationMs,
      lastTickAt: null,
      visible: false
    })
    ctx.idToKey.set(toast.id, summaryKey)
    return
  }

  const key = `toast:${String(toast.id)}`
  ctx.entries.push({
    key,
    seq: ctx.allocateSeq(),
    primaryId: toast.id,
    memberIds: [toast.id],
    toast,
    persistent: lifecycle.persistent,
    repeatCount: 1,
    rateLimitSummary: null,
    dedupeSignature: signature,
    category,
    updatedAt: now,
    remainingMs: lifecycle.durationMs,
    lastTickAt: null,
    visible: false
  })
  ctx.idToKey.set(toast.id, key)
}
