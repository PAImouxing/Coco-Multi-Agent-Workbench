import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type {
  ProviderRateLimits,
  RateLimitBucket,
  RateLimitState
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export type CocoAgentQuotaSnapshot = {
  sourceLabel: string
  primaryLabel: string
  primaryValue: string
  secondaryLabel: string
  secondaryValue: string
  shortBarText: string
  buckets: { name: string; remainText: string; resetText: string }[]
  complianceNote: string
  canRefresh: boolean
}

function toRemainText(usedPercent: number | undefined): string {
  if (typeof usedPercent !== 'number' || Number.isNaN(usedPercent)) {
    return '待读取'
  }
  const remain = Math.max(0, Math.min(100, Math.round((100 - usedPercent) * 10) / 10))
  return `剩余 ${remain}%`
}

function toShortPct(usedPercent: number | undefined): string {
  if (typeof usedPercent !== 'number' || Number.isNaN(usedPercent)) {
    return '--'
  }
  const remain = Math.max(0, Math.min(100, Math.round((100 - usedPercent) * 10) / 10))
  return `${remain}%`
}

function normalizeBuckets(buckets: readonly RateLimitBucket[] | undefined): {
  name: string
  remainText: string
  resetText: string
}[] {
  if (!buckets || buckets.length === 0) {
    return []
  }
  return buckets.slice(0, 4).map((b) => ({
    name: b.name,
    remainText: toRemainText(b.usedPercent),
    resetText: b.resetDescription || ''
  }))
}

export function resolveCocoAgentQuota(
  agent: CocoAgentEntry,
  rateLimits: RateLimitState
): CocoAgentQuotaSnapshot {
  if (agent.id === 'claude') {
    const data: ProviderRateLimits | null = rateLimits.claude
    return {
      sourceLabel: 'Claude Code（本机官方 CLI / 缓存）',
      primaryLabel: '5 小时用量上限',
      primaryValue: toRemainText(data?.session?.usedPercent),
      secondaryLabel: '每周限额',
      secondaryValue: toRemainText(data?.weekly?.usedPercent),
      shortBarText: `5h 剩 ${toShortPct(data?.session?.usedPercent)} · 周 剩 ${toShortPct(data?.weekly?.usedPercent)}`,
      buckets: normalizeBuckets(data?.buckets),
      complianceNote: '遵循 Anthropic 2026 ToS：仅读本机官方 CLI 状态，禁提取 OAuth 反代。',
      canRefresh: true
    }
  }

  if (agent.id === 'codex') {
    const data: ProviderRateLimits | null = rateLimits.codex
    const planTag = data?.planType ? ` (${data.planType.toUpperCase()})` : ''
    return {
      sourceLabel: `Codex${planTag}（本机官方 CLI / 缓存）`,
      primaryLabel: '5 小时用量上限',
      primaryValue: toRemainText(data?.session?.usedPercent),
      secondaryLabel: '每周限额',
      secondaryValue: toRemainText(data?.weekly?.usedPercent),
      shortBarText: `5h 剩 ${toShortPct(data?.session?.usedPercent)} · 周 剩 ${toShortPct(data?.weekly?.usedPercent)}`,
      buckets: normalizeBuckets(data?.buckets),
      complianceNote: '遵循 OpenAI 2026 ToS：按需读取本机 CLI 额度，不后台静默高频轮询。',
      canRefresh: true
    }
  }

  if (agent.id === 'antigravity') {
    const data: ProviderRateLimits | null = rateLimits.antigravity
    const buckets = normalizeBuckets(data?.buckets)
    const minRemainBucket =
      data?.buckets && data.buckets.length > 0
        ? data.buckets.reduce((worst, cur) => (cur.usedPercent > worst.usedPercent ? cur : worst))
        : null
    const primaryVal =
      typeof data?.session?.usedPercent === 'number'
        ? toRemainText(data.session.usedPercent)
        : minRemainBucket
          ? toRemainText(minRemainBucket.usedPercent)
          : '待读取'
    const secondaryVal =
      typeof data?.weekly?.usedPercent === 'number'
        ? toRemainText(data.weekly.usedPercent)
        : buckets.length > 0
          ? `${buckets.length} 个模型池在线`
          : '待读取'
    const shortPct =
      typeof data?.session?.usedPercent === 'number'
        ? toShortPct(data.session.usedPercent)
        : minRemainBucket
          ? toShortPct(minRemainBucket.usedPercent)
          : '--'
    return {
      sourceLabel: 'Antigravity（官方 agy CLI / 模型池）',
      primaryLabel: minRemainBucket ? `当前最低池（${minRemainBucket.name}）` : '当前窗口额度',
      primaryValue: primaryVal,
      secondaryLabel: '模型池状态',
      secondaryValue: secondaryVal,
      shortBarText: `最低池剩 ${shortPct} · ${buckets.length || 0} 池`,
      buckets,
      complianceNote: '遵循 Google 2026 ToS：仅走未修改 agy / 官方 API Key，严禁抽取 Token。',
      canRefresh: true
    }
  }

  if (agent.kind === 'web') {
    return {
      sourceLabel: `${agent.name}（内置浏览器人工访问）`,
      primaryLabel: '网页端额度',
      primaryValue: '请在页面查看',
      secondaryLabel: '防封合规',
      secondaryValue: '不抓取 Cookie',
      shortBarText: '网页端 · 人工访问',
      buckets: [],
      complianceNote: '严格遵守防封红线：仅通过内置浏览器人工交互，不截获登录态。',
      canRefresh: false
    }
  }

  return {
    sourceLabel: `${agent.name}（自定义 CLI）`,
    primaryLabel: '计费模式',
    primaryValue: '本机 CLI',
    secondaryLabel: '状态',
    secondaryValue: '无额外轮询开销',
    shortBarText: '自定义 CLI',
    buckets: [],
    complianceNote: '使用用户本机已安装的官方 CLI，无第三方反代风险。',
    canRefresh: false
  }
}

export function mapVaultAgentToCocoAgentId(vaultAgent: string): string {
  const lower = vaultAgent.toLowerCase()
  if (lower.includes('claude')) {
    return 'claude'
  }
  if (lower.includes('codex') || lower.includes('openai')) {
    return 'codex'
  }
  if (lower.includes('antigravity') || lower.includes('agy')) {
    return 'antigravity'
  }
  if (lower.includes('gemini')) {
    return 'gemini-web'
  }
  return 'claude'
}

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
}): { tokenLabel: string; limitLabel: string } {
  const { agentId, vaultSessions, claudeSummary, codexSummary, shortBarText } = params
  const vaultTotal = sumVaultTokensForAgent(vaultSessions, agentId)
  let totalTok = vaultTotal
  let cacheRateText = vaultTotal > 0 ? '本机实测' : '暂无历史统计'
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
    tokenLabel:
      totalTok > 0 ? `${formatCompactTokens(totalTok)} tok · ${cacheRateText}` : cacheRateText,
    limitLabel: shortBarText
  }
}
