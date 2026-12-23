import type { CocoAgentEntry } from './coco-codex-shell-types'
import type { CocoAgentQuotaSnapshot, CocoQuotaBucketItem } from './coco-codex-quota-helper'

export type CocoGeminiOfficialUsageStatus =
  | 'ok'
  | 'limited'
  | 'text_only'
  | 'unavailable'
  | 'expired'

export type CocoGeminiOfficialUsageTierItem = {
  label: string
  usedPercent: number | null
  remainingPercent: number | null
  resetsAt: number | null
  resetText: string | null
  detailText?: string
}

export type CocoGeminiOfficialUsageSnapshot = {
  status: CocoGeminiOfficialUsageStatus
  fetchedAt: number
  summaryText?: string
  usedPercent: number | null
  remainingPercent: number | null
  resetsAt: number | null
  resetText: string | null
  items: CocoGeminiOfficialUsageTierItem[]
  turnsSinceSync: number
  stale: boolean
}

const GEMINI_OFFICIAL_COMPLIANCE_NOTE =
  '遵循 Google 2026 ToS：事件驱动低频同步官方额度，零空转轮询，不提取订阅 Cookie/Token。'

function toValidPercent(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10))
}

function resolveRemainPercent(
  remainingPercent: number | null | undefined,
  usedPercent: number | null | undefined
): number | null {
  const remain = toValidPercent(remainingPercent)
  if (remain !== null) {
    return remain
  }
  const used = toValidPercent(usedPercent)
  if (used !== null) {
    return Math.max(0, Math.min(100, Math.round((100 - used) * 10) / 10))
  }
  return null
}

