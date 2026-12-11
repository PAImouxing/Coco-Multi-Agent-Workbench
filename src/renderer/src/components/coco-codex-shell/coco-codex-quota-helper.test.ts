import { describe, expect, it } from 'vitest'
import type { RateLimitState } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  buildComposerUsageMetrics,
  formatQuotaBucketName,
  formatQuotaResetText,
  resolveCocoAgentQuota
} from './coco-codex-quota-helper'
import type { CocoAgentEntry } from './coco-codex-shell-types'

const NOW = Date.UTC(2026, 11, 11, 12, 0, 0)

const emptyRateLimits = (): RateLimitState => ({
  claude: null,
  codex: null,
  opencodeGo: null,
  kimi: null,
  minimax: null,
  grok: null,
  antigravity: null,
  cursor: null,
  zcode: null,
  muse: null,
  minimaxCookieConfigured: false,
  minimaxApiKeyConfigured: false,
  opencodeGoApiKeyConfigured: false,
  grokAuthConfigured: false,
  cursorAuthConfigured: false,
  claudeTarget: { runtime: 'host', wslDistro: null },
  codexTarget: { runtime: 'host', wslDistro: null },
  inactiveClaudeAccounts: [],
  inactiveCodexAccounts: []
})

const AGY_AGENT: CocoAgentEntry = {
  id: 'antigravity',
  name: 'Antigravity',
  kind: 'cli',
  iconKind: 'antigravity',
  builtIn: true,
  defaultModel: '__cli_default__'
}

const CLAUDE_AGENT: CocoAgentEntry = {
  id: 'claude',
  name: 'Claude Code',
  kind: 'cli',
  iconKind: 'claude',
  builtIn: true,
  defaultModel: '__cli_default__'
}

