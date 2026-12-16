import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { mapVaultAgentToCocoAgentId } from './coco-agent-migration'
import type {
  ProviderRateLimits,
  RateLimitBucket,
  RateLimitState,
  RateLimitWindow
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export type CocoQuotaBucketItem = {
  name: string
  remainPercent: number | null
  remainText: string
  resetText: string
}

export type CocoAgentQuotaSnapshot = {
  sourceLabel: string
  primaryLabel: string
  primaryValue: string
  primaryRemainPercent: number | null
  primaryResetText: string
  secondaryLabel: string
  secondaryValue: string
  secondaryRemainPercent: number | null
  secondaryResetText: string
  shortBarText: string
  buckets: CocoQuotaBucketItem[]
  complianceNote: string
  canRefresh: boolean
}

function toRemainPercent(usedPercent: number | undefined): number | null {
  if (typeof usedPercent !== 'number' || Number.isNaN(usedPercent)) {
    return null
  }
  return Math.max(0, Math.min(100, Math.round((100 - usedPercent) * 10) / 10))
}

function toRemainText(usedPercent: number | undefined): string {
  const remain = toRemainPercent(usedPercent)
  if (remain === null) {
    return '待读取'
  }
  return `剩余 ${remain}%`
}

function toShortPct(usedPercent: number | undefined): string {
  const remain = toRemainPercent(usedPercent)
  if (remain === null) {
    return '--'
  }
  return `${remain}%`
}

export function formatQuotaResetText(
  window: Pick<RateLimitWindow, 'resetsAt' | 'resetDescription'> | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!window) {
    return ''
  }
  const desc = window.resetDescription?.trim()
  if (desc) {
    return desc
  }
  if (typeof window.resetsAt !== 'number' || !Number.isFinite(window.resetsAt)) {
    return ''
  }
  const diffMs = window.resetsAt - nowMs
  if (diffMs <= 0) {
    return '即将重置'
  }
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60_000))
  if (totalMinutes < 60) {
    return `${totalMinutes}m 后重置`
  }
  const totalHours = Math.floor(totalMinutes / 60)
  const remMinutes = totalMinutes % 60
  if (totalHours < 24) {
    return remMinutes > 0 ? `${totalHours}h ${remMinutes}m 后重置` : `${totalHours}h 后重置`
  }
  const days = Math.floor(totalHours / 24)
  const remHours = totalHours % 24
  return remHours > 0 ? `${days}d ${remHours}h 后重置` : `${days}d 后重置`
}

export function formatQuotaBucketName(rawName: string): string {
  return rawName
    .replace(/\s*·\s*Five Hour$/i, ' · 5h')
    .replace(/\s*·\s*Weekly$/i, ' · 周')
    .replace(/\s*·\s*Monthly$/i, ' · 月')
}

function normalizeBuckets(
  buckets: readonly RateLimitBucket[] | undefined,
  nowMs: number
): CocoQuotaBucketItem[] {
  if (!buckets || buckets.length === 0) {
    return []
  }
  return buckets.map((b) => ({
    name: formatQuotaBucketName(b.name),
    remainPercent: toRemainPercent(b.usedPercent),
    remainText: toRemainText(b.usedPercent),
    resetText: formatQuotaResetText(b, nowMs)
  }))
}

function buildWindowShortBarText(
  session: RateLimitWindow | null | undefined,
  weekly: RateLimitWindow | null | undefined,
  fallbackBucket: RateLimitBucket | null = null
): string {
  const hasSession = toRemainPercent(session?.usedPercent) !== null
  const hasWeekly = toRemainPercent(weekly?.usedPercent) !== null
  if (hasSession && hasWeekly) {
    return `5h 剩 ${toShortPct(session?.usedPercent)} · 周 剩 ${toShortPct(weekly?.usedPercent)}`
  }
  if (hasSession) {
    return `5h 剩 ${toShortPct(session?.usedPercent)}`
  }
  if (hasWeekly) {
    return `周 剩 ${toShortPct(weekly?.usedPercent)}`
  }
  if (fallbackBucket && toRemainPercent(fallbackBucket.usedPercent) !== null) {
    return `额度 剩 ${toShortPct(fallbackBucket.usedPercent)}`
  }
  return '5h 剩 -- · 周 剩 --'
}

