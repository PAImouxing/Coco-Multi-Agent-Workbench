export type SwipeGestureLock = 'pending' | 'horizontal' | 'vertical'

export type SwipeDismissOutcome = 'dismiss-left' | 'dismiss-right' | 'snap-back'

export type SwipeDismissConfig = {
  /** Minimum movement (px) before locking direction. */
  lockThresholdPx: number
  /** Horizontal-to-vertical ratio required to lock as horizontal swipe. */
  horizontalRatio: number
  /** Distance (px) past which releasing always dismisses. */
  dismissDistancePx: number
  /** Minimum distance (px) required when dismissing via fast flick. */
  flickMinDistancePx: number
  /** Minimum velocity (px/ms) for a fast flick dismissal. */
  flickVelocityPxPerMs: number
}

export const DEFAULT_SWIPE_DISMISS_CONFIG: SwipeDismissConfig = {
  lockThresholdPx: 10,
  horizontalRatio: 1.35,
  dismissDistancePx: 88,
  flickMinDistancePx: 44,
  flickVelocityPxPerMs: 0.45
}

export function evaluateSwipeGestureMove({
  lock,
  dx,
  dy,
  config = DEFAULT_SWIPE_DISMISS_CONFIG
}: {
  lock: SwipeGestureLock
  dx: number
  dy: number
  config?: SwipeDismissConfig
}): { lock: SwipeGestureLock; offsetX: number } {
  if (lock === 'vertical') {
    return { lock: 'vertical', offsetX: 0 }
  }
  if (lock === 'horizontal') {
    return { lock: 'horizontal', offsetX: dx }
  }

  const absX = Math.abs(dx)
  const absY = Math.abs(dy)
  if (absX < config.lockThresholdPx && absY < config.lockThresholdPx) {
    return { lock: 'pending', offsetX: 0 }
  }

  if (absX >= absY * config.horizontalRatio) {
    return { lock: 'horizontal', offsetX: dx }
  }
  return { lock: 'vertical', offsetX: 0 }
}

export function resolveSwipeGestureEnd({
  lock,
  dx,
  durationMs,
  config = DEFAULT_SWIPE_DISMISS_CONFIG
}: {
  lock: SwipeGestureLock
  dx: number
  durationMs: number
  config?: SwipeDismissConfig
}): SwipeDismissOutcome {
  if (lock !== 'horizontal') {
    return 'snap-back'
  }
  const absX = Math.abs(dx)
  const safeDuration = Math.max(1, durationMs)
  const velocity = absX / safeDuration
  const passedDistance = absX >= config.dismissDistancePx
  const passedFlick = absX >= config.flickMinDistancePx && velocity >= config.flickVelocityPxPerMs
  if (!passedDistance && !passedFlick) {
    return 'snap-back'
  }
  return dx < 0 ? 'dismiss-left' : 'dismiss-right'
}

export function swipeVisualProgress(
  offsetX: number,
  config: SwipeDismissConfig = DEFAULT_SWIPE_DISMISS_CONFIG
): { progress: number; opacity: number } {
  const denom = Math.max(1, config.dismissDistancePx * 1.4)
  const progress = Math.min(1, Math.max(0, Math.abs(offsetX) / denom))
  const opacity = Math.max(0.2, 1 - progress * 0.72)
  return { progress, opacity }
}
