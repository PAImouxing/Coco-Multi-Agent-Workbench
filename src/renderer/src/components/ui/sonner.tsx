import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type SyntheticEvent
} from 'react'
import { toast as sonnerToast, useSonner, type ToasterProps } from 'sonner'
import { useAppStore } from '@/store/index'
import { translate } from '@/i18n/i18n'
import { MODAL_OVERLAY_CHILD_SELECTOR } from '@/lib/overlay-interaction/body-overlay-attributes'
import { CocoNotificationScheduler } from '@/lib/notifications/coco-notification-scheduler'
import type {
  NotificationSchedulerSnapshot,
  ScheduledToastItem
} from '@/lib/notifications/coco-notification-scheduler-types'
import {
  NOTIFICATION_CARD_STACK_BOTTOM,
  NOTIFICATION_CARD_STACK_HEIGHT_VAR
} from '@/lib/notifications/notification-card-stack-height'
import {
  COCO_TOASTER_RESERVED_HEIGHT_VAR,
  getNotificationCardLayoutVar,
  setNotificationCardLayoutVar,
  useNotificationCardLayoutVarReader,
  useNotificationCardStackCount
} from '@/lib/notifications/notification-card-layout-vars'
import { CocoToastItem } from './CocoToastItem'
import { CocoToastOverflowDrawer } from './CocoToastOverflowDrawer'
import { useToasterModalLayer } from './toaster-modal-layer'

// Why: a short outcome reads best with its action beside it; the toaster's default wraps actions below.
export const INLINE_ACTION_CLASS_NAMES = {
  content: '!basis-0',
  actionButton: '!m-0 !self-center'
}

// Why: a two-way choice ends at the right edge, the way the Windows terminal weight notice keeps Okay
// at the end; the global footer rule otherwise starts actions under the copy.
export const TRAILING_ACTIONS_CLASS_NAMES = {
  cancelButton: '!ml-auto'
}

// Why: scope to real modals; Radix menus/selects also set body pointer-events:none.
function isModalOverlayOpen(element: Element): boolean {
  return element.ownerDocument.body.querySelector(MODAL_OVERLAY_CHILD_SELECTOR) !== null
}

function blockModalToastInteraction(event: SyntheticEvent): void {
  const target = event.target
  if (
    target instanceof Element &&
    (target.closest('[data-sonner-toast]') !== null ||
      target.closest('[data-coco-toast-overflow-list]') !== null) &&
    target.closest('[data-close-button]') === null &&
    isModalOverlayOpen(target)
  ) {
    event.preventDefault()
    event.stopPropagation()
  }
}

const TOASTER_BOTTOM = `calc(${NOTIFICATION_CARD_STACK_BOTTOM} + env(safe-area-inset-bottom, 0px) + var(${NOTIFICATION_CARD_STACK_HEIGHT_VAR}, 0px))`
// Why 1rem: the cards' right edge, so a toast above them lines up instead of jutting left.
const TOASTER_RIGHT = '1rem'

const TOASTER_STYLE: CSSProperties & Record<`--${string}`, string> = {
  '--normal-bg': 'var(--notice-surface)',
  '--normal-text': 'var(--popover-foreground)',
  '--normal-border': 'var(--notice-border)',
  '--border-radius': 'var(--radius)',
  '--width': 'min(26rem, calc(100vw - 2rem))',
  '--offset-bottom': TOASTER_BOTTOM,
  '--offset-right': TOASTER_RIGHT,
  '--mobile-offset-bottom': TOASTER_BOTTOM,
  '--mobile-offset-right': TOASTER_RIGHT,
  bottom: TOASTER_BOTTOM,
  right: TOASTER_RIGHT
}

const DEFAULT_ICONS: NonNullable<ToasterProps['icons']> = {
  success: <CircleCheckIcon className="size-4" />,
  info: <InfoIcon className="size-4" />,
  warning: <TriangleAlertIcon className="size-4" />,
  error: <OctagonXIcon className="size-4" />,
  loading: <Loader2Icon className="size-4 animate-spin" />
}

