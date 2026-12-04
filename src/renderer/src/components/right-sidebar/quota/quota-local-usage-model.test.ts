import { describe, expect, it } from 'vitest'
import {
  buildLocalUsageReport,
  formatCompactTokens,
  type LocalUsageSessionLike
} from './quota-local-usage-model'

describe('quota-local-usage-model', () => {
  it('formats compact token counts across scales', () => {
    expect(formatCompactTokens(0)).toBe('0')
    expect(formatCompactTokens(850)).toBe('850')
    expect(formatCompactTokens(12_460)).toBe('12.5K')
    expect(formatCompactTokens(1_850_000)).toBe('1.85M')
    expect(formatCompactTokens(2_100_000_000)).toBe('2.1B')
  })

  it('aggregates daily bars, today/7-day totals, and top models from local sessions', () => {
    const now = new Date('2026-12-04T12:00:00').getTime()
    const sessions: LocalUsageSessionLike[] = [
      {
        agent: 'codex',
        model: 'gpt-6.2-sol',
        totalTokens: 120_000,
        messageCount: 10,
        updatedAt: new Date('2026-12-04T10:00:00').toISOString(),
        modifiedAt: new Date('2026-12-04T10:00:00').toISOString()
      },
      {
        agent: 'antigravity',
        model: 'gemini-4-neon',
        totalTokens: 60_000,
        messageCount: 6,
        updatedAt: new Date('2026-12-03T15:00:00').toISOString(),
        modifiedAt: new Date('2026-12-03T15:00:00').toISOString()
      },
      {
        agent: 'claude',
        model: 'claude-sonnet',
        totalTokens: 20_000,
        messageCount: 4,
        updatedAt: new Date('2026-11-15T15:00:00').toISOString(),
        modifiedAt: new Date('2026-11-15T15:00:00').toISOString()
      }
    ]

    const report = buildLocalUsageReport(sessions, now)
    expect(report.todayTokens).toBe(120_000)
    expect(report.todaySessions).toBe(1)
    expect(report.sevenDayTokens).toBe(180_000)
    expect(report.sevenDaySessions).toBe(2)
    expect(report.totalTokens).toBe(200_000)
    expect(report.totalSessions).toBe(3)
    expect(report.dailyBars).toHaveLength(7)
    expect(report.dailyBars[6]).toMatchObject({
      shortLabel: '今日',
      tokens: 120_000,
      sessions: 1,
      heightPercent: 100,
      isToday: true
    })
    expect(report.dailyBars[5]).toMatchObject({
      shortLabel: '昨日',
      tokens: 60_000,
      sessions: 1,
      heightPercent: 50,
      isToday: false
    })
    expect(report.topModels[0]).toMatchObject({
      label: 'gpt-6.2-sol',
      agent: 'Codex',
      tokens: 120_000,
      sharePercent: 60
    })
  })
})
