import { describe, expect, it } from 'vitest'
import type { ToastT } from 'sonner'
import { resolveToastLifecycle } from './coco-notification-lifecycle'
import { CocoNotificationScheduler } from './coco-notification-scheduler'

function makeToast(overrides: Partial<ToastT> & { id: string | number }): ToastT {
  return {
    title: 'Notice',
    type: 'info',
    ...overrides
  }
}

describe('resolveToastLifecycle', () => {
  it('assigns 3s to success/info/default and 6s to warning/error', () => {
    expect(resolveToastLifecycle(makeToast({ id: '1', type: 'success' }))).toEqual({
      persistent: false,
      durationMs: 3000
    })
    expect(resolveToastLifecycle(makeToast({ id: '2', type: 'info' }))).toEqual({
      persistent: false,
      durationMs: 3000
    })
    expect(resolveToastLifecycle(makeToast({ id: '3', type: 'default' }))).toEqual({
      persistent: false,
      durationMs: 3000
    })
    expect(resolveToastLifecycle(makeToast({ id: '4', type: 'warning' }))).toEqual({
      persistent: false,
      durationMs: 6000
    })
    expect(resolveToastLifecycle(makeToast({ id: '5', type: 'error' }))).toEqual({
      persistent: false,
      durationMs: 6000
    })
  })

  it('treats loading and Infinity duration as persistent and promotes completed task to 3s success', () => {
    const loading = resolveToastLifecycle(makeToast({ id: 'job', type: 'loading' }))
    expect(loading).toEqual({ persistent: true, durationMs: null })

    const sticky = resolveToastLifecycle(
      makeToast({ id: 'sticky', type: 'warning', duration: Number.POSITIVE_INFINITY })
    )
    expect(sticky).toEqual({ persistent: true, durationMs: null })

    // Simulates Sonner retaining Infinity from the prior loading toast on same-id update.
    const completed = resolveToastLifecycle(
      makeToast({ id: 'job', type: 'success', duration: Number.POSITIVE_INFINITY }),
      { type: 'loading', persistent: true, duration: Number.POSITIVE_INFINITY }
    )
    expect(completed).toEqual({ persistent: false, durationMs: 3000 })
  })
})

describe('CocoNotificationScheduler lifecycle pause & resume floor', () => {
  it('pauses on hover, focusin, and documentHidden and restores at least 1.5s on resume', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 10_000
    scheduler.syncToasts([makeToast({ id: 'a', type: 'info', title: 'Saved' })], t0)

    // Advance 2500ms -> 500ms remaining.
    expect(scheduler.collectExpired(t0 + 2500)).toEqual([])
    expect(scheduler.getSnapshot(t0 + 2500).visibleItems[0]?.remainingMs).toBe(500)

    // Hover freezes timer for 10 seconds.
    scheduler.setHovered(true, t0 + 2500)
    expect(scheduler.collectExpired(t0 + 12_500)).toEqual([])
    expect(scheduler.getSnapshot(t0 + 12_500).visibleItems[0]?.remainingMs).toBe(500)

    // Leaving hover floors remaining time to 1500ms.
    scheduler.setHovered(false, t0 + 12_500)
    expect(scheduler.getSnapshot(t0 + 12_500).visibleItems[0]?.remainingMs).toBe(1500)
    expect(scheduler.collectExpired(t0 + 13_900)).toEqual([])
    expect(scheduler.collectExpired(t0 + 14_000)).toHaveLength(1)
  })

  it('keeps timer paused while either focusWithin or documentHidden is active', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 20_000
    scheduler.syncToasts([makeToast({ id: 'b', type: 'warning', title: 'Check config' })], t0)

    scheduler.setFocusWithin(true, t0 + 5000)
    scheduler.setDocumentHidden(true, t0 + 6000)
    scheduler.setFocusWithin(false, t0 + 7000)
    // Still hidden -> still paused, remaining stays 1000ms.
    expect(scheduler.getSnapshot(t0 + 9000).visibleItems[0]?.remainingMs).toBe(1000)

    scheduler.setDocumentHidden(false, t0 + 9000)
    // Now fully resumed -> floored to 1500ms.
    expect(scheduler.getSnapshot(t0 + 9000).visibleItems[0]?.remainingMs).toBe(1500)
  })
})
