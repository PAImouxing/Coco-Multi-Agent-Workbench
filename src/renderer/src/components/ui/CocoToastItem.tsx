import { isValidElement, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Action, ToastClassnames, ToastT, ToasterProps } from 'sonner'
import { translate } from '@/i18n/i18n'
import { formatRateLimitSummaryTitle } from '@/lib/notifications/coco-notification-lifecycle'
import type { ScheduledToastItem } from '@/lib/notifications/coco-notification-scheduler-types'

function joinClassNames(...parts: (string | undefined | false | null)[]): string | undefined {
  const joined = parts.filter(Boolean).join(' ')
  return joined || undefined
}

function isActionObject(value: ToastT['action']): value is Action {
  return typeof value === 'object' && value !== null && !isValidElement(value) && 'label' in value
}

function resolveRenderNode(node: ToastT['title']): ReactNode {
  return typeof node === 'function' ? node() : node
}

function renderToastIcon(toast: ToastT, icons: ToasterProps['icons']): ReactNode {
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

export function CocoToastItem({
  item,
  index,
  toastOptions,
  icons,
  allowLegacyCloseButton,
  onDismiss
}: {
  item: ScheduledToastItem
  index: number
  toastOptions?: ToasterProps['toastOptions']
  icons?: ToasterProps['icons']
  allowLegacyCloseButton: boolean
  onDismiss: (item: ScheduledToastItem, triggerOnDismiss: boolean) => void
}): React.JSX.Element {
  const { toast, persistent, repeatCount, rateLimitSummary } = item
  const isCustomJsx = Boolean(toast.jsx)
  const isStyled = !(toast.unstyled ?? toastOptions?.unstyled ?? isCustomJsx)
  const dismissible = toast.dismissible !== false
  const showLegacyCloseButton =
    allowLegacyCloseButton &&
    (toast.closeButton ?? true) &&
    !isCustomJsx &&
    toast.type !== 'loading'

  const classNames: ToastClassnames | undefined = toast.classNames ?? toastOptions?.classNames
  const iconNode = !isCustomJsx ? renderToastIcon(toast, icons) : null
  const rawTitle = rateLimitSummary
    ? formatRateLimitSummaryTitle(rateLimitSummary)
    : resolveRenderNode(toast.title)
  const titleNode =
    !rateLimitSummary && repeatCount > 1 && typeof rawTitle === 'string'
      ? `${rawTitle} ×${repeatCount}`
      : rawTitle
  const descriptionNode = rateLimitSummary ? null : resolveRenderNode(toast.description)

  const hasExplicitCancel = Boolean(toast.cancel)
  const needsFallbackDismiss =
    persistent &&
    !isCustomJsx &&
    toast.type !== 'loading' &&
    !hasExplicitCancel &&
    !showLegacyCloseButton &&
    dismissible

  return (
    <li
      data-sonner-toast=""
      data-toast-id={String(toast.id)}
      data-coco-toast-key={item.key}
      data-coco-persistent={persistent ? 'true' : 'false'}
      data-styled={isStyled ? 'true' : 'false'}
      data-mounted="true"
      data-visible="true"
      data-removed="false"
      data-expanded="true"
      data-front={index === 0 ? 'true' : 'false'}
      data-dismissible={dismissible ? 'true' : 'false'}
      data-type={toast.type ?? 'default'}
      data-y-position="bottom"
      data-x-position="right"
      data-testid={toast.testId}
      className={joinClassNames(
        toastOptions?.className,
        toast.className,
        toastOptions?.classNames?.toast,
        classNames?.toast
      )}
      style={{ ...toastOptions?.style, ...toast.style }}
    >
      {showLegacyCloseButton ? (
        <button
          type="button"
          data-close-button=""
          aria-label={toastOptions?.closeButtonAriaLabel ?? 'Close toast'}
          onClick={() => {
            if (!dismissible) {
              return
            }
            onDismiss(item, true)
          }}
          className={joinClassNames(toastOptions?.classNames?.closeButton, classNames?.closeButton)}
        >
          {icons?.close ?? <X className="size-3" />}
        </button>
      ) : null}

      {isCustomJsx ? (
        toast.jsx
      ) : (
        <>
          {iconNode ? (
            <div
              data-icon=""
              className={joinClassNames(toastOptions?.classNames?.icon, classNames?.icon)}
            >
              {iconNode}
            </div>
          ) : null}
          <div
            data-content=""
            className={joinClassNames(toastOptions?.classNames?.content, classNames?.content)}
          >
            <div
              data-title=""
              className={joinClassNames(toastOptions?.classNames?.title, classNames?.title)}
            >
              {titleNode}
            </div>
            {descriptionNode ? (
              <div
                data-description=""
                className={joinClassNames(
                  toastOptions?.descriptionClassName,
                  toast.descriptionClassName,
                  toastOptions?.classNames?.description,
                  classNames?.description
                )}
              >
                {descriptionNode}
              </div>
            ) : null}
          </div>

          {isValidElement(toast.cancel) ? (
            toast.cancel
          ) : isActionObject(toast.cancel) ? (
            <button
              type="button"
              data-button=""
              data-cancel=""
              style={toast.cancelButtonStyle ?? toastOptions?.cancelButtonStyle}
              className={joinClassNames(
                toastOptions?.classNames?.cancelButton,
                classNames?.cancelButton
              )}
              onClick={(event) => {
                if (!dismissible) {
                  return
                }
                if (isActionObject(toast.cancel)) {
                  toast.cancel.onClick(event)
                }
                if (event.defaultPrevented) {
                  return
                }
                onDismiss(item, false)
              }}
            >
              {toast.cancel.label}
            </button>
          ) : needsFallbackDismiss ? (
            <button
              type="button"
              data-button=""
              data-cancel=""
              data-coco-fallback-dismiss="true"
              style={toastOptions?.cancelButtonStyle}
              className={joinClassNames(
                toastOptions?.classNames?.cancelButton,
                classNames?.cancelButton
              )}
              onClick={() => onDismiss(item, true)}
            >
              {translate('notifications.common.gotIt', '知道了')}
            </button>
          ) : null}

          {isValidElement(toast.action) ? (
            toast.action
          ) : isActionObject(toast.action) ? (
            <button
              type="button"
              data-button=""
              data-action=""
              style={
                toast.action.actionButtonStyle ??
                toast.actionButtonStyle ??
                toastOptions?.actionButtonStyle
              }
              className={joinClassNames(
                toastOptions?.classNames?.actionButton,
                classNames?.actionButton
              )}
              onClick={(event) => {
                if (isActionObject(toast.action)) {
                  toast.action.onClick(event)
                }
                if (event.defaultPrevented) {
                  return
                }
                onDismiss(item, false)
              }}
            >
              {toast.action.label}
            </button>
          ) : null}
        </>
      )}
    </li>
  )
}
