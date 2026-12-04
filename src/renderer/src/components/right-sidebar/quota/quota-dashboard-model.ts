import type {
  ExtraUsageBalance,
  ProviderRateLimits,
  RateLimitBucket,
  RateLimitState,
  RateLimitWindow
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'

export type QuotaDisplayMode = 'used' | 'remaining'
export type QuotaTone = 'healthy' | 'warning' | 'critical'
export type QuotaCardStatus = 'ok' | 'fetching' | 'passive' | 'unavailable' | 'error'

export type QuotaMeterItem = {
  id: string
  label: string
  group?: string
  usedPercent: number
  remainingPercent: number
  displayPercent: number
  tone: QuotaTone
  resetLabel: string | null
}

export type QuotaProviderCardModel = {
  id: 'antigravity' | 'codex' | 'claude'
  name: string
  sourceBadge: string
  officialUsageUrl: string | null
  officialUsageLabel: string | null
  status: QuotaCardStatus
  statusLabel: string
  planType: string | null
  updatedAt: number
  meters: QuotaMeterItem[]
  extraUsageLabel: string | null
  hintText: string | null
}

export type QuotaSummaryModel = {
  activeCount: number
  totalCount: number
  peakUsedPercent: number | null
  peakTone: QuotaTone
  latestUpdatedAt: number
}

const CORE_PROVIDERS: readonly {
  id: QuotaProviderCardModel['id']
  name: string
  sourceBadge: string
  officialUsageUrl: string | null
  officialUsageLabel: string | null
  passiveOnly?: boolean
}[] = [
  {
    id: 'antigravity',
    name: 'Antigravity',
    sourceBadge: '官方 agy CLI',
    officialUsageUrl: null,
    officialUsageLabel: null
  },
  {
    id: 'codex',
    name: 'Codex',
    sourceBadge: '官方 Codex RPC',
    officialUsageUrl: 'https://chatgpt.com/codex/settings/usage',
    officialUsageLabel: '前往 ChatGPT 用量页'
  },
  {
    id: 'claude',
    name: 'Claude',
    sourceBadge: '官方会话回传',
    officialUsageUrl: 'https://claude.ai/settings/usage',
    officialUsageLabel: '前往 Claude 用量页',
    passiveOnly: true
  }
]

export function clampPercent(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0
}

export function getQuotaTone(usedPercent: number): QuotaTone {
  return usedPercent >= 85 ? 'critical' : usedPercent >= 60 ? 'warning' : 'healthy'
}

export function formatResetCountdown(
  resetsAt: number | null,
  resetDescription: string | null,
  nowMs: number = Date.now()
): string | null {
  if (typeof resetsAt === 'number' && Number.isFinite(resetsAt) && resetsAt > 0) {
    const diffMs = resetsAt - nowMs
    if (diffMs <= 60_000) {
      return '即将重置'
    }
    const totalMinutes = Math.ceil(diffMs / 60_000)
    const days = Math.floor(totalMinutes / (24 * 60))
    const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
    const minutes = totalMinutes % 60
    return days > 0
      ? hours > 0
        ? `${days} 天 ${hours} 小时后重置`
        : `${days} 天后重置`
      : hours > 0
        ? minutes > 0
          ? `${hours} 小时 ${minutes} 分后重置`
          : `${hours} 小时后重置`
        : `${minutes} 分钟后重置`
  }
  const fallback = resetDescription?.trim()
  return fallback || null
}

export function formatUpdatedAgo(updatedAt: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
    return '尚未刷新'
  }
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAt) / 1000))
  const diffMin = Math.floor(diffSec / 60)
  const diffHours = Math.floor(diffMin / 60)
  return diffSec < 45
    ? '刚刚更新'
    : diffMin < 60
      ? `${diffMin} 分钟前`
      : diffHours < 24
        ? `${diffHours} 小时前`
        : `${Math.floor(diffHours / 24)} 天前`
}

function windowDurationLabel(windowMinutes: number, fallback: string): string {
  return windowMinutes === 300
    ? '5 小时窗口'
    : windowMinutes === 10080
      ? '7 天窗口'
      : windowMinutes >= 40320
        ? '30 天窗口'
        : fallback
}

function toMeterItem(
  id: string,
  label: string,
  win: RateLimitWindow,
  displayMode: QuotaDisplayMode,
  nowMs: number,
  group?: string
): QuotaMeterItem {
  const usedPercent = clampPercent(win.usedPercent)
  const remainingPercent = clampPercent(100 - usedPercent)
  return {
    id,
    label,
    ...(group ? { group } : {}),
    usedPercent,
    remainingPercent,
    displayPercent: displayMode === 'used' ? usedPercent : remainingPercent,
    tone: getQuotaTone(usedPercent),
    resetLabel: formatResetCountdown(win.resetsAt, win.resetDescription, nowMs)
  }
}

