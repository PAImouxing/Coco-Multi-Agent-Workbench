import { describe, expect, it } from 'vitest'
import type { RateLimitState } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  buildComposerUsageMetrics,
  formatQuotaBucketName,
  formatQuotaResetText,
  resolveCocoAgentQuota
} from './coco-codex-quota-helper'
import {
  buildAgentTokenSummary,
  buildComposerContextChip,
  mergeLiveContextIntoOverview
} from './coco-codex-context-helper'
import { findStructuredTabById } from './CocoEmbeddedNativeChat'
import { buildActiveSessionContextOverview } from '../right-sidebar/quota/context-diagnostics-model'
import { buildLocalUsageReport } from '../right-sidebar/quota/quota-local-usage-model'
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

const GEMINI_AGENT: CocoAgentEntry = {
  id: 'gemini',
  name: 'Gemini',
  kind: 'cli',
  iconKind: 'gemini',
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

  it('uses dedicated Gemini quota metadata instead of fallback custom CLI copy', () => {
    const snap = resolveCocoAgentQuota(GEMINI_AGENT, emptyRateLimits(), NOW)
    expect(snap.shortBarText).toBe('官方命令行 / API')
    expect(snap.shortBarText).not.toContain('自定义 CLI')
    expect(snap.sourceLabel).toContain('Gemini')
    expect(snap.sourceLabel).not.toContain('自定义 CLI')
    expect(snap.canRefresh).toBe(false)
  })

  it('builds context chip cleanly across active usage, agy-dart savings, and clean empty state', () => {
    const emptyOverview = buildActiveSessionContextOverview([], NOW, { scope: 'global' })

    const cleanChip = buildComposerContextChip({ overview: emptyOverview, diagnostics: null })
    expect(cleanChip.label).toBe('上下文')
    expect(cleanChip.tone).toBe('ok')

    const dartChip = buildComposerContextChip({
      overview: emptyOverview,
      diagnostics: {
        collectedAt: NOW,
        scope: 'global',
        agyDartInstalled: true,
        savings: {
          rawBytes: 100_000,
          returnedBytes: 42_000,
          savedBytes: 58_000,
          savedTokens: 14_500,
          savingsPercent: 58,
          indexedChunks: 12,
          indexedSources: 3,
          interceptionsCount: 2
        },
        safety: null,
        storage: null
      }
    })
    expect(dartChip.label).toBe('上下文 · 省 58%')
    expect(dartChip.tone).toBe('ok')

    const busyOverview = buildActiveSessionContextOverview(
      [
        {
          agent: 'claude',
          model: 'claude-sonnet-4-6',
          totalTokens: 150_000,
          messageCount: 18,
          updatedAt: new Date(NOW - 30_000).toISOString(),
          modifiedAt: new Date(NOW - 30_000).toISOString()
        }
      ],
      NOW,
      { scope: 'global' }
    )
    const busyChip = buildComposerContextChip({ overview: busyOverview, diagnostics: null })
    expect(busyChip.label).toBe('上下文 75%')
    expect(busyChip.tone).toBe('danger')
  })

  it('summarizes agent tokens honestly for Antigravity and computes cache hit for Claude/Codex', () => {
    const emptyUsage = buildLocalUsageReport([], NOW)
    const agySummary = buildAgentTokenSummary({
      agentId: 'antigravity',
      vaultSessions: [],
      localUsage: emptyUsage,
      claudeSummary: { inputTokens: 20_000, outputTokens: 5_000, cacheReadTokens: 80_000 }
    })
    expect(agySummary.agentTokenText).toBe('暂无记录')
    expect(agySummary.cacheHitText).toBe('待统计')
    expect(agySummary.note).toContain('Antigravity 本地日志不含单次 Token 明细')
    expect(agySummary.localTotalTokens).toBe(25_000)

    const claudeSummary = buildAgentTokenSummary({
      agentId: 'claude',
      vaultSessions: [],
      localUsage: emptyUsage,
      claudeSummary: { inputTokens: 20_000, outputTokens: 5_000, cacheReadTokens: 80_000 }
    })
    expect(claudeSummary.agentTokenText).toBe('25.0K tok')
    expect(claudeSummary.cacheHitText).toBe('80%')
    expect(claudeSummary.note).toBeNull()
  })

  it('merges live native-chat context usage into overview and context chip', () => {
    const emptyOverview = buildActiveSessionContextOverview([], NOW, { scope: 'current' })
    const merged = mergeLiveContextIntoOverview(
      emptyOverview,
      {
        usedTokens: 64_000,
        windowTokens: 200_000,
        percentage: 32,
        estimated: false,
        rows: []
      },
      'Antigravity'
    )
    expect(merged.hasSession).toBe(true)
    expect(merged.tokensReported).toBe(true)
    expect(merged.usedTokens).toBe(64_000)
    expect(merged.windowTokens).toBe(200_000)
    expect(merged.usagePercent).toBe(32)
    expect(merged.level).toBe('warning')

    const chip = buildComposerContextChip({ overview: merged, diagnostics: null })
    expect(chip.label).toBe('上下文 32%')
    expect(chip.tone).toBe('warn')

    // Live context overrides over-window offline cumulative total while preserving cumulativeTokens
    const overWindowOffline = buildActiveSessionContextOverview(
      [
        {
          sessionId: 'codex-1',
          agent: 'codex',
          model: 'gpt-5.3-codex',
          totalTokens: 2_610_000,
          messageCount: 30,
          updatedAt: new Date(NOW - 20_000).toISOString(),
          modifiedAt: new Date(NOW - 20_000).toISOString()
        }
      ],
      NOW,
      {
        scope: 'current',
        activeConversation: {
          isChatTab: true,
          sessionIds: ['codex-1'],
          agent: 'codex',
          label: 'Codex'
        }
      }
    )
    expect(overWindowOffline.tokensReported).toBe(false)
    expect(overWindowOffline.cumulativeTokens).toBe(2_610_000)
    const fallbackChip = buildComposerContextChip({
      overview: overWindowOffline,
      diagnostics: null
    })
    expect(fallbackChip.label).toBe('上下文')
    expect(fallbackChip.tone).toBe('ok')

    const liveOverridden = mergeLiveContextIntoOverview(
      overWindowOffline,
      {
        usedTokens: 54_400,
        windowTokens: 272_000,
        percentage: 20,
        estimated: false,
        rows: []
      },
      'Codex'
    )
    expect(liveOverridden.tokensReported).toBe(true)
    expect(liveOverridden.usedTokens).toBe(54_400)
    expect(liveOverridden.usagePercent).toBe(20)
    expect(liveOverridden.level).toBe('normal')
    expect(liveOverridden.adviceText).toBeNull()
    expect(liveOverridden.cumulativeTokens).toBe(2_610_000)
  })

  it('matches only live structured agent-session tabs by id', () => {
    const matched = findStructuredTabById(
      {
        wt1: [
          {
            id: 'tab-term',
            entityId: 'term-1',
            worktreeId: 'wt1',
            groupId: 'g1',
            contentType: 'terminal',
            label: 'zsh',
            customLabel: null,
            color: null,
            sortOrder: 0,
            createdAt: NOW
          },
          {
            id: 'tab-chat',
            entityId: 'sess-1',
            worktreeId: 'wt1',
            groupId: 'g1',
            contentType: 'agent-session',
            agentSessionAgent: 'antigravity',
            label: 'hello',
            customLabel: null,
            color: null,
            sortOrder: 1,
            createdAt: NOW
          }
        ]
      },
      'tab-chat'
    )
    expect(matched?.entityId).toBe('sess-1')
    expect(matched?.agentSessionAgent).toBe('antigravity')
    expect(findStructuredTabById({ wt1: [] }, 'tab-missing')).toBeNull()
  })
})
