import { isValidElement, type ReactNode } from 'react'
import type { Action, ToastT, ToasterProps } from 'sonner'
import { translate } from '@/i18n/i18n'
import { formatRateLimitSummaryTitle } from '@/lib/notifications/coco-notification-lifecycle'
import type { ScheduledToastItem } from '@/lib/notifications/coco-notification-scheduler-types'

function isActionObject(value: ToastT['action']): value is Action {
  return typeof value === 'object' && value !== null && !isValidElement(value) && 'label' in value
}

function resolveRenderNode(node: ToastT['title']): ReactNode {
  return typeof node === 'function' ? node() : node
}

function renderOverflowIcon(toast: ToastT, icons: ToasterProps['icons']): ReactNode {
  if (toast.icon === null) {
    return null
  }
  if (toast.icon !== undefined) {
    return toast.icon
  }
  switch (toast.type) {
    case 'success':
      return icons?.success ?? null
    case 'info':
      return icons?.info ?? null
    case 'warning':
      return icons?.warning ?? null
    case 'error':
      return icons?.error ?? null
    case 'loading':
      return icons?.loading ?? null
    case 'action':
    case 'default':
    case 'normal':
    case undefined:
      return null
  }
}

export function CocoToastOverflowDrawer({
  items,
  icons,
  onDismiss
}: {
  items: readonly ScheduledToastItem[]
  icons?: ToasterProps['icons']
  onDismiss: (item: ScheduledToastItem, triggerOnDismiss: boolean) => void
}): React.JSX.Element | null {
  if (items.length === 0) {
    return null
  }

  return (
    <li className="coco-toast-overflow-drawer-row">
      <div
        role="region"
        aria-label={translate('notifications.overflow.drawerLabel', '收纳通知列表')}
        data-coco-toast-overflow-list="true"
        className="coco-toast-overflow-drawer"
      >
        <ul className="coco-toast-overflow-list">
          {items.map((item) => {
            const { toast, repeatCount, rateLimitSummary } = item
            const canDismiss =
              toast.type === 'loading' ? toast.dismissible === true : toast.dismissible !== false
            const iconNode = toast.jsx ? null : renderOverflowIcon(toast, icons)
            const rawTitle = rateLimitSummary
              ? formatRateLimitSummaryTitle(rateLimitSummary)
              : resolveRenderNode(toast.title)
            const titleNode =
              !rateLimitSummary && repeatCount > 1 && typeof rawTitle === 'string'
                ? `${rawTitle} ×${repeatCount}`
                : rawTitle
            const descriptionNode = rateLimitSummary ? null : resolveRenderNode(toast.description)
            const hasExplicitCancel = Boolean(toast.cancel)

            return (
              <li
                key={item.key}
                data-coco-overflow-item=""
                data-toast-id={String(toast.id)}
                data-coco-toast-key={item.key}
                data-type={toast.type ?? 'default'}
                className="coco-toast-overflow-item"
              >
                {iconNode ? <div className="coco-toast-overflow-icon">{iconNode}</div> : null}
                <div className="coco-toast-overflow-body">
                  {toast.jsx ? (
                    toast.jsx
                  ) : (
                    <>
                      <div className="coco-toast-overflow-title">{titleNode}</div>
                      {descriptionNode ? (
                        <div className="coco-toast-overflow-desc">{descriptionNode}</div>
                      ) : null}
                    </>
                  )}
                </div>
                <div className="coco-toast-overflow-actions">
                  {isValidElement(toast.cancel) ? (
                    toast.cancel
                  ) : isActionObject(toast.cancel) ? (
                    <button
                      type="button"
                      data-button=""
                      data-cancel=""
                      className="coco-toast-overflow-btn"
                      onClick={(event) => {
                        if (!canDismiss) {
                          return
                        }
                        if (isActionObject(toast.cancel)) {
                          toast.cancel.onClick(event)
                        }
                        if (!event.defaultPrevented) {
                          onDismiss(item, false)
                        }
                      }}
                    >
                      {toast.cancel.label}
                    </button>
                  ) : null}
                  {isValidElement(toast.action) ? (
                    toast.action
                  ) : isActionObject(toast.action) ? (
                    <button
                      type="button"
                      data-button=""
                      data-action=""
                      className="coco-toast-overflow-btn coco-toast-overflow-btn-primary"
                      onClick={(event) => {
                        if (isActionObject(toast.action)) {
                          toast.action.onClick(event)
                        }
                        if (!event.defaultPrevented) {
                          onDismiss(item, false)
                        }
                      }}
                    >
                      {toast.action.label}
                    </button>
                  ) : null}
                  {!hasExplicitCancel && canDismiss ? (
                    <button
                      type="button"
                      data-close-button=""
                      data-coco-overflow-dismiss="true"
                      aria-label={translate('notifications.overflow.dismissAria', '关闭通知')}
                      className="coco-toast-overflow-btn"
                      onClick={() => onDismiss(item, true)}
                    >
                      {translate('notifications.common.close', '关闭')}
                    </button>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </li>
  )
}