function useResolvedToasterTheme(theme: string | undefined): 'light' | 'dark' {
  const resolve = useCallback((): 'light' | 'dark' => {
    if (theme === 'light' || theme === 'dark') {
      return theme
    }
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
    return 'light'
  }, [theme])
  const [resolved, setResolved] = useState<'light' | 'dark'>(resolve)
  useEffect(() => {
    setResolved(resolve())
    if (theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent): void => {
      setResolved(event.matches ? 'dark' : 'light')
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [resolve, theme])
  return resolved
}

const Toaster = ({
  id,
  closeButton = false,
  toastOptions,
  icons,
  style,
  className,
  visibleToasts,
  containerAriaLabel = 'Notifications'
}: ToasterProps) => {
  const storeTheme = useAppStore((s) => s.settings?.theme) || 'system'
  const resolvedTheme = useResolvedToasterTheme(storeTheme)
  const wrapperRef = useRef<HTMLDivElement>(null)
  useNotificationCardLayoutVarReader(wrapperRef)
  const externalCardCount = useNotificationCardStackCount()
  const { raised, trackActionOverModal } = useToasterModalLayer(wrapperRef)

  const { toasts } = useSonner()
  const filteredToasts = useMemo(
    () =>
      id
        ? toasts.filter((item) => item.toasterId === id)
        : toasts.filter((item) => !item.toasterId),
    [id, toasts]
  )

  const schedulerRef = useRef<CocoNotificationScheduler | null>(null)
  if (schedulerRef.current === null) {
    schedulerRef.current = new CocoNotificationScheduler(
      visibleToasts !== undefined ? { maxVisible: visibleToasts } : undefined
    )
  }
  const [snapshot, setSnapshot] = useState<NotificationSchedulerSnapshot>(() =>
    schedulerRef.current!.getSnapshot(Date.now())
  )
  const [frozenStackHeight, setFrozenStackHeight] = useState<string | null>(null)

  useLayoutEffect(() => {
    const scheduler = schedulerRef.current
    if (!scheduler) {
      return
    }
    const now = Date.now()
    scheduler.setExternalPersistentCount(externalCardCount, now)
    scheduler.syncToasts(filteredToasts, now)
    const nextSnapshot = scheduler.getSnapshot(now)
    if (!nextSnapshot.hovered) {
      setFrozenStackHeight(null)
    }
    setSnapshot(nextSnapshot)
  }, [externalCardCount, filteredToasts])

  const hasAny = snapshot.visibleItems.length > 0 || snapshot.overflowCount > 0

  // Why: reserve a guaranteed minimum vertical slice for toasts/overflow pill within the shared 45vh budget,
  // and reset hover/focus state whenever the list unmounts so the next toast never starts stuck in hover.
  useLayoutEffect(() => {
    if (!hasAny) {
      setNotificationCardLayoutVar(COCO_TOASTER_RESERVED_HEIGHT_VAR, null)
      setFrozenStackHeight(null)
      const scheduler = schedulerRef.current
      if (scheduler) {
        const now = Date.now()
        scheduler.resetInteractionState(now)
        setSnapshot(scheduler.getSnapshot(now))
      }
      return
    }
    const reserved = snapshot.expandedOverflow
      ? 'min(18rem, 30vh)'
      : snapshot.visibleItems.length > 0
        ? 'min(10.5rem, 18vh)'
        : '3.25rem'
    setNotificationCardLayoutVar(COCO_TOASTER_RESERVED_HEIGHT_VAR, reserved)
  }, [hasAny, snapshot.expandedOverflow, snapshot.visibleItems.length])

  useEffect(() => {
    return () => {
      setNotificationCardLayoutVar(COCO_TOASTER_RESERVED_HEIGHT_VAR, null)
      schedulerRef.current?.resetInteractionState(Date.now())
    }
  }, [])

  useEffect(() => {
    const scheduler = schedulerRef.current
    if (!scheduler || typeof document === 'undefined') {
      return
    }
    const syncVisibility = (): void => {
      const now = Date.now()
      scheduler.setDocumentHidden(document.hidden, now)
      setSnapshot(scheduler.getSnapshot(now))
    }
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    return () => document.removeEventListener('visibilitychange', syncVisibility)
  }, [])

  useEffect(() => {
    const scheduler = schedulerRef.current
    if (!scheduler || snapshot.nextDeadlineAt === null) {
      return
    }
    const delay = Math.max(0, snapshot.nextDeadlineAt - Date.now())
    const timer = window.setTimeout(() => {
      const now = Date.now()
      const expired = scheduler.collectExpired(now)
      if (expired.length > 0) {
        for (const item of expired) {
          item.toast.onAutoClose?.(item.toast)
          for (const memberId of item.memberIds) {
            sonnerToast.dismiss(memberId)
          }
        }
      }
      setSnapshot(scheduler.getSnapshot(now))
    }, delay)
    return () => window.clearTimeout(timer)
  }, [snapshot.nextDeadlineAt])

  const handleDismissItem = useCallback(
    (item: ScheduledToastItem, triggerOnDismiss: boolean): void => {
      const scheduler = schedulerRef.current
      if (!scheduler) {
        return
      }
      const now = Date.now()
      const memberIds = scheduler.dismissKey(item.key, now)
      setSnapshot(scheduler.getSnapshot(now))
      if (triggerOnDismiss) {
        item.toast.onDismiss?.(item.toast)
      }
      for (const memberId of memberIds.length > 0 ? memberIds : item.memberIds) {
        sonnerToast.dismiss(memberId)
      }
    },
    []
  )

  const handleToggleOverflow = useCallback((): void => {
    const scheduler = schedulerRef.current
    if (!scheduler) {
      return
    }
    const now = Date.now()
    scheduler.setExpandedOverflow(!snapshot.expandedOverflow, now)
    setSnapshot(scheduler.getSnapshot(now))
  }, [snapshot.expandedOverflow])

  // Lowered behind a modal, toasts keep #32065's close-only gate; raised, their actions run.
  const gateModalToastInteraction = (event: SyntheticEvent): void => {
    if (raised) {
      trackActionOverModal(event)
    } else {
      blockModalToastInteraction(event)
    }
  }

  const mergedIcons = useMemo(() => ({ ...DEFAULT_ICONS, ...icons }), [icons])
  const frozenLayoutStyle: (CSSProperties & Record<`--${string}`, string>) | undefined =
    snapshot.hovered && frozenStackHeight !== null
      ? { [NOTIFICATION_CARD_STACK_HEIGHT_VAR]: frozenStackHeight }
      : undefined

  return (
    <div
      ref={wrapperRef}
      data-toasts-raised={raised ? '' : undefined}
      onPointerDownCapture={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('[data-close-button]') &&
          isModalOverlayOpen(event.target)
        ) {
          // Toast interactions must not reach the backdrop or move modal focus.
          event.preventDefault()
          event.stopPropagation()
        } else {
          blockModalToastInteraction(event)
        }
      }}
      onClickCapture={gateModalToastInteraction}
      onAuxClickCapture={raised ? undefined : blockModalToastInteraction}
      onContextMenuCapture={raised ? undefined : blockModalToastInteraction}
    >
      <section aria-label={containerAriaLabel} tabIndex={-1} aria-live="polite" aria-atomic="false">
        {hasAny ? (
          <ol
            dir="ltr"
            tabIndex={-1}
            data-sonner-toaster=""
            data-coco-toaster="true"
            data-sonner-theme={resolvedTheme}
            data-y-position="bottom"
            data-x-position="right"
            data-hovered={snapshot.hovered ? 'true' : 'false'}
            className={['toaster group', className].filter(Boolean).join(' ')}
            style={{ ...TOASTER_STYLE, ...frozenLayoutStyle, ...style }}
            onMouseEnter={() => {
              const scheduler = schedulerRef.current
              if (!scheduler) {
                return
              }
              setFrozenStackHeight(
                getNotificationCardLayoutVar(NOTIFICATION_CARD_STACK_HEIGHT_VAR) ?? '0px'
              )
              const now = Date.now()
              scheduler.setHovered(true, now)
              setSnapshot(scheduler.getSnapshot(now))
            }}
            onMouseLeave={() => {
              const scheduler = schedulerRef.current
              if (!scheduler) {
                return
              }
              setFrozenStackHeight(null)
              const now = Date.now()
              scheduler.setHovered(false, now)
              setSnapshot(scheduler.getSnapshot(now))
            }}
            onFocus={() => {
              const scheduler = schedulerRef.current
              if (!scheduler) {
                return
              }
              const now = Date.now()
              scheduler.setFocusWithin(true, now)
              setSnapshot(scheduler.getSnapshot(now))
            }}
            onBlur={(event) => {
              if (event.currentTarget.contains(event.relatedTarget)) {
                return
              }
              const scheduler = schedulerRef.current
              if (!scheduler) {
                return
              }
              const now = Date.now()
              scheduler.setFocusWithin(false, now)
              setSnapshot(scheduler.getSnapshot(now))
            }}
          >
            {snapshot.visibleItems.map((item, index) => (
              <CocoToastItem
                key={item.key}
                item={item}
                index={index}
                toastOptions={toastOptions}
                icons={mergedIcons}
                allowLegacyCloseButton={Boolean(closeButton)}
                onDismiss={handleDismissItem}
              />
            ))}
            {snapshot.overflowCount > 0 || snapshot.expandedOverflow ? (
              <li className="coco-toast-overflow-row">
                <button
                  type="button"
                  data-coco-toast-overflow-toggle=""
                  aria-expanded={snapshot.expandedOverflow}
                  onClick={handleToggleOverflow}
                  className="coco-toast-overflow-pill"
                >
                  {snapshot.expandedOverflow
                    ? translate('notifications.overflow.collapse', '收起多余通知')
                    : translate('notifications.overflow.more', '另有 {{count}} 条通知', {
                        count: snapshot.overflowCount
                      })}
                </button>
              </li>
            ) : null}
            {snapshot.expandedOverflow ? (
              <CocoToastOverflowDrawer
                items={snapshot.queuedItems}
                icons={mergedIcons}
                onDismiss={handleDismissItem}
              />
            ) : null}
          </ol>
        ) : null}
      </section>
    </div>
  )
}

export { Toaster }
