import { useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import {
  DEFAULT_SWIPE_DISMISS_CONFIG,
  evaluateSwipeGestureMove,
  resolveSwipeGestureEnd,
  swipeVisualProgress,
  type SwipeGestureLock
} from './swipe-dismiss-gesture-model'

const SWIPE_EXIT_DURATION_MS = 160

function isInteractiveOrDraggableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false
  }
  return Boolean(
    target.closest('button, a, input, textarea, select, [role="menuitem"], [draggable="true"]')
  )
}

export type UseSwipeToDismissResult = {
  offsetX: number
  isSwiping: boolean
  isExiting: boolean
  opacity: number
  /** Returns true right after a completed horizontal swipe so click handlers can ignore it. */
  shouldSuppressClick: () => boolean
  handlers: {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => void
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => void
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => void
  }
}

export function useSwipeToDismiss({
  enabled = true,
  onDismiss
}: {
  enabled?: boolean
  onDismiss?: () => void
}): UseSwipeToDismissResult {
  const [offsetX, setOffsetX] = useState(0)
  const [isSwiping, setIsSwiping] = useState(false)
  const [exitingDirection, setExitingDirection] = useState<'left' | 'right' | null>(null)

  const pointerIdRef = useRef<number | null>(null)
  const startXRef = useRef(0)
  const startYRef = useRef(0)
  const startTimeRef = useRef(0)
  const lockRef = useRef<SwipeGestureLock>('pending')
  const suppressClickUntilRef = useRef(0)
  const exitTimerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current)
      }
    },
    []
  )

  const resetGesture = useCallback(() => {
    pointerIdRef.current = null
    lockRef.current = 'pending'
    setIsSwiping(false)
    setOffsetX(0)
  }, [])

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!enabled || !onDismiss || exitingDirection !== null) {
        return
      }
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return
      }
      if (isInteractiveOrDraggableTarget(event.target)) {
        return
      }
      pointerIdRef.current = event.pointerId
      startXRef.current = event.clientX
      startYRef.current = event.clientY
      startTimeRef.current = performance.now()
      lockRef.current = 'pending'
    },
    [enabled, exitingDirection, onDismiss]
  )

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== event.pointerId || exitingDirection !== null) {
        return
      }
      const dx = event.clientX - startXRef.current
      const dy = event.clientY - startYRef.current
      const next = evaluateSwipeGestureMove({
        lock: lockRef.current,
        dx,
        dy,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })

      if (lockRef.current !== 'horizontal' && next.lock === 'horizontal') {
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Pointer capture can fail on synthetic events.
        }
        setIsSwiping(true)
      }
      lockRef.current = next.lock
      if (next.lock === 'horizontal') {
        setOffsetX(next.offsetX)
      }
    },
    [exitingDirection]
  )

  const finishGesture = useCallback(
    (event: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
      if (pointerIdRef.current !== event.pointerId) {
        return
      }
      const dx = event.clientX - startXRef.current
      const durationMs = performance.now() - startTimeRef.current
      const currentLock = lockRef.current

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
      } catch {
        // Ignore capture release errors.
      }

      if (currentLock === 'horizontal') {
        suppressClickUntilRef.current = performance.now() + 260
      }

      const outcome = cancelled
        ? 'snap-back'
        : resolveSwipeGestureEnd({
            lock: currentLock,
            dx,
            durationMs,
            config: DEFAULT_SWIPE_DISMISS_CONFIG
          })

      if (outcome === 'snap-back' || !onDismiss) {
        resetGesture()
        return
      }

      const direction = outcome === 'dismiss-left' ? 'left' : 'right'
      pointerIdRef.current = null
      lockRef.current = 'pending'
      setIsSwiping(false)
      setExitingDirection(direction)
      setOffsetX(direction === 'left' ? -320 : 320)

      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null
        onDismiss()
      }, SWIPE_EXIT_DURATION_MS)
    },
    [onDismiss, resetGesture]
  )

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      finishGesture(event, false)
    },
    [finishGesture]
  )

  const onPointerCancel = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      finishGesture(event, true)
    },
    [finishGesture]
  )

  const shouldSuppressClick = useCallback(
    () => performance.now() < suppressClickUntilRef.current,
    []
  )

  const visual = swipeVisualProgress(offsetX, DEFAULT_SWIPE_DISMISS_CONFIG)
  return {
    offsetX,
    isSwiping,
    isExiting: exitingDirection !== null,
    opacity: exitingDirection !== null ? 0 : visual.opacity,
    shouldSuppressClick,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel
    }
  }
}
