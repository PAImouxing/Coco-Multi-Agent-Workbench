// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { NotificationCardStack } from '@/components/notifications/NotificationCardStack'
import {
  COCO_TOASTER_RESERVED_HEIGHT_VAR,
  getNotificationCardLayoutVar,
  getNotificationCardStackCount,
  setNotificationCardLayoutVar,
  setNotificationCardStackCount
} from '@/lib/notifications/notification-card-layout-vars'
import { NOTIFICATION_CARD_STACK_HEIGHT_VAR } from '@/lib/notifications/notification-card-stack-height'
import { Toaster } from './sonner'

vi.mock('@/store/index', () => ({
  useAppStore: (selector: (state: { settings: { theme: string } }) => unknown) =>
    selector({ settings: { theme: 'light' } })
}))

vi.mock('@/diagnostics/telemetry/telemetry', () => ({
  track: vi.fn()
}))

describe('Toaster (Coco managed notifications)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    toast.dismiss()
    vi.runAllTimers()
  })

  afterEach(() => {
    toast.dismiss()
    vi.runAllTimers()
    setNotificationCardStackCount(0)
    setNotificationCardLayoutVar(NOTIFICATION_CARD_STACK_HEIGHT_VAR, null)
    setNotificationCardLayoutVar(COCO_TOASTER_RESERVED_HEIGHT_VAR, null)
    cleanup()
    vi.useRealTimers()
  })

  it('omits top-left close button by default and provides fallback semantic dismiss for persistent toasts', () => {
    const onDismiss = vi.fn()
    const { container } = render(<Toaster toastOptions={{ className: 'font-sans text-sm' }} />)

    act(() => {
      toast.warning('Persistent alert without cancel', {
        id: 'persist-no-cancel',
        duration: Number.POSITIVE_INFINITY,
        onDismiss
      })
      vi.advanceTimersByTime(50)
    })

    expect(container.querySelector('[data-close-button]')).toBeNull()
    const fallbackBtn = container.querySelector<HTMLButtonElement>('[data-coco-fallback-dismiss]')
    expect(fallbackBtn).not.toBeNull()
    expect(fallbackBtn?.textContent).toBe('知道了')

    act(() => {
      fireEvent.click(fallbackBtn!)
      vi.advanceTimersByTime(50)
    })
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-sonner-toast]')).toBeNull()
  })

  it('does not render fallback button when explicit cancel is present and auto-dismisses normal info after 3s', () => {
    const onCancel = vi.fn()
    const { container } = render(<Toaster />)

    act(() => {
      toast.warning('Persistent with explicit cancel', {
        id: 'persist-with-cancel',
        duration: Number.POSITIVE_INFINITY,
        cancel: { label: '稍后提醒', onClick: onCancel }
      })
      toast.info('Quick info', { id: 'quick-info' })
      vi.advanceTimersByTime(50)
    })

    expect(container.querySelector('[data-coco-fallback-dismiss]')).toBeNull()
    expect(container.querySelectorAll('[data-sonner-toast]')).toHaveLength(2)

    act(() => {
      vi.advanceTimersByTime(2900)
    })
    expect(container.querySelector('[data-toast-id="quick-info"]')).not.toBeNull()

    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(container.querySelector('[data-toast-id="quick-info"]')).toBeNull()
    expect(container.querySelector('[data-toast-id="persist-with-cancel"]')).not.toBeNull()

    const cancelBtn = container.querySelector<HTMLButtonElement>('[data-cancel]')
    act(() => {
      fireEvent.click(cancelBtn!)
      vi.advanceTimersByTime(50)
    })
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-sonner-toast]')).toBeNull()
  })

  it('pauses countdown on hover and keeps at least 1.5s after mouse leave', () => {
    const { container } = render(<Toaster />)

    act(() => {
      toast.success('Copied', { id: 'hover-toast' })
      vi.advanceTimersByTime(50)
    })
    const list = container.querySelector<HTMLElement>('[data-sonner-toaster]')!

    act(() => {
      vi.advanceTimersByTime(2500)
      fireEvent.mouseEnter(list)
      vi.advanceTimersByTime(10_000)
    })
    expect(container.querySelector('[data-toast-id="hover-toast"]')).not.toBeNull()

    act(() => {
      fireEvent.mouseLeave(list)
      vi.advanceTimersByTime(1400)
    })
    expect(container.querySelector('[data-toast-id="hover-toast"]')).not.toBeNull()

    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(container.querySelector('[data-toast-id="hover-toast"]')).toBeNull()
  })

  it('still supports legacy closeButton prop for existing fixtures when explicitly requested', () => {
    const { container } = render(<Toaster closeButton />)

    act(() => {
      toast.warning('Legacy fixture toast', {
        id: 'legacy-close',
        duration: Number.POSITIVE_INFINITY
      })
      vi.advanceTimersByTime(50)
    })

    expect(container.querySelector('[data-close-button]')).not.toBeNull()
  })

  it('shares the 3-card budget with NotificationCardStack and opens an independent overflow drawer without exceeding the 3-card cap', () => {
    const originalOffsetHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'offsetHeight'
    )
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() {
        return this.hasAttribute('data-mock-card') ? 96 : 0
      }
    })

    try {
      const { container, unmount } = render(
        <>
          <NotificationCardStack>
            <div data-mock-card="1">Update card</div>
            <div data-mock-card="2">Cleanup card</div>
            <div>Hidden placeholder</div>
          </NotificationCardStack>
          <Toaster />
        </>
      )

      expect(getNotificationCardStackCount()).toBe(2)

      act(() => {
        toast.info('Toast 1', { id: 'shared-1' })
        toast.info('Toast 2', { id: 'shared-2' })
        toast.info('Toast 3', { id: 'shared-3' })
        vi.advanceTimersByTime(50)
      })

      // 2 external persistent cards leave 1 visible slot in Toaster; 2 overflow into the pill.
      expect(container.querySelectorAll('[data-sonner-toast]')).toHaveLength(1)
      expect(container.querySelector('[data-coco-toast-overflow-list]')).toBeNull()
      const overflowToggle = container.querySelector<HTMLButtonElement>(
        '[data-coco-toast-overflow-toggle]'
      )
      expect(overflowToggle).not.toBeNull()
      expect(overflowToggle?.textContent).toContain('2')

      // Opening the overflow drawer keeps main stack strictly at 1 toast (2 external + 1 toast = 3)
      // and renders the 2 queued items inside the independent drawer list.
      const list = container.querySelector<HTMLElement>('[data-sonner-toaster]')!
      act(() => {
        fireEvent.mouseEnter(list)
        fireEvent.click(overflowToggle!)
        vi.advanceTimersByTime(50)
      })
      expect(container.querySelectorAll('[data-sonner-toast]')).toHaveLength(1)
      const drawer = container.querySelector('[data-coco-toast-overflow-list="true"]')
      expect(drawer).not.toBeNull()
      expect(drawer?.getAttribute('role')).toBe('region')
      expect(container.querySelectorAll('[data-coco-overflow-item]')).toHaveLength(2)

      // Dismissing both items directly from the overflow drawer auto-collapses the drawer & pill.
      act(() => {
        const firstDismiss = container.querySelector<HTMLButtonElement>(
          '[data-coco-overflow-dismiss]'
        )!
        fireEvent.click(firstDismiss)
        vi.advanceTimersByTime(50)
      })
      expect(container.querySelectorAll('[data-coco-overflow-item]')).toHaveLength(1)
      act(() => {
        const lastDismiss = container.querySelector<HTMLButtonElement>(
          '[data-coco-overflow-dismiss]'
        )!
        fireEvent.click(lastDismiss)
        vi.advanceTimersByTime(50)
      })
      expect(container.querySelector('[data-coco-toast-overflow-list]')).toBeNull()
      expect(container.querySelector('[data-coco-toast-overflow-toggle]')).toBeNull()
      expect(container.querySelectorAll('[data-sonner-toast]')).toHaveLength(1)

      unmount()
      expect(getNotificationCardStackCount()).toBe(0)
    } finally {
      if (originalOffsetHeight) {
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalOffsetHeight)
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight')
      }
    }
  })

  it('reduces visible toasts when external cards arrive during hover and respects loading dismissible in overflow drawer', () => {
    const onAction = vi.fn()
    const { container } = render(<Toaster />)

    act(() => {
      toast.info('Visible 1', { id: 'hov-1' })
      toast.info('Visible 2', { id: 'hov-2' })
      toast.info('Visible 3', { id: 'hov-3' })
      toast.loading('Running task', { id: 'hov-loading' })
      toast.info('Queued actionable', {
        id: 'hov-action',
        action: { label: '查看', onClick: onAction }
      })
      vi.advanceTimersByTime(50)
    })
    expect(container.querySelectorAll('[data-sonner-toast]')).toHaveLength(3)

    const list = container.querySelector<HTMLElement>('[data-sonner-toaster]')!
    act(() => {
      fireEvent.mouseEnter(list)
      setNotificationCardStackCount(2)
      vi.advanceTimersByTime(50)
    })
    // 2 external cards arriving during hover must immediately cap visible toasts to 1.
    expect(container.querySelectorAll('[data-sonner-toast]')).toHaveLength(1)

    const toggle = container.querySelector<HTMLButtonElement>('[data-coco-toast-overflow-toggle]')!
    act(() => {
      fireEvent.click(toggle)
      vi.advanceTimersByTime(50)
    })
    expect(container.querySelectorAll('[data-sonner-toast]')).toHaveLength(1)
    expect(container.querySelector('[data-coco-toast-overflow-list="true"]')).not.toBeNull()

    // Non-dismissible loading item in drawer omits dismiss button; actionable item runs onAction.
    const loadingRow = container.querySelector(
      '[data-coco-overflow-item][data-toast-id="hov-loading"]'
    )
    if (loadingRow) {
      expect(loadingRow.querySelector('[data-coco-overflow-dismiss]')).toBeNull()
    }
    const actionBtn = container.querySelector<HTMLButtonElement>(
      '[data-coco-toast-overflow-list] [data-action]'
    )
    expect(actionBtn).not.toBeNull()
    act(() => {
      fireEvent.click(actionBtn!)
      vi.advanceTimersByTime(50)
    })
    expect(onAction).toHaveBeenCalledTimes(1)
  })

  it('resets hover state when clicking to dismiss the last persistent toast so the next normal toast shows and auto-dismisses', () => {
    const { container } = render(<Toaster />)

    act(() => {
      toast.warning('Persistent alert', {
        id: 'last-persistent',
        duration: Number.POSITIVE_INFINITY
      })
      vi.advanceTimersByTime(50)
    })

    const list = container.querySelector<HTMLElement>('[data-sonner-toaster]')!
    const dismissBtn = container.querySelector<HTMLButtonElement>('[data-coco-fallback-dismiss]')!
    act(() => {
      fireEvent.mouseEnter(list)
      fireEvent.click(dismissBtn)
      vi.advanceTimersByTime(50)
    })
    // List unmounted cleanly after the last card was dismissed.
    expect(container.querySelector('[data-sonner-toaster]')).toBeNull()

    // Trigger a fresh normal success toast — it must NOT be stuck in hover or pushed into overflow.
    act(() => {
      toast.success('Fresh success', { id: 'after-last-dismiss' })
      vi.advanceTimersByTime(50)
    })
    const nextList = container.querySelector<HTMLElement>('[data-sonner-toaster]')
    expect(nextList).not.toBeNull()
    expect(nextList?.getAttribute('data-hovered')).toBe('false')
    expect(container.querySelectorAll('[data-sonner-toast]')).toHaveLength(1)
    expect(container.querySelector('[data-coco-toast-overflow-toggle]')).toBeNull()

    // Normal countdown runs and auto-dismisses after 3s.
    act(() => {
      vi.advanceTimersByTime(3100)
    })
    expect(container.querySelector('[data-sonner-toast]')).toBeNull()
  })

  it('freezes external stack height offset while hovered and reserves non-zero vertical space when toasts are active', () => {
    setNotificationCardLayoutVar(NOTIFICATION_CARD_STACK_HEIGHT_VAR, 'calc(120px + 0.5rem)')
    const { container } = render(<Toaster />)

    act(() => {
      toast.info('Hovered toast', { id: 'freeze-offset' })
      vi.advanceTimersByTime(50)
    })

    expect(getNotificationCardLayoutVar(COCO_TOASTER_RESERVED_HEIGHT_VAR)).not.toBeNull()
    const list = container.querySelector<HTMLElement>('[data-sonner-toaster]')!
    act(() => {
      fireEvent.mouseEnter(list)
    })
    expect(list.style.getPropertyValue(NOTIFICATION_CARD_STACK_HEIGHT_VAR)).toBe(
      'calc(120px + 0.5rem)'
    )

    // External card height grows while hovered -> toaster keeps its frozen offset.
    act(() => {
      setNotificationCardLayoutVar(NOTIFICATION_CARD_STACK_HEIGHT_VAR, 'calc(300px + 0.5rem)')
    })
    expect(list.style.getPropertyValue(NOTIFICATION_CARD_STACK_HEIGHT_VAR)).toBe(
      'calc(120px + 0.5rem)'
    )

    // Leaving hover clears the frozen override so toaster tracks live stack height again.
    act(() => {
      fireEvent.mouseLeave(list)
    })
    expect(list.style.getPropertyValue(NOTIFICATION_CARD_STACK_HEIGHT_VAR)).toBe('')
  })
})
