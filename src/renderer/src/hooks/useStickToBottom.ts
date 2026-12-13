import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

export type StickToBottomScrollMetrics = {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
}

export type UseStickToBottomOptions = {
  thresholdPx?: number
  enabled?: boolean
}

export type UseStickToBottomResult<
  TContainer extends HTMLElement = HTMLElement,
  TContent extends HTMLElement = HTMLElement
> = {
  containerRef: RefObject<TContainer | null>
  contentRef: RefObject<TContent | null>
  isPinned: boolean
  showFollowButton: boolean
  scrollToBottom: (behavior?: ScrollBehavior) => void
  unpin: () => void
}

export function isNearBottom(
  { scrollTop, clientHeight, scrollHeight }: StickToBottomScrollMetrics,
  thresholdPx = 40
): boolean {
  const distanceFromBottom = scrollHeight - clientHeight - scrollTop
  return distanceFromBottom <= thresholdPx
}

export function useStickToBottom<
  TContainer extends HTMLElement = HTMLElement,
  TContent extends HTMLElement = HTMLElement
>(options: UseStickToBottomOptions = {}): UseStickToBottomResult<TContainer, TContent> {
  const { thresholdPx = 40, enabled = true } = options
  const containerRef = useRef<TContainer | null>(null)
  const contentRef = useRef<TContent | null>(null)
  const isPinnedRef = useRef(true)
  const [isPinned, setIsPinned] = useState(true)

  const unpin = useCallback(() => {
    if (!isPinnedRef.current) {
      return
    }
    isPinnedRef.current = false
    setIsPinned(false)
  }, [])

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    isPinnedRef.current = true
    setIsPinned(true)
    const container = containerRef.current
    if (!container) {
      return
    }
    const targetTop = Math.max(0, container.scrollHeight - container.clientHeight)
    if (behavior === 'smooth' && typeof container.scrollTo === 'function') {
      container.scrollTo({ top: targetTop, behavior: 'smooth' })
    } else {
      container.scrollTop = targetTop
    }
  }, [])

  useEffect(() => {
    if (!enabled) {
      return
    }
    const container = containerRef.current
    if (!container) {
      return
    }

    let userPointerInteracting = false
    let userScrolledDown = false

    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) {
        userScrolledDown = false
        unpin()
      } else if (event.deltaY > 0) {
        userScrolledDown = true
      }
    }

    const handlePointerDown = () => {
      userPointerInteracting = true
    }

    const handlePointerUp = () => {
      userPointerInteracting = false
    }

    const handleScroll = () => {
      const nearBottom = isNearBottom(
        {
          scrollTop: container.scrollTop,
          clientHeight: container.clientHeight,
          scrollHeight: container.scrollHeight
        },
        thresholdPx
      )

      if (!nearBottom) {
        unpin()
      } else if (!isPinnedRef.current && (userPointerInteracting || userScrolledDown)) {
        userScrolledDown = false
        isPinnedRef.current = true
        setIsPinned(true)
      }
    }

    container.addEventListener('wheel', handleWheel, { passive: true })
    container.addEventListener('pointerdown', handlePointerDown, { passive: true })
    container.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('pointerup', handlePointerUp, { passive: true })
    window.addEventListener('pointercancel', handlePointerUp, { passive: true })

    let observer: ResizeObserver | null = null
    let observedContent: TContent | null = null
    const syncObservedContent = () => {
      if (!observer) {
        return
      }
      const nextContent = contentRef.current
      if (nextContent === observedContent) {
        return
      }
      if (observedContent && !Object.is(observedContent, container)) {
        observer.unobserve(observedContent)
      }
      observedContent = nextContent
      if (nextContent && !Object.is(nextContent, container)) {
        observer.observe(nextContent)
      }
    }

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (!isPinnedRef.current) {
          return
        }
        const el = containerRef.current
        if (!el) {
          return
        }
        el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight)
      })
      observer.observe(container)
      syncObservedContent()
    }

    let mutationObserver: MutationObserver | null = null
    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        syncObservedContent()
        if (isPinnedRef.current) {
          container.scrollTop = Math.max(0, container.scrollHeight - container.clientHeight)
        }
      })
      mutationObserver.observe(container, { childList: true })
    }

    return () => {
      container.removeEventListener('wheel', handleWheel)
      container.removeEventListener('pointerdown', handlePointerDown)
      container.removeEventListener('scroll', handleScroll)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      mutationObserver?.disconnect()
      observer?.disconnect()
    }
  }, [enabled, thresholdPx, unpin])

  return {
    containerRef,
    contentRef,
    isPinned,
    showFollowButton: !isPinned,
    scrollToBottom,
    unpin
  }
}
