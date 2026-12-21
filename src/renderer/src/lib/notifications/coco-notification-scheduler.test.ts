import { describe, expect, it } from 'vitest'
import type { ToastT } from 'sonner'
import { CocoNotificationScheduler } from './coco-notification-scheduler'

function makeToast(overrides: Partial<ToastT> & { id: string | number }): ToastT {
  return {
    title: `Notice ${String(overrides.id)}`,
    type: 'info',
    ...overrides
  }
}

describe('CocoNotificationScheduler multi-notification orchestration', () => {
  it('caps visible normal notifications at 3, queues the rest without premature countdown, and expands on demand', () => {
    const scheduler = new CocoNotificationScheduler({ rateLimitThreshold: 50 })
    const t0 = 1000
    const batch = Array.from({ length: 20 }, (_, idx) =>
      makeToast({ id: `n-${idx + 1}`, title: `Task ${idx + 1}`, type: 'info' })
    )
    // Sonner stores newest first.
    const newestFirst = batch.toReversed()
    scheduler.syncToasts(newestFirst, t0)

    const initial = scheduler.getSnapshot(t0)
    expect(initial.visibleItems).toHaveLength(3)
    expect(initial.queuedItems).toHaveLength(17)
    expect(initial.overflowCount).toBe(17)

    // Advance 2000ms: visible items count down to 1000ms, queued items remain untouched at 3000ms.
    const mid = scheduler.getSnapshot(t0 + 2000)
    for (const item of mid.visibleItems) {
      expect(item.remainingMs).toBe(1000)
    }
    for (const item of mid.queuedItems) {
      expect(item.remainingMs).toBe(3000)
    }

    // Opening the independent overflow drawer keeps main stack strictly at 3 and keeps queued items from counting down prematurely.
    scheduler.setExpandedOverflow(true, t0 + 2000)
    const expanded = scheduler.getSnapshot(t0 + 2000)
    expect(expanded.visibleItems).toHaveLength(3)
    expect(expanded.queuedItems).toHaveLength(17)
    expect(expanded.overflowCount).toBe(17)
    expect(expanded.expandedOverflow).toBe(true)

    // After 1000ms, the original 3 expire, promoting the next 3 while remaining queued items keep full 3000ms.
    const expired = scheduler.collectExpired(t0 + 3000)
    expect(expired).toHaveLength(3)
    const afterExpire = scheduler.getSnapshot(t0 + 3000)
    expect(afterExpire.visibleItems).toHaveLength(3)
    expect(afterExpire.queuedItems).toHaveLength(14)
    for (const item of afterExpire.visibleItems) {
      expect(item.remainingMs).toBe(3000)
    }
    for (const item of afterExpire.queuedItems) {
      expect(item.remainingMs).toBe(3000)
    }
  })

  it('updates same-id tasks in place without duplicating cards and promotes loading to 3s success', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 5000

    scheduler.syncToasts(
      [
        makeToast({
          id: 'sync-job',
          type: 'loading',
          title: '同步中 0%',
          duration: Number.POSITIVE_INFINITY
        })
      ],
      t0
    )
    expect(scheduler.getSnapshot(t0).visibleItems).toHaveLength(1)
    expect(scheduler.getSnapshot(t0).visibleItems[0]?.persistent).toBe(true)

    scheduler.syncToasts(
      [
        makeToast({
          id: 'sync-job',
          type: 'loading',
          title: '同步中 60%',
          duration: Number.POSITIVE_INFINITY
        })
      ],
      t0 + 1000
    )
    const progressSnap = scheduler.getSnapshot(t0 + 1000)
    expect(progressSnap.visibleItems).toHaveLength(1)
    expect(progressSnap.visibleItems[0]?.toast.title).toBe('同步中 60%')
    expect(progressSnap.visibleItems[0]?.persistent).toBe(true)

    scheduler.syncToasts(
      [
        makeToast({
          id: 'sync-job',
          type: 'success',
          title: '同步完成',
          duration: Number.POSITIVE_INFINITY
        })
      ],
      t0 + 2000
    )
    const doneSnap = scheduler.getSnapshot(t0 + 2000)
    expect(doneSnap.visibleItems).toHaveLength(1)
    expect(doneSnap.visibleItems[0]?.persistent).toBe(false)
    expect(doneSnap.visibleItems[0]?.remainingMs).toBe(3000)
    expect(scheduler.collectExpired(t0 + 4999)).toEqual([])
    expect(scheduler.collectExpired(t0 + 5000)).toHaveLength(1)
  })

  it('dedupes identical plain normal toasts within 3s window and splits after 3s or with actions', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 10_000
    const active: ToastT[] = []

    for (let i = 1; i <= 4; i += 1) {
      active.unshift(makeToast({ id: `copy-${i}`, type: 'success', title: '复制成功' }))
      scheduler.syncToasts(active, t0 + (i - 1) * 500)
    }

    const deduped = scheduler.getSnapshot(t0 + 1500)
    expect(deduped.visibleItems).toHaveLength(1)
    expect(deduped.visibleItems[0]?.repeatCount).toBe(4)
    expect(deduped.visibleItems[0]?.memberIds).toEqual(['copy-1', 'copy-2', 'copy-3', 'copy-4'])

    // Beyond 3s dedupe window from last update (t0 + 1500 + 3001 = t0 + 4501) starts a fresh card.
    const freshList = [
      makeToast({ id: 'copy-5', type: 'success', title: '复制成功' }),
      makeToast({
        id: 'copy-action',
        type: 'success',
        title: '复制成功',
        action: { label: '查看', onClick: () => {} }
      }),
      ...active
    ]
    scheduler.syncToasts(freshList, t0 + 4501)
    const afterWindow = scheduler.getSnapshot(t0 + 4501)
    // Previous card expired at t0+4500 only when collectExpired runs; here copy-5 and copy-action are distinct entries.
    expect(afterWindow.visibleItems.length).toBeGreaterThanOrEqual(2)
    expect(afterWindow.visibleItems.some((item) => item.primaryId === 'copy-5')).toBe(true)
    expect(afterWindow.visibleItems.some((item) => item.primaryId === 'copy-action')).toBe(true)
  })

  it('collapses >5 normal toasts of same category within 5s into a rate-limit summary and cleans all memberIds', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 20_000
    const active: ToastT[] = []

    for (let i = 1; i <= 8; i += 1) {
      active.unshift(makeToast({ id: `info-${i}`, type: 'info', title: `消息 ${i}` }))
      scheduler.syncToasts(active, t0 + i * 100)
    }

    const snap = scheduler.getSnapshot(t0 + 800)
    const allItems = [...snap.visibleItems, ...snap.queuedItems]
    const summary = allItems.find((item) => item.rateLimitSummary !== null)
    expect(summary).toBeDefined()
    expect(summary?.rateLimitSummary).toEqual({ category: 'info', count: 3 })
    expect(summary?.memberIds).toEqual(['info-6', 'info-7', 'info-8'])

    const dismissedIds = scheduler.dismissKey(summary!.key, t0 + 900)
    expect(dismissedIds).toEqual(['info-6', 'info-7', 'info-8'])
  })

  it('anchors persistent tasks at the bottom (index 0) and never evicts them under a 20-toast burst', () => {
    const scheduler = new CocoNotificationScheduler({ rateLimitThreshold: 50 })
    const t0 = 30_000
    const active: ToastT[] = [
      makeToast({ id: 'normal-early', type: 'info', title: '普通早到' }),
      makeToast({ id: 'task-1', type: 'loading', title: '正在导出' }),
      makeToast({
        id: 'task-2',
        type: 'warning',
        title: '需要确认',
        duration: Number.POSITIVE_INFINITY
      })
    ]
    for (let i = 1; i <= 20; i += 1) {
      active.unshift(makeToast({ id: `burst-${i}`, type: 'info', title: `连发 ${i}` }))
    }
    scheduler.syncToasts(active, t0)

    const snap = scheduler.getSnapshot(t0)
    expect(snap.visibleItems).toHaveLength(3)
    expect(snap.visibleItems[0]?.persistent).toBe(true)
    expect(snap.visibleItems[1]?.persistent).toBe(true)
    expect(snap.visibleItems[2]?.persistent).toBe(false)
    expect(snap.queuedItems.every((item) => !item.persistent)).toBe(true)
  })

  it('shares the 3-card visible budget with external NotificationCardStack cards without dropping persistent toasts', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 40_000
    const active: ToastT[] = [
      makeToast({ id: 'n-3', type: 'info', title: '通知 3' }),
      makeToast({ id: 'n-2', type: 'info', title: '通知 2' }),
      makeToast({ id: 'n-1', type: 'info', title: '通知 1' })
    ]
    scheduler.syncToasts(active, t0)
    expect(scheduler.getSnapshot(t0).visibleItems).toHaveLength(3)

    // 1 external card -> 2 toast slots left.
    scheduler.setExternalPersistentCount(1, t0 + 100)
    expect(scheduler.getSnapshot(t0 + 100).visibleItems).toHaveLength(2)
    expect(scheduler.getSnapshot(t0 + 100).overflowCount).toBe(1)

    // 2 external cards -> 1 toast slot left.
    scheduler.setExternalPersistentCount(2, t0 + 200)
    expect(scheduler.getSnapshot(t0 + 200).visibleItems).toHaveLength(1)
    expect(scheduler.getSnapshot(t0 + 200).overflowCount).toBe(2)

    // Adding a persistent toast while 2 external cards are visible: persistent toast is still shown, normals queue.
    scheduler.syncToasts(
      [makeToast({ id: 'p-1', type: 'loading', title: '持久任务' }), ...active],
      t0 + 300
    )
    const withPersistent = scheduler.getSnapshot(t0 + 300)
    expect(withPersistent.visibleItems.map((item) => item.primaryId)).toEqual(['p-1'])
    expect(withPersistent.overflowCount).toBe(3)

    // Expanding while only persistent toasts remain resets expandedOverflow cleanly once normals disappear.
    scheduler.setExpandedOverflow(true, t0 + 400)
    expect(scheduler.getSnapshot(t0 + 400).expandedOverflow).toBe(true)
    scheduler.syncToasts([makeToast({ id: 'p-1', type: 'loading', title: '持久任务' })], t0 + 500)
    expect(scheduler.getSnapshot(t0 + 500).expandedOverflow).toBe(false)
  })

  it('freezes visual order during hover (including expand/collapse) and resumes with >=1.5s floor', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 50_000

    // Insert normal first, persistent second -> visual order is [persistent, normal].
    scheduler.syncToasts([makeToast({ id: 'n-1', type: 'info', title: '普通 1' })], t0)
    scheduler.syncToasts(
      [
        makeToast({ id: 'p-1', type: 'loading', title: '持久 1' }),
        makeToast({ id: 'n-1', type: 'info', title: '普通 1' })
      ],
      t0 + 200
    )
    const beforeHover = scheduler.getSnapshot(t0 + 200)
    expect(beforeHover.visibleItems.map((item) => item.primaryId)).toEqual(['p-1', 'n-1'])

    // Hover preserves visual order instead of jumping to insertion order.
    scheduler.setHovered(true, t0 + 2500)
    expect(scheduler.getSnapshot(t0 + 2500).visibleItems.map((item) => item.primaryId)).toEqual([
      'p-1',
      'n-1'
    ])

    // Arriving normal toasts during hover stay queued and do not reorder existing cards.
    scheduler.syncToasts(
      [
        makeToast({ id: 'n-3', type: 'info', title: '普通 3' }),
        makeToast({ id: 'n-2', type: 'info', title: '普通 2' }),
        makeToast({ id: 'p-1', type: 'loading', title: '持久 1' }),
        makeToast({ id: 'n-1', type: 'info', title: '普通 1' })
      ],
      t0 + 3000
    )
    const duringHover = scheduler.getSnapshot(t0 + 3000)
    expect(duringHover.visibleItems.map((item) => item.primaryId)).toEqual(['p-1', 'n-1'])
    expect(duringHover.overflowCount).toBe(2)

    // Opening overflow drawer while hovered keeps main stack frozen at 2 and surfaces the other 2 in queuedItems.
    scheduler.setExpandedOverflow(true, t0 + 3100)
    const expandedHovered = scheduler.getSnapshot(t0 + 3100)
    expect(expandedHovered.visibleItems.map((item) => item.primaryId)).toEqual(['p-1', 'n-1'])
    expect(expandedHovered.queuedItems).toHaveLength(2)
    expect(expandedHovered.expandedOverflow).toBe(true)

    // Collapsing while hovered closes drawer without breaking frozen order.
    scheduler.setExpandedOverflow(false, t0 + 3200)
    const collapsedHovered = scheduler.getSnapshot(t0 + 3200)
    expect(collapsedHovered.visibleItems.map((item) => item.primaryId)).toEqual(['p-1', 'n-1'])
    expect(collapsedHovered.expandedOverflow).toBe(false)

    // Leaving hover unfreezes and guarantees at least 1500ms remaining for n-1 (which had 500ms left).
    scheduler.setHovered(false, t0 + 8000)
    const afterLeave = scheduler.getSnapshot(t0 + 8000)
    const n1 = afterLeave.visibleItems.find((item) => item.primaryId === 'n-1')
    const n1Queued = afterLeave.queuedItems.find((item) => item.primaryId === 'n-1')
    expect(n1 ?? n1Queued).toBeDefined()
    if (n1) {
      expect(n1.remainingMs).toBeGreaterThanOrEqual(1500)
    }
  })

  it('strictly enforces the unified 3-card cap across external cards and hovered persistent arrivals without expiring queued persistent tasks', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 60_000

    // Path A: 2 external cards + 2 persistent toasts -> only 1 toast visible (total 3), 2nd persistent stays queued and never expires.
    scheduler.setExternalPersistentCount(2, t0)
    scheduler.syncToasts(
      [
        makeToast({ id: 'p-2', type: 'loading', title: '持久 2' }),
        makeToast({ id: 'p-1', type: 'loading', title: '持久 1' })
      ],
      t0
    )
    const capped = scheduler.getSnapshot(t0)
    expect(capped.visibleItems).toHaveLength(1)
    expect(capped.queuedItems).toHaveLength(1)
    expect(capped.queuedItems[0]?.persistent).toBe(true)
    expect(capped.overflowCount).toBe(1)
    expect(scheduler.collectExpired(t0 + 60_000)).toEqual([])

    // Opening overflow drawer keeps main stack strictly at 1 (total 3 with 2 external cards) while exposing 2nd persistent in queuedItems.
    scheduler.setExpandedOverflow(true, t0 + 60_000)
    const expandedCapped = scheduler.getSnapshot(t0 + 60_000)
    expect(expandedCapped.visibleItems).toHaveLength(1)
    expect(expandedCapped.queuedItems).toHaveLength(1)
    expect(expandedCapped.expandedOverflow).toBe(true)
    scheduler.setExpandedOverflow(false, t0 + 60_100)

    // Path B: hovering 3 normal toasts and receiving a new persistent toast must NOT exceed 3 visible cards,
    // and external card arrivals during hover must strictly reduce visible toast budget.
    scheduler.setExternalPersistentCount(0, t0 + 61_000)
    scheduler.syncToasts(
      [
        makeToast({ id: 'n-3', type: 'info', title: '普通 3' }),
        makeToast({ id: 'n-2', type: 'info', title: '普通 2' }),
        makeToast({ id: 'n-1', type: 'info', title: '普通 1' })
      ],
      t0 + 61_000
    )
    scheduler.setHovered(true, t0 + 61_100)
    scheduler.syncToasts(
      [
        makeToast({ id: 'p-arrive', type: 'loading', title: '新持久任务' }),
        makeToast({ id: 'n-3', type: 'info', title: '普通 3' }),
        makeToast({ id: 'n-2', type: 'info', title: '普通 2' }),
        makeToast({ id: 'n-1', type: 'info', title: '普通 1' })
      ],
      t0 + 61_200
    )
    const hoveredSnap = scheduler.getSnapshot(t0 + 61_200)
    expect(hoveredSnap.visibleItems).toHaveLength(3)
    expect(hoveredSnap.queuedItems.some((item) => item.primaryId === 'p-arrive')).toBe(true)
    expect(hoveredSnap.overflowCount).toBe(1)

    // External card appears while hovered -> visible toasts immediately drop to 2 (total 3).
    scheduler.setExternalPersistentCount(1, t0 + 61_500)
    const hoveredWithExternal = scheduler.getSnapshot(t0 + 61_500)
    expect(hoveredWithExternal.visibleItems).toHaveLength(2)
    expect(hoveredWithExternal.overflowCount).toBe(2)

    // Leaving hover after external clears promotes the persistent task into visible slots while preserving the 3-card cap.
    scheduler.setExternalPersistentCount(0, t0 + 61_900)
    scheduler.setHovered(false, t0 + 62_000)
    const unhoveredSnap = scheduler.getSnapshot(t0 + 62_000)
    expect(unhoveredSnap.visibleItems).toHaveLength(3)
    expect(unhoveredSnap.visibleItems[0]?.primaryId).toBe('p-arrive')
  })

  it('resets hover, focus, frozen keys, and overflow state when the last notification is dismissed', () => {
    const scheduler = new CocoNotificationScheduler()
    const t0 = 70_000
    scheduler.syncToasts(
      [makeToast({ id: 'last-p', type: 'warning', duration: Number.POSITIVE_INFINITY })],
      t0
    )
    scheduler.setHovered(true, t0 + 100)
    scheduler.setFocusWithin(true, t0 + 100)
    const snapBefore = scheduler.getSnapshot(t0 + 100)
    expect(snapBefore.hovered).toBe(true)
    expect(snapBefore.paused).toBe(true)

    scheduler.dismissKey(snapBefore.visibleItems[0]!.key, t0 + 200)
    const emptySnap = scheduler.getSnapshot(t0 + 200)
    expect(emptySnap.hovered).toBe(false)
    expect(emptySnap.paused).toBe(false)

    // Next normal toast appears immediately and expires after 3s.
    scheduler.syncToasts(
      [makeToast({ id: 'next-normal', type: 'success', title: '已保存' })],
      t0 + 300
    )
    const nextSnap = scheduler.getSnapshot(t0 + 300)
    expect(nextSnap.visibleItems).toHaveLength(1)
    expect(nextSnap.overflowCount).toBe(0)
    expect(nextSnap.hovered).toBe(false)
    expect(scheduler.collectExpired(t0 + 3300)).toHaveLength(1)
  })
})
