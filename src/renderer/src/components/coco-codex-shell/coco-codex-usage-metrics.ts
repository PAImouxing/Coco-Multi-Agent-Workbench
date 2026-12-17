import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { mapVaultAgentToCocoAgentId } from './coco-agent-migration'

export function sumVaultTokensForAgent(
  sessions: readonly AiVaultSession[],
  agentId: string
): number {
  let total = 0
  for (const s of sessions) {
    if (mapVaultAgentToCocoAgentId(s.agent) === agentId) {
      total +=
        typeof s.totalTokens === 'number' && Number.isFinite(s.totalTokens) ? s.totalTokens : 0
    }
  }
  return total
}

export function formatCompactTokens(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K`
  }
  return `${value}`
}

export function buildComposerUsageMetrics(params: {
  agentId: string
  vaultSessions: readonly AiVaultSession[]
  claudeSummary?: { inputTokens: number; outputTokens: number; cacheReadTokens: number } | null
  codexSummary?: { totalTokens: number; inputTokens: number; cachedInputTokens: number } | null
  shortBarText: string
}): { tokenLabel: string | null; limitLabel: string } {
  const { agentId, vaultSessions, claudeSummary, codexSummary, shortBarText } = params
  const vaultTotal = sumVaultTokensForAgent(vaultSessions, agentId)
  let totalTok = vaultTotal
  let cacheRateText = '本机统计'
  if (agentId === 'claude' && claudeSummary) {
    totalTok = Math.max(totalTok, claudeSummary.inputTokens + claudeSummary.outputTokens)
    const totalIn = claudeSummary.inputTokens + claudeSummary.cacheReadTokens
    if (totalIn > 0) {
      const hit = Math.round((claudeSummary.cacheReadTokens / totalIn) * 1000) / 10
      cacheRateText = `缓存 ${hit}%`
    }
  } else if (agentId === 'codex' && codexSummary) {
    totalTok = Math.max(totalTok, codexSummary.totalTokens)
    const totalIn = codexSummary.inputTokens + codexSummary.cachedInputTokens
    if (totalIn > 0) {
      const hit = Math.round((codexSummary.cachedInputTokens / totalIn) * 1000) / 10
      cacheRateText = `缓存 ${hit}%`
    }
  }
  return {
    tokenLabel: totalTok > 0 ? `${formatCompactTokens(totalTok)} tok · ${cacheRateText}` : null,
    limitLabel: shortBarText
  }
}