function collectMeters(
  limits: ProviderRateLimits | null | undefined,
  displayMode: QuotaDisplayMode,
  nowMs: number
): QuotaMeterItem[] {
  if (!limits) {
    return []
  }
  const meters: QuotaMeterItem[] = []
  if (Array.isArray(limits.buckets) && limits.buckets.length > 0) {
    limits.buckets.forEach((bucket: RateLimitBucket, index: number) => {
      const label = bucket.group
        ? `${bucket.group} · ${bucket.name}`
        : bucket.windowName
          ? `${bucket.name} (${bucket.windowName})`
          : bucket.name
      meters.push(
        toMeterItem(
          `bucket-${index}-${bucket.name}`,
          label,
          bucket,
          displayMode,
          nowMs,
          bucket.group
        )
      )
    })
    return meters
  }
  if (limits.session) {
    meters.push(
      toMeterItem(
        'session',
        windowDurationLabel(limits.session.windowMinutes, '当前会话'),
        limits.session,
        displayMode,
        nowMs
      )
    )
  }
  if (limits.weekly) {
    meters.push(
      toMeterItem(
        'weekly',
        windowDurationLabel(limits.weekly.windowMinutes, '周额度'),
        limits.weekly,
        displayMode,
        nowMs
      )
    )
  }
  if (limits.fableWeekly) {
    meters.push(toMeterItem('fable-weekly', '周扩展额度', limits.fableWeekly, displayMode, nowMs))
  }
  if (limits.monthly) {
    meters.push(
      toMeterItem(
        'monthly',
        windowDurationLabel(limits.monthly.windowMinutes, '月额度'),
        limits.monthly,
        displayMode,
        nowMs
      )
    )
  }
  return meters
}

function formatExtraUsage(extra: ExtraUsageBalance | null | undefined): string | null {
  if (!extra || !extra.enabled) {
    return null
  }
  if (extra.unit === 'credits') {
    return extra.unlimited ? '额外积分：无限制' : `额外积分余额：${extra.balance}`
  }
  if (extra.spent !== null && extra.spendLimit !== null) {
    return `额外用量：${extra.spent.toFixed(2)} / ${extra.spendLimit.toFixed(2)} ${extra.currencyCode}`
  }
  if (extra.balance !== null) {
    return `额外余额：${extra.balance.toFixed(2)} ${extra.currencyCode}`
  }
  return null
}

function resolveCardStatus(
  limits: ProviderRateLimits | null | undefined,
  meters: QuotaMeterItem[],
  passiveOnly: boolean | undefined
): { status: QuotaCardStatus; statusLabel: string; hintText: string | null } {
  if (limits?.status === 'fetching') {
    return { status: 'fetching', statusLabel: '刷新中', hintText: null }
  }
  if (meters.length > 0 && limits?.status === 'ok') {
    return { status: 'ok', statusLabel: '正常', hintText: null }
  }
  if (passiveOnly) {
    return {
      status: 'passive',
      statusLabel: '被动观测',
      hintText:
        '为遵循官方条款，不主动抓取未公开接口；运行 Claude 会话时自动回传，或点击下方查看官方用量页。'
    }
  }
  if (limits?.status === 'error') {
    return {
      status: 'error',
      statusLabel: '未就绪',
      hintText: limits.error ?? '本机官方 CLI 未登录或暂不可用'
    }
  }
  return {
    status: 'unavailable',
    statusLabel: '待连接',
    hintText: '点击右上角刷新以通过本机官方 CLI / RPC 读取当前额度。'
  }
}

export function buildQuotaProviderCards(
  rateLimits: RateLimitState,
  displayMode: QuotaDisplayMode,
  nowMs: number = Date.now()
): QuotaProviderCardModel[] {
  return CORE_PROVIDERS.map((meta) => {
    const limits = rateLimits[meta.id]
    const meters = collectMeters(limits, displayMode, nowMs)
    const { status, statusLabel, hintText } = resolveCardStatus(limits, meters, meta.passiveOnly)
    return {
      id: meta.id,
      name: meta.name,
      sourceBadge: meta.sourceBadge,
      officialUsageUrl: meta.officialUsageUrl,
      officialUsageLabel: meta.officialUsageLabel,
      status,
      statusLabel,
      planType: limits?.planType ?? null,
      updatedAt: limits?.updatedAt ?? 0,
      meters,
      extraUsageLabel: formatExtraUsage(limits?.extraUsage),
      hintText
    }
  })
}

export function getQuotaSummary(cards: readonly QuotaProviderCardModel[]): QuotaSummaryModel {
  let activeCount = 0
  let peakUsedPercent: number | null = null
  let latestUpdatedAt = 0

  for (const card of cards) {
    if (card.updatedAt > latestUpdatedAt) {
      latestUpdatedAt = card.updatedAt
    }
    if (card.meters.length > 0) {
      activeCount += 1
      for (const meter of card.meters) {
        if (peakUsedPercent === null || meter.usedPercent > peakUsedPercent) {
          peakUsedPercent = meter.usedPercent
        }
      }
    }
  }

  return {
    activeCount,
    totalCount: cards.length,
    peakUsedPercent,
    peakTone: peakUsedPercent === null ? 'healthy' : getQuotaTone(peakUsedPercent),
    latestUpdatedAt
  }
}