function formatLocalTimeHm(tsMs: number): string {
  if (!Number.isFinite(tsMs) || tsMs <= 0) {
    return '--:--'
  }
  const date = new Date(tsMs)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function formatSyncMeta(fetchedAt: number, turnsSinceSync: number): string {
  const turns =
    typeof turnsSinceSync === 'number' && Number.isFinite(turnsSinceSync) && turnsSinceSync >= 0
      ? Math.floor(turnsSinceSync)
      : 0
  return `${formatLocalTimeHm(fetchedAt)} 同步 · 此后新聊 ${turns} 轮`
}

function formatOfficialResetText(
  resetText: string | null | undefined,
  resetsAt: number | null | undefined,
  nowMs: number
): string {
  const trimmed = resetText?.trim()
  if (trimmed) {
    return trimmed
  }
  if (typeof resetsAt !== 'number' || !Number.isFinite(resetsAt)) {
    return ''
  }
  const diffMs = resetsAt - nowMs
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

function resolveOfficialSourceLabel(agent: CocoAgentEntry): string {
  if (agent.id === 'gemini-web') {
    return 'Gemini 网页端（官方额度）'
  }
  if (agent.id === 'gemini-desktop') {
    return 'Gemini 桌面端（官方额度）'
  }
  return `${agent.name}（官方额度）`
}

function normalizeOfficialBuckets(
  items: readonly CocoGeminiOfficialUsageTierItem[] | undefined,
  nowMs: number
): CocoQuotaBucketItem[] {
  if (!items || items.length === 0) {
    return []
  }
  return items.map((item) => {
    const remainPercent = resolveRemainPercent(item.remainingPercent, item.usedPercent)
    const formattedReset = formatOfficialResetText(item.resetText, item.resetsAt, nowMs)
    const detail = item.detailText?.trim() ?? ''
    const remainText =
      remainPercent !== null ? `剩余 ${remainPercent}%` : detail || formattedReset || '暂无官方数值'
    return {
      name: item.label,
      remainPercent,
      remainText,
      resetText: formattedReset
    }
  })
}

export function resolveGeminiOfficialQuota(
  agent: CocoAgentEntry,
  snapshot: CocoGeminiOfficialUsageSnapshot | null | undefined,
  nowMs: number = Date.now()
): CocoAgentQuotaSnapshot {
  const sourceLabel = resolveOfficialSourceLabel(agent)

  if (!snapshot || snapshot.status === 'unavailable') {
    return {
      sourceLabel,
      primaryLabel: '官方额度状态',
      primaryValue: '暂无法读取官方额度',
      primaryRemainPercent: null,
      primaryResetText: snapshot?.summaryText?.trim() ?? '',
      secondaryLabel: '同步状态',
      secondaryValue: snapshot
        ? formatSyncMeta(snapshot.fetchedAt, snapshot.turnsSinceSync)
        : '等待官方页面同步',
      secondaryRemainPercent: null,
      secondaryResetText: '',
      shortBarText: '暂无法读取官方额度',
      buckets: [],
      complianceNote: GEMINI_OFFICIAL_COMPLIANCE_NOTE,
      canRefresh: true
    }
  }

  const syncMeta = formatSyncMeta(snapshot.fetchedAt, snapshot.turnsSinceSync)
  const resetText = formatOfficialResetText(snapshot.resetText, snapshot.resetsAt, nowMs)

  if (snapshot.status === 'expired') {
    return {
      sourceLabel,
      primaryLabel: '官方额度状态',
      primaryValue: '官方重置已到 · 待刷新',
      primaryRemainPercent: null,
      primaryResetText: snapshot.summaryText?.trim() || resetText || '点击刷新获取最新官方额度',
      secondaryLabel: '上次同步',
      secondaryValue: syncMeta,
      secondaryRemainPercent: null,
      secondaryResetText: '',
      shortBarText: '重置已到 · 待刷新',
      buckets: [],
      complianceNote: GEMINI_OFFICIAL_COMPLIANCE_NOTE,
      canRefresh: true
    }
  }

  if (snapshot.status === 'text_only') {
    const summary = snapshot.summaryText?.trim() ?? ''
    const primaryText = summary || resetText || '官方仅提供文字说明'
    return {
      sourceLabel,
      primaryLabel: '官方额度说明',
      primaryValue: primaryText,
      primaryRemainPercent: null,
      primaryResetText: summary ? resetText : '',
      secondaryLabel: '同步记录',
      secondaryValue: syncMeta,
      secondaryRemainPercent: null,
      secondaryResetText: snapshot.stale ? '数据较旧，可按需刷新' : '',
      shortBarText: primaryText,
      buckets: normalizeOfficialBuckets(snapshot.items, nowMs),
      complianceNote: GEMINI_OFFICIAL_COMPLIANCE_NOTE,
      canRefresh: true
    }
  }

  const isLimited = snapshot.status === 'limited'
  const primaryRemainPercent = resolveRemainPercent(snapshot.remainingPercent, snapshot.usedPercent)
  const summary = snapshot.summaryText?.trim() ?? ''
  const primaryValue = isLimited
    ? primaryRemainPercent !== null
      ? `已达官方限流（剩余 ${primaryRemainPercent}%）`
      : '已达官方限流'
    : primaryRemainPercent !== null
      ? `剩余 ${primaryRemainPercent}%`
      : summary || '官方额度正常'

  const shortBarText = isLimited
    ? '已达官方限流'
    : primaryRemainPercent !== null
      ? `官方额度 剩 ${primaryRemainPercent}%`
      : summary || '官方额度正常'

  const secondaryResetText = snapshot.stale
    ? '数据较旧，可按需刷新'
    : summary && primaryRemainPercent !== null
      ? summary
      : ''

  return {
    sourceLabel,
    primaryLabel: isLimited ? '官方限流状态' : '官方可用额度',
    primaryValue,
    primaryRemainPercent,
    primaryResetText: resetText,
    secondaryLabel: '同步记录',
    secondaryValue: syncMeta,
    secondaryRemainPercent: null,
    secondaryResetText,
    shortBarText,
    buckets: normalizeOfficialBuckets(snapshot.items, nowMs),
    complianceNote: GEMINI_OFFICIAL_COMPLIANCE_NOTE,
    canRefresh: true
  }
}
