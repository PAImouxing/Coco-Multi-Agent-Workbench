import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { ContextDiagnosticsSnapshot } from '../../../../shared/agent-usage/rate-limits/context-diagnostics-types'
import type { NativeChatContextUsageSummary } from '../../../../shared/native-chat/native-chat-context-usage-summary'
import type { ActiveSessionContextOverview } from '../right-sidebar/quota/context-diagnostics-model'
import type { LocalUsageReport } from '../right-sidebar/quota/quota-local-usage-model'
import { formatCompactTokens, sumVaultTokensForAgent } from './coco-codex-quota-helper'

export type CocoQuotaTone = 'ok' | 'warn' | 'danger'

export type CocoComposerContextChip = {
  label: string
  tone: CocoQuotaTone
  tooltip: string
}

export type CocoAgentTokenSummary = {
  agentTotalTokens: number
  agentTokenText: string
  cacheHitPercent: number | null
  cacheHitText: string
  note: string | null
  localTodayTokens: number
  localSevenDayTokens: number
  localTotalTokens: number
  localSessionCount: number
}

export function mergeLiveContextIntoOverview(
  overview: ActiveSessionContextOverview,
  liveUsage: NativeChatContextUsageSummary | null | undefined,
  agentLabel: string,
  localMessageCount = 0
): ActiveSessionContextOverview {
  const normalizedLocalCount =
    Number.isFinite(localMessageCount) && localMessageCount > 0 ? Math.floor(localMessageCount) : 0
  const baseOverview: ActiveSessionContextOverview =
    normalizedLocalCount > overview.messageCount
      ? {
          ...overview,
          hasSession: true,
          messageCount: normalizedLocalCount
        }
      : overview
  if (!liveUsage || liveUsage.windowTokens <= 0) {
    return baseOverview
  }
  const usagePercent = Math.min(100, Math.round(liveUsage.percentage * 10) / 10)
  const level: ActiveSessionContextOverview['level'] =
    usagePercent >= 70 ? 'critical' : usagePercent >= 30 ? 'warning' : 'normal'
  const adviceText =
    liveUsage.usedTokens >= 120_000 || usagePercent >= 30
      ? `省额提示：当前对话上下文已达 ${formatCompactTokens(liveUsage.usedTokens)}（${usagePercent}%），建议阶段收尾后复制「交接简报」换新对话。`
      : null
  return {
    ...baseOverview,
    hasSession: true,
    tokensReported: true,
    sessionTitle: baseOverview.hasSession ? baseOverview.sessionTitle : `${agentLabel} · 当前对话`,
    usedTokens: liveUsage.usedTokens,
    windowTokens: liveUsage.windowTokens,
    usagePercent,
    level,
    adviceText
  }
}

function formatChipTokens(value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? value : 0
  if (safe >= 1_000_000) {
    const scaled = (safe / 1_000_000).toFixed(1).replace(/\.0$/, '')
    return `${scaled}m`
  }
  if (safe >= 1_000) {
    const scaled = (safe / 1_000).toFixed(1).replace(/\.0$/, '')
    return `${scaled}k`
  }
  return String(Math.round(safe))
}

export function buildComposerContextChip(params: {
  overview: ActiveSessionContextOverview
  diagnostics: ContextDiagnosticsSnapshot | null
}): CocoComposerContextChip {
  const { overview, diagnostics } = params
  const windowTokens = overview.windowTokens > 0 ? overview.windowTokens : 200_000
  if (overview.tokensReported) {
    const tone: CocoQuotaTone =
      overview.level === 'critical' ? 'danger' : overview.level === 'warning' ? 'warn' : 'ok'
    return {
      label: `上下文 ${overview.usagePercent}% · ${formatChipTokens(overview.usedTokens)}/${formatChipTokens(windowTokens)}`,
      tone,
      tooltip: `当前对话上下文 ${formatCompactTokens(overview.usedTokens)} / ${formatCompactTokens(overview.windowTokens)}（${overview.usagePercent}%），点击查看当前对话上下文诊断`
    }
  }
  const savings = diagnostics?.agyDartInstalled ? diagnostics.savings : null
  if (savings && savings.sessionMatched !== false && savings.savingsPercent > 0) {
    return {
      label: `上下文 · 省 ${savings.savingsPercent}%`,
      tone: 'ok',
      tooltip: `本对话上下文已节省 ${savings.savingsPercent}%（约 ${formatCompactTokens(savings.savedTokens)} tok），点击查看详情与护栏`
    }
  }
  if (overview.messageCount > 0 || overview.cumulativeTokens > 0) {
    return {
      label: '上下文',
      tone: 'ok',
      tooltip: '查看当前对话上下文占用、缓存 TTL 与护栏'
    }
  }
  return {
    label: `上下文 0% · 0/${formatChipTokens(windowTokens)}`,
    tone: 'ok',
    tooltip: `当前对话尚未开始（0 / ${formatChipTokens(windowTokens)}），点击查看上下文诊断、缓存 TTL 与护栏`
  }
}

export function buildAgentTokenSummary(params: {
  agentId: string
  vaultSessions: readonly AiVaultSession[]
  localUsage: LocalUsageReport
  claudeSummary?: { inputTokens: number; outputTokens: number; cacheReadTokens: number } | null
  codexSummary?: { totalTokens: number; inputTokens: number; cachedInputTokens: number } | null
}): CocoAgentTokenSummary {
  const { agentId, vaultSessions, localUsage, claudeSummary, codexSummary } = params
  const vaultTotal = sumVaultTokensForAgent(vaultSessions, agentId)
  let agentTotalTokens = vaultTotal
  let cacheHitPercent: number | null = null
  let note: string | null = null

  if (agentId === 'claude' && claudeSummary) {
    agentTotalTokens = Math.max(
      agentTotalTokens,
      claudeSummary.inputTokens + claudeSummary.outputTokens
    )
    const totalIn = claudeSummary.inputTokens + claudeSummary.cacheReadTokens
    if (totalIn > 0) {
      cacheHitPercent = Math.round((claudeSummary.cacheReadTokens / totalIn) * 1000) / 10
    }
  } else if (agentId === 'codex' && codexSummary) {
    agentTotalTokens = Math.max(agentTotalTokens, codexSummary.totalTokens)
    const totalIn = codexSummary.inputTokens + codexSummary.cachedInputTokens
    if (totalIn > 0) {
      cacheHitPercent = Math.round((codexSummary.cachedInputTokens / totalIn) * 1000) / 10
    }
  } else if (agentId === 'antigravity' && agentTotalTokens === 0) {
    note = 'Antigravity 本地日志不含单次 Token 明细；发起对话或切换 Claude/Codex 后可查看统计。'
  }

  const extraClaude = claudeSummary ? claudeSummary.inputTokens + claudeSummary.outputTokens : 0
  const extraCodex = codexSummary ? codexSummary.totalTokens : 0
  const localTotalTokens = Math.max(localUsage.totalTokens, extraClaude + extraCodex)

  return {
    agentTotalTokens,
    agentTokenText:
      agentTotalTokens > 0 ? `${formatCompactTokens(agentTotalTokens)} tok` : '暂无记录',
    cacheHitPercent,
    cacheHitText: cacheHitPercent !== null ? `${cacheHitPercent}%` : '待统计',
    note,
    localTodayTokens: localUsage.todayTokens,
    localSevenDayTokens: localUsage.sevenDayTokens,
    localTotalTokens,
    localSessionCount: localUsage.totalSessions
  }
}
