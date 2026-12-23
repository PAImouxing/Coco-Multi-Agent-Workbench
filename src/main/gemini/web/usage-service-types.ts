export type GeminiWebUsageSourcePath = '/usage' | 'settings_usage_limits' | 'rate_limit_banner'

export type FetchPath = '/usage' | 'settings_usage_limits'

export type RemoteStatus = 'ok' | 'limited' | 'text_only' | 'unavailable'

export type GeminiWebUsageTierItem = {
  label: string
  usedPercent: number | null
  remainingPercent: number | null
  resetsAt: number | null
  resetText: string | null
  detailText?: string
}

export type GeminiWebUsageSnapshot = {
  status: RemoteStatus | 'expired'
  accountKey: string
  fetchedAt: number
  sourcePath: GeminiWebUsageSourcePath
  summaryText?: string
  usedPercent: number | null
  remainingPercent: number | null
  resetsAt: number | null
  resetText: string | null
  items: GeminiWebUsageTierItem[]
  turnsSinceSync: number
  stale: boolean
  expired: boolean
  rateLimitBannerText?: string
}

export type GeminiWebUsageFetchResult = Partial<
  Pick<
    GeminiWebUsageSnapshot,
    | 'summaryText'
    | 'usedPercent'
    | 'remainingPercent'
    | 'resetsAt'
    | 'resetText'
    | 'items'
    | 'rateLimitBannerText'
  >
> & { status?: RemoteStatus; sourcePath: GeminiWebUsageSourcePath; accountHint?: string | null }

export type GeminiWebUsageFetcher = (context: {
  accountKey: string
  preferredPath: FetchPath | null
  trigger: 'auto' | 'swr' | 'manual'
  signal: AbortSignal
}) => Promise<GeminiWebUsageFetchResult | null>

export type GeminiWebUsageServiceOptions = {
  fetcher: GeminiWebUsageFetcher
  accountKey?: string
  now?: () => number
  normalTurnThreshold?: number
  autoAgeMs?: number
  autoCooldownMs?: number
  swrFreshMs?: number
  manualCooldownMs?: number
}

export type AccountState = {
  snapshot: GeminiWebUsageSnapshot | null
  turnsSinceSync: number
  lastAutoSyncAt: number | null
  lastManualSyncAt: number | null
  pendingAutoSync: boolean
  preferredPath: FetchPath | null
}

export function createEmptyAccountState(): AccountState {
  return {
    snapshot: null,
    turnsSinceSync: 0,
    lastAutoSyncAt: null,
    lastManualSyncAt: null,
    pendingAutoSync: false,
    preferredPath: null
  }
}

export function createRateLimitBannerFetchResult(
  input: { text: string; resetsAt?: number | null; resetText?: string | null },
  items: GeminiWebUsageTierItem[]
): GeminiWebUsageFetchResult {
  return {
    sourcePath: 'rate_limit_banner',
    status: 'limited',
    summaryText: input.text,
    rateLimitBannerText: input.text,
    resetsAt: input.resetsAt ?? null,
    resetText: input.resetText ?? null,
    items
  }
}

export function resolveAccountHintKey(
  rawHint: string | null | undefined,
  fallbackKey: string
): string {
  return typeof rawHint === 'string' && rawHint.trim() ? rawHint.trim() : fallbackKey
}

export function canAcceptUsageAccountHint(currentKey: string, rawHint?: string | null): boolean {
  const normalized = typeof rawHint === 'string' ? rawHint.trim() : ''
  return !normalized || currentKey === 'default' || currentKey === normalized
}

export type FetchTrigger = 'auto' | 'swr' | 'manual'

export type FetchOutcome = 'ok' | 'aborted' | 'error'

export type UsageListener = (snapshot: GeminiWebUsageSnapshot | null) => void

export type ManualRefreshResult =
  | { ok: true; snapshot: GeminiWebUsageSnapshot | null }
  | {
      ok: false
      reason: 'cooldown' | 'send_in_flight' | 'aborted' | 'error'
      cooldownRemainingMs?: number
      snapshot: GeminiWebUsageSnapshot | null
    }

export function invokeUsageFetcher(
  fetcher: GeminiWebUsageFetcher,
  context: Parameters<GeminiWebUsageFetcher>[0]
): Promise<GeminiWebUsageFetchResult | null> {
  // Wrap synchronous throws into rejected promises so callers share one failure path.
  return new Promise((resolve) => {
    resolve(fetcher(context))
  })
}

export const toPercent = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

export function projectSnapshot(
  snap: GeminiWebUsageSnapshot,
  turns: number,
  nowMs: number
): GeminiWebUsageSnapshot {
  const expired = snap.resetsAt !== null && nowMs >= snap.resetsAt
  return {
    ...snap,
    items: snap.items.map((item) => ({ ...item })),
    turnsSinceSync: turns,
    stale: expired || snap.stale,
    expired,
    status: expired ? 'expired' : snap.status
  }
}

export function resolveStatus(
  res: GeminiWebUsageFetchResult,
  used: number | null,
  remaining: number | null,
  items: GeminiWebUsageTierItem[]
): RemoteStatus {
  if (res.status && res.status !== 'ok') {
    return res.status
  }
  if (
    used !== null ||
    remaining !== null ||
    items.some((item) => item.usedPercent !== null || item.remainingPercent !== null)
  ) {
    return 'ok'
  }
  // Never fabricate numeric usage when remote omits percentages.
  return res.summaryText || res.resetText || items.length > 0 ? 'text_only' : 'unavailable'
}

export function buildUsageSnapshot(
  accountKey: string,
  res: GeminiWebUsageFetchResult,
  turnsSinceSync: number,
  nowMs: number
): GeminiWebUsageSnapshot {
  const items = (res.items ?? []).map((item) => ({
    ...item,
    usedPercent: toPercent(item.usedPercent),
    remainingPercent: toPercent(item.remainingPercent),
    resetsAt: item.resetsAt ?? null,
    resetText: item.resetText ?? null
  }))
  const usedPercent = toPercent(res.usedPercent)
  const remainingPercent = toPercent(res.remainingPercent)
  return {
    status: resolveStatus(res, usedPercent, remainingPercent, items),
    accountKey,
    fetchedAt: nowMs,
    sourcePath: res.sourcePath,
    usedPercent,
    remainingPercent,
    resetsAt: res.resetsAt ?? null,
    resetText: res.resetText ?? null,
    items,
    turnsSinceSync,
    stale: false,
    expired: false,
    ...(res.summaryText !== undefined ? { summaryText: res.summaryText } : {}),
    ...(res.rateLimitBannerText !== undefined
      ? { rateLimitBannerText: res.rateLimitBannerText }
      : {})
  }
}
