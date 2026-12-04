import { describe, expect, it } from 'vitest'
import { createEmptyRateLimitState } from '../../../../../shared/agent-usage/rate-limits/rate-limit-state-factory'
import {
  buildQuotaProviderCards,
  formatResetCountdown,
  formatUpdatedAgo,
  getQuotaSummary,
  getQuotaTone
} from './quota-dashboard-model'

describe('quota-dashboard-model', () => {
  it('computes tones across health thresholds', () => {
    expect(getQuotaTone(0)).toBe('healthy')
    expect(getQuotaTone(59)).toBe('healthy')
    expect(getQuotaTone(60)).toBe('warning')
    expect(getQuotaTone(84)).toBe('warning')
    expect(getQuotaTone(85)).toBe('critical')
    expect(getQuotaTone(100)).toBe('critical')
  })

  it('formats reset countdown and updated ago labels', () => {
    const now = 1_700_000_000_000
    expect(formatResetCountdown(now + 30_000, null, now)).toBe('即将重置')
    expect(formatResetCountdown(now + 2 * 60 * 60_000 + 15 * 60_000, null, now)).toBe(
      '2 小时 15 分后重置'
    )
    expect(formatResetCountdown(now + 26 * 60 * 60_000, null, now)).toBe('1 天 2 小时后重置')
    expect(formatResetCountdown(null, 'Thu 14:00', now)).toBe('Thu 14:00')
    expect(formatUpdatedAgo(0, now)).toBe('尚未刷新')
    expect(formatUpdatedAgo(now - 10_000, now)).toBe('刚刚更新')
    expect(formatUpdatedAgo(now - 5 * 60_000, now)).toBe('5 分钟前')
  })

  it('builds compliant provider cards with buckets, windows, and passive claude fallback', () => {
    const now = 1_700_000_000_000
    const state = createEmptyRateLimitState()
    state.antigravity = {
      provider: 'antigravity',
      session: null,
      weekly: null,
      buckets: [
        {
          name: 'Gemini Pro',
          group: 'Google',
          usedPercent: 25,
          windowMinutes: 300,
          resetsAt: now + 90 * 60_000,
          resetDescription: null
        }
      ],
      updatedAt: now - 60_000,
      error: null,
      status: 'ok'
    }
    state.codex = {
      provider: 'codex',
      session: {
        usedPercent: 88,
        windowMinutes: 300,
        resetsAt: now + 40 * 60_000,
        resetDescription: null
      },
      weekly: {
        usedPercent: 40,
        windowMinutes: 10080,
        resetsAt: null,
        resetDescription: 'Mon'
      },
      planType: 'plus',
      updatedAt: now - 30_000,
      error: null,
      status: 'ok'
    }
    state.claude = {
      provider: 'claude',
      session: null,
      weekly: null,
      updatedAt: 0,
      error: 'Passive session reporting only',
      status: 'unavailable'
    }

    const remainingCards = buildQuotaProviderCards(state, 'remaining', now)
    expect(remainingCards.map((c) => c.id)).toEqual(['antigravity', 'codex', 'claude'])
    expect(remainingCards[0].meters[0]).toMatchObject({
      label: 'Google · Gemini Pro',
      usedPercent: 25,
      remainingPercent: 75,
      displayPercent: 75,
      tone: 'healthy',
      resetLabel: '1 小时 30 分后重置'
    })
    expect(remainingCards[1].meters).toHaveLength(2)
    expect(remainingCards[1].meters[0]).toMatchObject({
      label: '5 小时窗口',
      usedPercent: 88,
      displayPercent: 12,
      tone: 'critical'
    })
    expect(remainingCards[2].status).toBe('passive')
    expect(remainingCards[2].officialUsageUrl).toBe('https://claude.ai/settings/usage')

    const summary = getQuotaSummary(remainingCards)
    expect(summary).toEqual({
      activeCount: 2,
      totalCount: 3,
      peakUsedPercent: 88,
      peakTone: 'critical',
      latestUpdatedAt: now - 30_000
    })
  })
})