export function resolveCocoAgentQuota(
  agent: CocoAgentEntry,
  rateLimits: RateLimitState,
  nowMs: number = Date.now()
): CocoAgentQuotaSnapshot {
  if (agent.id === 'claude') {
    const data: ProviderRateLimits | null = rateLimits.claude
    return {
      sourceLabel: 'Claude Code（本机官方 CLI / 缓存）',
      primaryLabel: '5 小时用量上限',
      primaryValue: toRemainText(data?.session?.usedPercent),
      primaryRemainPercent: toRemainPercent(data?.session?.usedPercent),
      primaryResetText: formatQuotaResetText(data?.session, nowMs),
      secondaryLabel: '每周限额',
      secondaryValue: toRemainText(data?.weekly?.usedPercent),
      secondaryRemainPercent: toRemainPercent(data?.weekly?.usedPercent),
      secondaryResetText: formatQuotaResetText(data?.weekly, nowMs),
      shortBarText: buildWindowShortBarText(data?.session, data?.weekly),
      buckets: normalizeBuckets(data?.buckets, nowMs),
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
      primaryRemainPercent: toRemainPercent(data?.session?.usedPercent),
      primaryResetText: formatQuotaResetText(data?.session, nowMs),
      secondaryLabel: '每周限额',
      secondaryValue: toRemainText(data?.weekly?.usedPercent),
      secondaryRemainPercent: toRemainPercent(data?.weekly?.usedPercent),
      secondaryResetText: formatQuotaResetText(data?.weekly, nowMs),
      shortBarText: buildWindowShortBarText(data?.session, data?.weekly),
      buckets: normalizeBuckets(data?.buckets, nowMs),
      complianceNote: '遵循 OpenAI 2026 ToS：按需读取本机 CLI 额度，不后台静默高频轮询。',
      canRefresh: true
    }
  }

  if (agent.id === 'antigravity') {
    const data: ProviderRateLimits | null = rateLimits.antigravity
    const buckets = normalizeBuckets(data?.buckets, nowMs)
    const minRemainBucket =
      data?.buckets && data.buckets.length > 0
        ? data.buckets.reduce((worst, cur) => (cur.usedPercent > worst.usedPercent ? cur : worst))
        : null
    const hasSession = toRemainPercent(data?.session?.usedPercent) !== null
    const hasWeekly = toRemainPercent(data?.weekly?.usedPercent) !== null
    const primarySource = hasSession ? data?.session : minRemainBucket
    return {
      sourceLabel: 'Antigravity（官方 agy CLI / 模型池）',
      primaryLabel: hasSession ? '5 小时用量上限' : '当前可用额度',
      primaryValue: toRemainText(primarySource?.usedPercent),
      primaryRemainPercent: toRemainPercent(primarySource?.usedPercent),
      primaryResetText: formatQuotaResetText(primarySource, nowMs),
      secondaryLabel: hasWeekly ? '每周限额' : '模型池状态',
      secondaryValue: hasWeekly
        ? toRemainText(data?.weekly?.usedPercent)
        : buckets.length > 0
          ? `${buckets.length} 个模型池在线`
          : '待读取',
      secondaryRemainPercent: hasWeekly ? toRemainPercent(data?.weekly?.usedPercent) : null,
      secondaryResetText: hasWeekly ? formatQuotaResetText(data?.weekly, nowMs) : '',
      shortBarText: buildWindowShortBarText(data?.session, data?.weekly, minRemainBucket),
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
      primaryRemainPercent: null,
      primaryResetText: '',
      secondaryLabel: '防封合规',
      secondaryValue: '不抓取 Cookie',
      secondaryRemainPercent: null,
      secondaryResetText: '',
      shortBarText: '网页端 · 人工访问',
      buckets: [],
      complianceNote: '严格遵守防封红线：仅通过内置浏览器人工交互，不截获登录态。',
      canRefresh: false
    }
  }

  if (agent.kind === 'api') {
    return {
      sourceLabel: `${agent.name}（官方 / 中转站 API 直连）`,
      primaryLabel: '计费模式',
      primaryValue: '按量计费',
      primaryRemainPercent: null,
      primaryResetText: '',
      secondaryLabel: '轮询策略',
      secondaryValue: '零后台轮询',
      secondaryRemainPercent: null,
      secondaryResetText: '',
      shortBarText: 'API · 按量计费',
      buckets: [],
      complianceNote: '通过本地加密存储的 API 令牌直连上游接口，仅在发送或手动检测模型时发起请求。',
      canRefresh: false
    }
  }

  return {
    sourceLabel: `${agent.name}（自定义 CLI）`,
    primaryLabel: '计费模式',
    primaryValue: '本机 CLI',
    primaryRemainPercent: null,
    primaryResetText: '',
    secondaryLabel: '状态',
    secondaryValue: '无额外轮询开销',
    secondaryRemainPercent: null,
    secondaryResetText: '',
    shortBarText: '自定义 CLI',
    buckets: [],
    complianceNote: '使用用户本机已安装的官方 CLI，无第三方反代风险。',
    canRefresh: false
  }
}

export { mapVaultAgentToCocoAgentId }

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
