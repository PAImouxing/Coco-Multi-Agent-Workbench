import { useEffect, type RefObject } from 'react'

export const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function useCocoModalFocusTrap(
  open: boolean,
  modalRef: RefObject<HTMLDivElement | null>,
  onDismiss: () => void
): void {
  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onDismiss()
        return
      }
      if (event.key !== 'Tab' || !modalRef.current) {
        return
      }
      const focusables = Array.from(
        modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      )
      if (focusables.length === 0) {
        event.preventDefault()
        modalRef.current.focus()
        return
      }
      const first = focusables[0]
      const last = focusables.at(-1) ?? first
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !modalRef.current.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !modalRef.current.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, modalRef, onDismiss])
}
