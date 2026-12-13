// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isNearBottom, useStickToBottom, type UseStickToBottomResult } from './useStickToBottom'

type ResizeCallback = (entries: ResizeObserverEntry[], observer: ResizeObserver) => void

class MockResizeObserver implements ResizeObserver {
  static instances: MockResizeObserver[] = []
  callback: ResizeCallback
  observed = new Set<Element>()
  disconnected = false

  constructor(callback: ResizeCallback) {
    this.callback = callback
    MockResizeObserver.instances.push(this)
  }

  observe(target: Element): void {
    this.observed.add(target)
  }

  unobserve(target: Element): void {
    this.observed.delete(target)
  }

  disconnect(): void {
    this.disconnected = true
    this.observed.clear()
  }

  trigger(): void {
    if (this.disconnected) {
      return
    }
    this.callback([], this)
  }
}

function setScrollMetrics(
  el: HTMLElement,
  metrics: { scrollTop: number; clientHeight: number; scrollHeight: number }
): void {
  Object.defineProperty(el, 'clientHeight', { value: metrics.clientHeight, configurable: true })
  Object.defineProperty(el, 'scrollHeight', { value: metrics.scrollHeight, configurable: true })
  el.scrollTop = metrics.scrollTop
}

describe('isNearBottom', () => {
  it('evaluates threshold boundary accurately', () => {
    expect(isNearBottom({ scrollTop: 560, clientHeight: 400, scrollHeight: 1000 }, 40)).toBe(true)
    expect(isNearBottom({ scrollTop: 559, clientHeight: 400, scrollHeight: 1000 }, 40)).toBe(false)
    expect(isNearBottom({ scrollTop: 600, clientHeight: 400, scrollHeight: 1000 })).toBe(true)
    expect(isNearBottom({ scrollTop: 0, clientHeight: 400, scrollHeight: 300 })).toBe(true)
  })
})

describe('useStickToBottom', () => {
  let host: HTMLDivElement
  let root: Root
  let latest: UseStickToBottomResult<HTMLDivElement, HTMLDivElement>
  let prevActEnv: unknown

  beforeEach(() => {
    prevActEnv = Reflect.get(globalThis, 'IS_REACT_ACT_ENVIRONMENT')
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
    MockResizeObserver.instances = []
    vi.stubGlobal('ResizeObserver', MockResizeObserver)
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    host.remove()
    vi.unstubAllGlobals()
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', prevActEnv)
  })

  function mountHarness(thresholdPx = 40) {
    function Harness() {
      const api = useStickToBottom<HTMLDivElement, HTMLDivElement>({ thresholdPx })
      latest = api
      return React.createElement(
        'div',
        { ref: api.containerRef, 'data-testid': 'container' },
        React.createElement('div', { ref: api.contentRef, 'data-testid': 'content' })
      )
    }

    act(() => {
      root.render(React.createElement(Harness))
    })

    const container = host.querySelector<HTMLDivElement>('[data-testid="container"]')
    if (!container) {
      throw new Error('Expected test container element to mount')
    }
    return { container }
  }

  it('auto-sticks to bottom on ResizeObserver growth while pinned', () => {
    const { container } = mountHarness()
    expect(latest.isPinned).toBe(true)
    expect(latest.showFollowButton).toBe(false)

    setScrollMetrics(container, { scrollTop: 600, clientHeight: 400, scrollHeight: 1200 })

    act(() => {
      MockResizeObserver.instances[0].trigger()
    })

    expect(container.scrollTop).toBe(800)
    expect(latest.isPinned).toBe(true)
    expect(latest.showFollowButton).toBe(false)
  })

  it('unpins immediately on upward wheel or scroll away and never hijacks scrollbar on resize', () => {
    const { container } = mountHarness(40)
    setScrollMetrics(container, { scrollTop: 600, clientHeight: 400, scrollHeight: 1000 })

    act(() => {
      container.dispatchEvent(new WheelEvent('wheel', { deltaY: -20 }))
    })

    expect(latest.isPinned).toBe(false)
    expect(latest.showFollowButton).toBe(true)

    // Simulate user reading at scrollTop=300 while new content arrives
    setScrollMetrics(container, { scrollTop: 300, clientHeight: 400, scrollHeight: 1600 })
    act(() => {
      MockResizeObserver.instances[0].trigger()
    })

    expect(container.scrollTop).toBe(300)
    expect(latest.isPinned).toBe(false)
    expect(latest.showFollowButton).toBe(true)
  })

  it('unpins on scroll event past threshold and restores pinning via scrollToBottom', () => {
    const { container } = mountHarness(40)
    setScrollMetrics(container, { scrollTop: 500, clientHeight: 400, scrollHeight: 1000 })

    act(() => {
      container.dispatchEvent(new Event('scroll'))
    })

    expect(latest.isPinned).toBe(false)
    expect(latest.showFollowButton).toBe(true)

    act(() => {
      latest.scrollToBottom()
    })

    expect(latest.isPinned).toBe(true)
    expect(latest.showFollowButton).toBe(false)
    expect(container.scrollTop).toBe(600)

    // Subsequent growth sticks again
    setScrollMetrics(container, { scrollTop: 600, clientHeight: 400, scrollHeight: 1400 })
    act(() => {
      MockResizeObserver.instances[0].trigger()
    })
    expect(container.scrollTop).toBe(1000)
  })

  it('cleans up all listeners and disconnects ResizeObserver on unmount', () => {
    const { container } = mountHarness()
    const removeSpy = vi.spyOn(container, 'removeEventListener')
    const observer = MockResizeObserver.instances[0]

    expect(observer.disconnected).toBe(false)

    act(() => {
      root.unmount()
    })

    expect(observer.disconnected).toBe(true)
    const removedEvents = removeSpy.mock.calls.map((call) => call[0])
    expect(removedEvents).toEqual(expect.arrayContaining(['wheel', 'pointerdown', 'scroll']))
  })
})
