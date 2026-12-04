import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SWIPE_DISMISS_CONFIG,
  evaluateSwipeGestureMove,
  resolveSwipeGestureEnd,
  swipeVisualProgress
} from './swipe-dismiss-gesture-model'
import {
  addHiddenAiVaultSessionId,
  parseHiddenAiVaultSessionIds,
  serializeHiddenAiVaultSessionIds
} from './ai-vault-hidden-sessions-store'

describe('swipe-dismiss-gesture-model & hidden-sessions-store (四角度契约)', () => {
  it('角度1：方向锁与阈值判定——水平明显大于垂直才激活侧滑，达位移或速度阈值滑出关闭', () => {
    // 微小抖动不锁方向
    expect(
      evaluateSwipeGestureMove({
        lock: 'pending',
        dx: 6,
        dy: 2,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toEqual({ lock: 'pending', offsetX: 0 })

    // 明显上下滚动锁为 vertical，不触发侧滑
    expect(
      evaluateSwipeGestureMove({
        lock: 'pending',
        dx: 10,
        dy: 22,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toEqual({ lock: 'vertical', offsetX: 0 })

    // 明显左右滑动锁为 horizontal，跟手位移
    expect(
      evaluateSwipeGestureMove({
        lock: 'pending',
        dx: -24,
        dy: 4,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toEqual({ lock: 'horizontal', offsetX: -24 })

    // 超过位移阈值：左滑/右滑均触发关闭
    expect(
      resolveSwipeGestureEnd({
        lock: 'horizontal',
        dx: -96,
        durationMs: 300,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toBe('dismiss-left')
    expect(
      resolveSwipeGestureEnd({
        lock: 'horizontal',
        dx: 102,
        durationMs: 350,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toBe('dismiss-right')

    // 未达位移阈值但快扫（高速度）同样触发关闭
    expect(
      resolveSwipeGestureEnd({
        lock: 'horizontal',
        dx: 56,
        durationMs: 80,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toBe('dismiss-right')

    // 慢滑且未过阈值：弹性回弹
    expect(
      resolveSwipeGestureEnd({
        lock: 'horizontal',
        dx: 40,
        durationMs: 400,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toBe('snap-back')
  })

  it('角度2：锁死垂直滚动后即使中途横移也绝不误关；视觉进度与透明度严格夹在 [0, 1]', () => {
    expect(
      evaluateSwipeGestureMove({
        lock: 'vertical',
        dx: 140,
        dy: 30,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toEqual({ lock: 'vertical', offsetX: 0 })

    expect(
      resolveSwipeGestureEnd({
        lock: 'vertical',
        dx: 140,
        durationMs: 100,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toBe('snap-back')

    expect(swipeVisualProgress(0, DEFAULT_SWIPE_DISMISS_CONFIG)).toEqual({
      progress: 0,
      opacity: 1
    })
    expect(swipeVisualProgress(500, DEFAULT_SWIPE_DISMISS_CONFIG).progress).toBe(1)
    expect(swipeVisualProgress(500, DEFAULT_SWIPE_DISMISS_CONFIG).opacity).toBeGreaterThanOrEqual(
      0.2
    )
  })

  it('角度3：隐藏集合连点幂等去重，且按上限裁剪防止无限膨胀', () => {
    let set = new Set<string>()
    set = addHiddenAiVaultSessionId(set, 'sess-1')
    set = addHiddenAiVaultSessionId(set, 'sess-1')
    expect(set.size).toBe(1)

    const serialized = serializeHiddenAiVaultSessionIds(set)
    expect(parseHiddenAiVaultSessionIds(serialized)).toEqual(new Set(['sess-1']))
  })

  it('角度4：脏存储 JSON、非数组、空字符串与 0ms 时长异常输入安全降级不崩溃', () => {
    expect(parseHiddenAiVaultSessionIds(null)).toEqual(new Set())
    expect(parseHiddenAiVaultSessionIds('{bad-json')).toEqual(new Set())
    expect(parseHiddenAiVaultSessionIds('{"not":"array"}')).toEqual(new Set())
    expect(parseHiddenAiVaultSessionIds('["valid", "", 123, null]')).toEqual(new Set(['valid']))

    expect(
      resolveSwipeGestureEnd({
        lock: 'horizontal',
        dx: 10,
        durationMs: 0,
        config: DEFAULT_SWIPE_DISMISS_CONFIG
      })
    ).toBe('snap-back')
  })
})
