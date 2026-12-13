import { TASK_EVIDENCE_KIND_LABELS, sanitizeTaskSummaryText } from './task-center-sanitize'
import type {
  TaskAuditSourceRoute,
  TaskDerivedView,
  TaskEvidenceItem,
  TaskRecord
} from './task-center-types'

const AUDIT_EXTRA_SECRET_PATTERN =
  /(?:Authorization\s*:\s*(?:Basic|Bearer|Token|Digest)\s+[A-Za-z0-9._+/=-]+|(?:sk-|sk-ant-|ghp_|github_pat_|xoxb-|xoxp-|AIza)[A-Za-z0-9._-]{4,}|(?:Bearer|Basic)\s+[A-Za-z0-9._+/=-]{6,})/gi
const AUDIT_ABS_PATH_PATTERN =
  /(?:\\\\[^\s"'`\\]+\\[^\s"'`]+|[A-Za-z]:[\\/][^\s"'`]+|(?:\/Users\/|\/home\/|\/private\/|\/etc\/|\/var\/)[^\s"'`]+)/gi

function formatSafeAuditTimestamp(timestamp: number | null): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
    return '—'
  }
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? '—' : date.toISOString()
}

export function resolveTimelineSourceRoute(ev: TaskEvidenceItem): {
  sourceRoute?: TaskAuditSourceRoute
  sourceLabel?: string
} {
  const hasSession = Boolean(ev.sourceSessionId?.trim())
  if (ev.kind === 'chat' || ev.kind === 'link' || ev.kind === 'file') {
    return hasSession ? { sourceRoute: 'chat', sourceLabel: '跳回原对话' } : {}
  }
  if (ev.kind === 'flow') {
    return { sourceRoute: 'timeline-pipeline', sourceLabel: '查看工作流' }
  }
  if (ev.kind === 'review') {
    return { sourceRoute: 'cross-review', sourceLabel: '查看跨模型评审' }
  }
  if (ev.kind === 'repair') {
    if (ev.relatedReviewId?.trim()) {
      return { sourceRoute: 'cross-review', sourceLabel: '查看跨模型评审' }
    }
    if (hasSession) {
      return { sourceRoute: 'chat', sourceLabel: '跳回原对话' }
    }
    return {}
  }
  return {}
}

function redactAuditText(raw: string | null | undefined, maxLength = 300): string {
  const preCleaned = (raw ?? '')
    .replace(AUDIT_ABS_PATH_PATTERN, '[已脱敏路径]')
    .replace(AUDIT_EXTRA_SECRET_PATTERN, '[已脱敏]')
  return sanitizeTaskSummaryText(preCleaned, maxLength)
}

export function buildTaskRedactedAuditMarkdown(
  task: Pick<TaskRecord, 'title' | 'projectName' | 'branch'>,
  view: TaskDerivedView
): string {
  const safeTitle = redactAuditText(task.title, 120) || '未命名任务'
  const safeProject = redactAuditText(task.projectName, 80) || '未命名项目'
  const safeBranch = redactAuditText(task.branch, 80) || '—'
  const lines: string[] = [
    `# 任务复核清单：${safeTitle}`,
    '',
    `- 项目：${safeProject}`,
    `- 分支：${safeBranch}`,
    `- 派生状态：${view.statusLabel}`,
    `- 当前版本：${view.currentVersionLabel}`,
    '- 隐私护栏：本清单为只读脱敏导出，已剔除敏感路径、用户绝对路径与疑似凭据/令牌。',
    '',
    `## 证据记录（${view.items.length} 条）`
  ]

  if (view.items.length === 0) {
    lines.push('', '暂无证据记录。')
    return lines.join('\n')
  }

  for (let idx = 0; idx < view.items.length; idx += 1) {
    const item = view.items[idx]
    const statusBadge = item.stale
      ? '[已过期]'
      : item.kind === 'clock' || (item.kind === 'repair' && item.repairState === 'submitted')
        ? '[待验证]'
        : '[已记录]'
    const kindLabel = TASK_EVIDENCE_KIND_LABELS[item.kind]
    const timeLabel = formatSafeAuditTimestamp(item.createdAt)
    const safeItemTitle = redactAuditText(item.title, 160) || kindLabel
    const safeRefId = redactAuditText(item.refId, 80) || '—'
    const safeDetail = redactAuditText(item.detail, 240)

    lines.push(
      '',
      `${idx + 1}. ${statusBadge} ${safeItemTitle}（${kindLabel} · 版本 ${item.versionLabel} · 引用 ${safeRefId} · 时间 ${timeLabel}）`
    )
    if (safeDetail) {
      lines.push(`   - 说明：${safeDetail}`)
    }
    for (const summaryLine of item.summaryLines) {
      const safeLine = redactAuditText(summaryLine, 240)
      if (safeLine) {
        lines.push(`   - ${safeLine}`)
      }
    }
  }

  return lines.join('\n')
}
