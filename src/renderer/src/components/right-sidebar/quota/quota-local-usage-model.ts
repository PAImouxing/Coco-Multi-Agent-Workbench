import type { AiVaultSession } from '../../../../../shared/ai-vault/contracts/ai-vault-types'

export type LocalUsageSessionLike = Pick<
  AiVaultSession,
  'agent' | 'model' | 'totalTokens' | 'messageCount' | 'updatedAt' | 'modifiedAt'
> &
  Partial<Pick<AiVaultSession, 'id' | 'sessionId' | 'title' | 'cwd' | 'cwdAliases'>>

export type LocalDailyUsageBar = {
  dateKey: string
  shortLabel: string
  tokens: number
  sessions: number
  heightPercent: number
  isToday: boolean
}

export type LocalModelUsageRow = {
  id: string
  label: string
  agent: string
  tokens: number
  sessions: number
  sharePercent: number
}

export type LocalUsageReport = {
  todayTokens: number
  todaySessions: number
  sevenDayTokens: number
  sevenDaySessions: number
  totalTokens: number
  totalSessions: number
  dailyBars: LocalDailyUsageBar[]
  topModels: LocalModelUsageRow[]
}

const DAY_MS = 24 * 60 * 60_000

const AGENT_DISPLAY_NAMES: Record<string, string> = {
  antigravity: 'Antigravity',
  codex: 'Codex',
  claude: 'Claude',
  cursor: 'Cursor',
  gemini: 'Gemini',
  opencode: 'OpenCode',
  copilot: 'Copilot'
}

export function formatCompactTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) {
    return '0'
  }
  if (tokens < 1_000) {
    return String(Math.round(tokens))
  }
  if (tokens < 1_000_000) {
    const k = tokens / 1_000
    return `${k >= 100 ? Math.round(k) : Number(k.toFixed(1))}K`
  }
  if (tokens < 1_000_000_000) {
    const m = tokens / 1_000_000
    return `${m >= 100 ? Math.round(m) : Number(m.toFixed(2))}M`
  }
  return `${Number((tokens / 1_000_000_000).toFixed(2))}B`
}

function toLocalDateKey(ms: number): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function parseSessionTimestampMs(session: LocalUsageSessionLike): number | null {
  const raw = session.updatedAt || session.modifiedAt
  if (!raw) {
    return null
  }
  const parsed = Date.parse(raw)
  return Number.isFinite(parsed) ? parsed : null
}

function formatDayShortLabel(ms: number, daysAgo: number): string {
  if (daysAgo === 0) {
    return '今日'
  }
  if (daysAgo === 1) {
    return '昨日'
  }
  const d = new Date(ms)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function buildLocalUsageReport(
  sessions: readonly LocalUsageSessionLike[],
  nowMs: number = Date.now()
): LocalUsageReport {
  const todayStart = new Date(nowMs)
  todayStart.setHours(0, 0, 0, 0)
  const todayStartMs = todayStart.getTime()

  const dayBuckets = new Map<
    string,
    { shortLabel: string; tokens: number; sessions: number; isToday: boolean }
  >()
  const orderedKeys: string[] = []

  for (let daysAgo = 6; daysAgo >= 0; daysAgo -= 1) {
    const bucketMs = todayStartMs - daysAgo * DAY_MS
    const key = toLocalDateKey(bucketMs)
    orderedKeys.push(key)
    dayBuckets.set(key, {
      shortLabel: formatDayShortLabel(bucketMs, daysAgo),
      tokens: 0,
      sessions: 0,
      isToday: daysAgo === 0
    })
  }

  const todayKey = orderedKeys.at(-1) ?? ''
  let totalTokens = 0
  let totalSessions = 0
  let sevenDayTokens = 0
  let sevenDaySessions = 0

  const modelMap = new Map<
    string,
    { label: string; agent: string; tokens: number; sessions: number }
  >()

  for (const session of sessions) {
    const tokens =
      Number.isFinite(session.totalTokens) && session.totalTokens > 0 ? session.totalTokens : 0
    totalTokens += tokens
    totalSessions += 1

    const ts = parseSessionTimestampMs(session)
    if (ts !== null) {
      const key = toLocalDateKey(ts)
      const bucket = dayBuckets.get(key)
      if (bucket) {
        bucket.tokens += tokens
        bucket.sessions += 1
        sevenDayTokens += tokens
        sevenDaySessions += 1
      }
    }

    const agentLabel = AGENT_DISPLAY_NAMES[session.agent] ?? session.agent
    const modelName = session.model?.trim() || `${agentLabel} 默认`
    const modelId = `${session.agent}::${modelName}`
    const existing = modelMap.get(modelId)
    if (existing) {
      existing.tokens += tokens
      existing.sessions += 1
    } else {
      modelMap.set(modelId, {
        label: modelName,
        agent: agentLabel,
        tokens,
        sessions: 1
      })
    }
  }

  const todayBucket = dayBuckets.get(todayKey)
  const maxDayTokens = Math.max(0, ...orderedKeys.map((key) => dayBuckets.get(key)?.tokens ?? 0))
  const maxDaySessions = Math.max(
    0,
    ...orderedKeys.map((key) => dayBuckets.get(key)?.sessions ?? 0)
  )

  const dailyBars: LocalDailyUsageBar[] = orderedKeys.map((key) => {
    const bucket = dayBuckets.get(key)!
    let heightPercent = 0
    if (maxDayTokens > 0) {
      heightPercent =
        bucket.tokens > 0 ? Math.max(10, Math.round((bucket.tokens / maxDayTokens) * 100)) : 0
    } else if (maxDaySessions > 0) {
      heightPercent =
        bucket.sessions > 0 ? Math.max(10, Math.round((bucket.sessions / maxDaySessions) * 100)) : 0
    }
    return {
      dateKey: key,
      shortLabel: bucket.shortLabel,
      tokens: bucket.tokens,
      sessions: bucket.sessions,
      heightPercent,
      isToday: bucket.isToday
    }
  })

  const rankedModels = [...modelMap.entries()]
    .map(([id, entry]) => ({ id, ...entry }))
    .sort((a, b) => (b.tokens !== a.tokens ? b.tokens - a.tokens : b.sessions - a.sessions))
    .slice(0, 5)

  const denominator = totalTokens > 0 ? totalTokens : Math.max(1, totalSessions)
  const topModels: LocalModelUsageRow[] = rankedModels.map((item) => ({
    id: item.id,
    label: item.label,
    agent: item.agent,
    tokens: item.tokens,
    sessions: item.sessions,
    sharePercent: Math.max(
      1,
      Math.min(
        100,
        Math.round(((totalTokens > 0 ? item.tokens : item.sessions) / denominator) * 100)
      )
    )
  }))

  return {
    todayTokens: todayBucket?.tokens ?? 0,
    todaySessions: todayBucket?.sessions ?? 0,
    sevenDayTokens,
    sevenDaySessions,
    totalTokens,
    totalSessions,
    dailyBars,
    topModels
  }
}
