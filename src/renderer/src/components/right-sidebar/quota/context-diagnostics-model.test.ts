import { describe, expect, it } from 'vitest'
import {
  buildActiveSessionContextOverview,
  buildHandoffBriefMarkdown,
  formatByteSize,
  formatDurationShort
} from './context-diagnostics-model'

describe('context-diagnostics-model', () => {
  it('computes active session context usage, warning advice, and warm cache TTL', () => {
    const now = Date.parse('2026-12-04T01:40:00Z')
    const overview = buildActiveSessionContextOverview(
      [
        {
          agent: 'antigravity',
          model: 'gemini-2.5-pro',
          totalTokens: 161_000,
          messageCount: 12,
          updatedAt: '2026-12-04T01:38:00Z',
          modifiedAt: '2026-12-04T01:38:00Z'
        }
      ],
      now
    )
    expect(overview.hasSession).toBe(true)
    expect(overview.tokensReported).toBe(true)
    expect(overview.windowTokens).toBe(512_000)
    expect(overview.usagePercent).toBe(31.4)
    expect(overview.level).toBe('warning')
    expect(overview.cacheTtlRemainSec).toBe(180)
    expect(overview.cacheState).toBe('warm')
    expect(overview.adviceText).toContain('省额提示')
  })

  it('prefers recent reported-token session over newer 0-token empty session and flags unreported sessions', () => {
    const now = Date.parse('2026-12-04T01:40:00Z')
    const withEmpty = buildActiveSessionContextOverview(
      [
        {
          agent: 'codex',
          model: 'gpt-6.2-sol',
          totalTokens: 90_000,
          messageCount: 14,
          updatedAt: '2026-12-04T01:35:00Z',
          modifiedAt: '2026-12-04T01:35:00Z'
        },
        {
          agent: 'antigravity',
          model: 'gemini-2.5-pro',
          totalTokens: 0,
          messageCount: 1,
          updatedAt: '2026-12-04T01:39:00Z',
          modifiedAt: '2026-12-04T01:39:00Z'
        }
      ],
      now
    )
    expect(withEmpty.tokensReported).toBe(true)
    expect(withEmpty.usedTokens).toBe(90_000)

    const onlyUnreported = buildActiveSessionContextOverview(
      [
        {
          agent: 'claude',
          model: 'claude-sonnet',
          totalTokens: 0,
          messageCount: 5,
          updatedAt: '2026-12-04T01:39:00Z',
          modifiedAt: '2026-12-04T01:39:00Z'
        }
      ],
      now
    )
    expect(onlyUnreported.tokensReported).toBe(false)
    expect(onlyUnreported.messageCount).toBe(5)
  })

  it('formats byte sizes, durations, and handoff markdown cleanly', () => {
    expect(formatByteSize(4_812_963)).toBe('4.59 MB')
    expect(formatByteSize(181_350)).toBe('177.1 KB')
    expect(formatDurationShort(393_000)).toBe('6 分 33 秒')
    const overview = buildActiveSessionContextOverview([], Date.now())
    const brief = buildHandoffBriefMarkdown(overview, null)
    expect(brief).toContain('Coco 对话交接简报')
  })
})
