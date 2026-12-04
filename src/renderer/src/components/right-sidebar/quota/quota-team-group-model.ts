import { normalizeComparablePath } from '../../../../../shared/orchestration/team-group-launch'
import type { LocalUsageSessionLike } from './quota-local-usage-model'

export type TeamGroupUsageTarget = {
  id: string
  name: string
  projectDir: string | null
}

export type TeamGroupAgentBreakdown = {
  agent: string
  tokens: number
  sharePercent: number
}

export type TeamGroupTokenUsageRow = {
  groupId: string
  groupName: string
  tokens: number
  sessions: number
  sharePercent: number
  topAgents: TeamGroupAgentBreakdown[]
}

export type ContextPressureLevel = 'normal' | 'warn' | 'critical'

export type ContextPressureEvaluation = {
  level: ContextPressureLevel
  percent: number
  label: string
  hint: string
}

const OTHER_GROUP_ID = '__other__'
const OTHER_GROUP_NAME = '其他独立项目'

function isPathInsideOrEqual(sessionPath: string, groupDir: string): boolean {
  const s = normalizeComparablePath(sessionPath)
  const g = normalizeComparablePath(groupDir)
  if (!s || !g) {
    return false
  }
  return s === g || s.startsWith(`${g}/`)
}

function matchSessionToGroup(
  session: LocalUsageSessionLike,
  boundGroups: readonly { id: string; name: string; projectDir: string; normLen: number }[]
): { id: string; name: string } {
  const candidatePaths = [
    ...(session.cwd ? [session.cwd] : []),
    ...(session.cwdAliases ?? [])
  ].filter(Boolean)

  for (const group of boundGroups) {
    if (candidatePaths.some((p) => isPathInsideOrEqual(p, group.projectDir))) {
      return { id: group.id, name: group.name }
    }
  }
  return { id: OTHER_GROUP_ID, name: OTHER_GROUP_NAME }
}

export function buildTeamGroupTokenUsageRows(
  sessions: readonly LocalUsageSessionLike[],
  groups: readonly TeamGroupUsageTarget[]
): TeamGroupTokenUsageRow[] {
  if (sessions.length === 0) {
    return []
  }

  const boundGroups = groups
    .filter((g): g is TeamGroupUsageTarget & { projectDir: string } =>
      Boolean(g.projectDir?.trim())
    )
    .map((g) => ({
      id: g.id,
      name: g.name,
      projectDir: g.projectDir.trim(),
      normLen: normalizeComparablePath(g.projectDir).length
    }))
    .sort((a, b) => b.normLen - a.normLen)

  const buckets = new Map<
    string,
    {
      groupId: string
      groupName: string
      tokens: number
      sessions: number
      byAgent: Map<string, number>
    }
  >()

  let grandTotalTokens = 0
  for (const session of sessions) {
    const matched = matchSessionToGroup(session, boundGroups)
    const tokens =
      typeof session.totalTokens === 'number' &&
      Number.isFinite(session.totalTokens) &&
      session.totalTokens > 0
        ? session.totalTokens
        : 0
    grandTotalTokens += tokens

    const existing = buckets.get(matched.id) ?? {
      groupId: matched.id,
      groupName: matched.name,
      tokens: 0,
      sessions: 0,
      byAgent: new Map<string, number>()
    }
    existing.tokens += tokens
    existing.sessions += 1
    const agentKey = session.agent || 'unknown'
    existing.byAgent.set(agentKey, (existing.byAgent.get(agentKey) ?? 0) + tokens)
    buckets.set(matched.id, existing)
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.tokens - a.tokens || b.sessions - a.sessions)
    .map((bucket) => {
      const topAgents = Array.from(bucket.byAgent.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([agent, tokens]) => ({
          agent,
          tokens,
          sharePercent: bucket.tokens > 0 ? Math.round((tokens / bucket.tokens) * 100) : 0
        }))
      return {
        groupId: bucket.groupId,
        groupName: bucket.groupName,
        tokens: bucket.tokens,
        sessions: bucket.sessions,
        sharePercent:
          grandTotalTokens > 0 ? Math.round((bucket.tokens / grandTotalTokens) * 100) : 0,
        topAgents
      }
    })
}

export function evaluateContextPressure(
  usageRatio: number | null | undefined
): ContextPressureEvaluation {
  if (typeof usageRatio !== 'number' || !Number.isFinite(usageRatio) || usageRatio <= 0) {
    return { level: 'normal', percent: 0, label: '0%', hint: '上下文空间充裕' }
  }
  const percent = Math.min(100, Math.round(usageRatio * 100))
  if (percent >= 90) {
    return {
      level: 'critical',
      percent,
      label: `${percent}%`,
      hint: `当前上下文已达 ${percent}%（高危），建议立即执行 /compact 压缩或新开会话。`
    }
  }
  if (percent >= 75) {
    return {
      level: 'warn',
      percent,
      label: `${percent}%`,
      hint: `当前上下文已达 ${percent}%，建议适时执行 /compact 保持高响应质量。`
    }
  }
  return {
    level: 'normal',
    percent,
    label: `${percent}%`,
    hint: `当前上下文占用 ${percent}%，状态健康。`
  }
}
