import type { ContextDiagnosticsSnapshot } from '../../../../../shared/agent-usage/rate-limits/context-diagnostics-types'
import { formatCompactTokens, type LocalUsageSessionLike } from './quota-local-usage-model'

export type ActiveSessionContextOverview = {
  hasSession: boolean
  sessionTitle: string
  agent: string
  model: string
  usedTokens: number
  windowTokens: number
  usagePercent: number
  level: 'normal' | 'warning' | 'critical'
  updatedAtMs: number | null
  cacheTtlTotalSec: number
  cacheTtlRemainSec: number
  cacheTtlPercent: number
  cacheState: 'warm' | 'expiring' | 'cold'
  adviceText: string | null
}

const DEFAULT_CACHE_TTL_SEC = 300

function inferWindowTokens(model: string, agent: string): number {
  const lower = `${model} ${agent}`.toLowerCase()
  if (lower.includes('gemini') || lower.includes('antigravity')) {
    return 512_000
  }
  if (lower.includes('codex') || lower.includes('gpt-5') || lower.includes('gpt-6')) {
    return 272_000
  }
  return 200_000
}

function parseTimestamp(value: string | null | undefined): number | null {
  if (!value) {
    return null
  }
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

export function buildActiveSessionContextOverview(
  sessions: readonly LocalUsageSessionLike[],
  nowMs = Date.now()
): ActiveSessionContextOverview {
  let latest: LocalUsageSessionLike | null = null
  let latestMs = -1

  for (const session of sessions) {
    const ts = parseTimestamp(session.updatedAt) ?? parseTimestamp(session.modifiedAt) ?? 0
    if (ts >= latestMs) {
      latestMs = ts
      latest = session
    }
  }

  if (!latest) {
    return {
      hasSession: false,
      sessionTitle: '暂无活跃会话',
      agent: '—',
      model: '—',
      usedTokens: 0,
      windowTokens: 200_000,
      usagePercent: 0,
      level: 'normal',
      updatedAtMs: null,
      cacheTtlTotalSec: DEFAULT_CACHE_TTL_SEC,
      cacheTtlRemainSec: 0,
      cacheTtlPercent: 0,
      cacheState: 'cold',
      adviceText: null
    }
  }

  const usedTokens =
    typeof latest.totalTokens === 'number' &&
    Number.isFinite(latest.totalTokens) &&
    latest.totalTokens > 0
      ? Math.round(latest.totalTokens)
      : 0
  const agent = latest.agent?.trim() || 'agent'
  const model = latest.model?.trim() || agent
  const windowTokens = inferWindowTokens(model, agent)
  const usagePercent = Math.min(100, Math.round((usedTokens / windowTokens) * 1000) / 10)
  const level: ActiveSessionContextOverview['level'] =
    usagePercent >= 70 ? 'critical' : usagePercent >= 30 ? 'warning' : 'normal'

  const updatedAtMs = latestMs > 0 ? latestMs : null
  const elapsedSec = updatedAtMs
    ? Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000))
    : DEFAULT_CACHE_TTL_SEC
  const cacheTtlRemainSec = Math.max(0, DEFAULT_CACHE_TTL_SEC - elapsedSec)
  const cacheTtlPercent = Math.round((cacheTtlRemainSec / DEFAULT_CACHE_TTL_SEC) * 100)
  const cacheState: ActiveSessionContextOverview['cacheState'] =
    cacheTtlRemainSec === 0 ? 'cold' : cacheTtlRemainSec <= 60 ? 'expiring' : 'warm'

  const adviceText =
    usedTokens >= 120_000 || usagePercent >= 30
      ? `省额提示：当前活跃会话已达 ${formatCompactTokens(usedTokens)}（${usagePercent}%），建议阶段收尾后复制「交接简报」换新对话，可大幅降低长上下文重传消耗。`
      : null

  return {
    hasSession: true,
    sessionTitle: `${agent} · ${model}`,
    agent,
    model,
    usedTokens,
    windowTokens,
    usagePercent,
    level,
    updatedAtMs,
    cacheTtlTotalSec: DEFAULT_CACHE_TTL_SEC,
    cacheTtlRemainSec,
    cacheTtlPercent,
    cacheState,
    adviceText
  }
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B'
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${Math.round(bytes)} B`
}

export function formatDurationShort(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '0 秒'
  }
  const totalSec = Math.round(ms / 1000)
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  if (min <= 0) {
    return `${sec} 秒`
  }
  return `${min} 分 ${sec} 秒`
}

export function buildHandoffBriefMarkdown(
  overview: ActiveSessionContextOverview,
  snapshot: ContextDiagnosticsSnapshot | null
): string {
  const lines = [
    '# Coco 对话交接简报',
    `- **最近活跃代理 / 模型**：${overview.agent} / ${overview.model}`,
    `- **当前上下文占用**：${formatCompactTokens(overview.usedTokens)} / ${formatCompactTokens(overview.windowTokens)}（${overview.usagePercent}%）`
  ]
  if (snapshot?.savings) {
    lines.push(
      `- **上下文护栏节省**：已挡冗余 ~${formatCompactTokens(snapshot.savings.savedTokens)} tokens（节省 ${snapshot.savings.savingsPercent}%）`
    )
  }
  lines.push(
    '- **下一步**：请基于当前项目最新提交与 `.project-memory/STATE_LOG.md` 继续推进未完成任务。'
  )
  return lines.join('\n')
}