describe('coco-codex-quota-helper', () => {
  it('formats unified 5h/weekly shortBarText for Antigravity without pool jargon and keeps all buckets', () => {
    const state = emptyRateLimits()
    state.antigravity = {
      provider: 'antigravity',
      updatedAt: NOW,
      error: null,
      status: 'ok',
      session: {
        usedPercent: 58,
        windowMinutes: 300,
        resetsAt: NOW + 135 * 60_000,
        resetDescription: null
      },
      weekly: {
        usedPercent: 20,
        windowMinutes: 10080,
        resetsAt: NOW + (2 * 24 + 4) * 60 * 60_000,
        resetDescription: null
      },
      buckets: [
        {
          name: 'Gemini Pro · 5h',
          usedPercent: 10,
          windowMinutes: 300,
          resetsAt: NOW + 45 * 60_000,
          resetDescription: null
        },
        {
          name: 'Gemini Pro · Weekly',
          usedPercent: 20,
          windowMinutes: 10080,
          resetsAt: NOW + 48 * 60 * 60_000,
          resetDescription: null
        },
        {
          name: 'Claude / 3P · 5h',
          usedPercent: 58,
          windowMinutes: 300,
          resetsAt: NOW + 135 * 60_000,
          resetDescription: null
        },
        {
          name: 'Gemini Flash · 5h',
          usedPercent: 0,
          windowMinutes: 300,
          resetsAt: NOW + 180 * 60_000,
          resetDescription: null
        },
        {
          name: 'Image Gen · 5h',
          usedPercent: 35,
          windowMinutes: 300,
          resetsAt: NOW + 90 * 60_000,
          resetDescription: null
        }
      ]
    }

    const snap = resolveCocoAgentQuota(AGY_AGENT, state, NOW)
    expect(snap.shortBarText).toBe('5h 剩 42% · 周 剩 80%')
    expect(snap.shortBarText).not.toContain('最低池')
    expect(snap.shortBarText).not.toContain('池')
    expect(snap.primaryLabel).toBe('5 小时用量上限')
    expect(snap.primaryRemainPercent).toBe(42)
    expect(snap.primaryResetText).toBe('2h 15m 后重置')
    expect(snap.secondaryLabel).toBe('每周限额')
    expect(snap.secondaryRemainPercent).toBe(80)
    expect(snap.secondaryResetText).toBe('2d 4h 后重置')
    expect(snap.buckets).toHaveLength(5)
    expect(snap.buckets[0]?.name).toBe('Gemini Pro · 5h')
    expect(snap.buckets[1]?.name).toBe('Gemini Pro · 周')
    expect(snap.buckets[0]?.resetText).toBe('45m 后重置')
    expect(snap.buckets[1]?.resetText).toBe('2d 后重置')
    expect(snap.buckets[3]?.resetText).toBe('3h 后重置')
  })

  it('localizes Five Hour / Weekly / Monthly bucket suffixes cleanly', () => {
    expect(formatQuotaBucketName('Gemini Models · Five Hour')).toBe('Gemini Models · 5h')
    expect(formatQuotaBucketName('Gemini Models · Weekly')).toBe('Gemini Models · 周')
    expect(formatQuotaBucketName('Cursor Plan · Monthly')).toBe('Cursor Plan · 月')
  })

  it('omits empty history noise in composer metrics and formats real cache stats', () => {
    const empty = buildComposerUsageMetrics({
      agentId: 'antigravity',
      vaultSessions: [],
      shortBarText: '5h 剩 42% · 周 剩 80%'
    })
    expect(empty.tokenLabel).toBeNull()
    expect(empty.limitLabel).toBe('5h 剩 42% · 周 剩 80%')

    const withClaude = buildComposerUsageMetrics({
      agentId: 'claude',
      vaultSessions: [],
      claudeSummary: { inputTokens: 20_000, outputTokens: 5_000, cacheReadTokens: 80_000 },
      shortBarText: '5h 剩 87.5% · 周 剩 75%'
    })
    expect(withClaude.tokenLabel).toBe('25.0K tok · 缓存 80%')
  })

  it('degrades cleanly when Antigravity only reports a 5h session window', () => {
    const state = emptyRateLimits()
    state.antigravity = {
      provider: 'antigravity',
      updatedAt: NOW,
      error: null,
      status: 'ok',
      session: {
        usedPercent: 58,
        windowMinutes: 300,
        resetsAt: NOW + 60 * 60_000,
        resetDescription: null
      },
      weekly: null,
      buckets: [
        {
          name: 'Claude / 3P · 5h',
          usedPercent: 58,
          windowMinutes: 300,
          resetsAt: NOW + 60 * 60_000,
          resetDescription: null
        }
      ]
    }

    const snap = resolveCocoAgentQuota(AGY_AGENT, state, NOW)
    expect(snap.shortBarText).toBe('5h 剩 42%')
    expect(snap.secondaryValue).toBe('1 个模型池在线')
  })

  it('degrades cleanly when only custom buckets exist without 5h/weekly windows', () => {
    const state = emptyRateLimits()
    state.antigravity = {
      provider: 'antigravity',
      updatedAt: NOW,
      error: null,
      status: 'ok',
      session: null,
      weekly: null,
      buckets: [
        {
          name: 'Custom Pool',
          usedPercent: 30,
          windowMinutes: 0,
          resetsAt: NOW - 1000,
          resetDescription: null
        }
      ]
    }

    const snap = resolveCocoAgentQuota(AGY_AGENT, state, NOW)
    expect(snap.shortBarText).toBe('额度 剩 70%')
    expect(snap.buckets[0]?.resetText).toBe('即将重置')
  })

  it('prefers explicit resetDescription when provider supplies one', () => {
    expect(
      formatQuotaResetText({ resetsAt: NOW + 60_000, resetDescription: 'Thu 14:00' }, NOW)
    ).toBe('Thu 14:00')

    const state = emptyRateLimits()
    state.claude = {
      provider: 'claude',
      updatedAt: NOW,
      error: null,
      status: 'ok',
      session: { usedPercent: 12.5, windowMinutes: 300, resetsAt: null, resetDescription: '3h 后' },
      weekly: { usedPercent: 25, windowMinutes: 10080, resetsAt: null, resetDescription: '周一' }
    }
    const snap = resolveCocoAgentQuota(CLAUDE_AGENT, state, NOW)
    expect(snap.shortBarText).toBe('5h 剩 87.5% · 周 剩 75%')
    expect(snap.primaryResetText).toBe('3h 后')
    expect(snap.secondaryResetText).toBe('周一')
  })
})
