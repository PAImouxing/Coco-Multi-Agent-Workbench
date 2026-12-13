import type { Automation } from '../automations/automation-definition'
import type {
  AutomationRun,
  AutomationRunStatus,
  AutomationRunTrigger,
  AutomationRunUsage
} from '../automations/history/automation-run'
import { formatTimelineClock, formatTimelineDuration } from './pack-arc-lanes'
import type {
  TimelineFilterDef,
  TimelineGraph,
  TimelineNode,
  TimelineNodeKind,
  TimelineNodeState,
  TimelineTone
} from './timeline-types'

export type BuildAutomationTimelineGraphOptions = {
  agentLabel?: string
}

const BODY_MAX_LENGTH = 120

type AutomationStatusPresentation = {
  kind: TimelineNodeKind
  state: TimelineNodeState
  statusTone: TimelineTone
  isError: boolean
  titleSuffix: string
  zeroTokenSkipLabel?: string
}

const AUTOMATION_STATUS_MAP: Readonly<Record<AutomationRunStatus, AutomationStatusPresentation>> = {
  pending: {
    kind: 'auto-run',
    state: 'running',
    statusTone: 'wait',
    isError: false,
    titleSuffix: '等待执行'
  },
  dispatching: {
    kind: 'auto-run',
    state: 'running',
    statusTone: 'wait',
    isError: false,
    titleSuffix: '提交中'
  },
  dispatched: {
    kind: 'auto-run',
    state: 'running',
    statusTone: 'wait',
    isError: false,
    titleSuffix: '运行中'
  },
  dispatch_failed: {
    kind: 'auto-err',
    state: 'error',
    statusTone: 'err',
    isError: true,
    titleSuffix: '运行失败'
  },
  skipped_needs_interactive_auth: {
    kind: 'auto-skip',
    state: 'skipped',
    statusTone: 'warn',
    isError: true,
    titleSuffix: '需官方 API Key',
    zeroTokenSkipLabel: 'ToS 闸门拦截 · 0 tok'
  },
  skipped_precheck: {
    kind: 'auto-skip',
    state: 'skipped',
    statusTone: 'muted',
    isError: false,
    titleSuffix: '预检跳过',
    zeroTokenSkipLabel: '预检跳过 · 0 tok'
  },
  skipped_missed: {
    kind: 'auto-skip',
    state: 'skipped',
    statusTone: 'muted',
    isError: false,
    titleSuffix: '错过窗口跳过',
    zeroTokenSkipLabel: '错过窗口跳过 · 0 tok'
  },
  skipped_unavailable: {
    kind: 'auto-skip',
    state: 'skipped',
    statusTone: 'muted',
    isError: false,
    titleSuffix: '环境不可用跳过',
    zeroTokenSkipLabel: '环境不可用跳过 · 0 tok'
  },
  completed: {
    kind: 'auto-ok',
    state: 'done',
    statusTone: 'ok',
    isError: false,
    titleSuffix: '巡检完成'
  }
}

const TRIGGER_LABELS: Readonly<Record<AutomationRunTrigger, string>> = {
  scheduled: '定时触发',
  manual: '手动触发',
  event: '事件触发'
}

function formatUsageText(usage: AutomationRunUsage | null | undefined): string {
  if (usage?.status === 'known' && typeof usage.totalTokens === 'number') {
    if (usage.totalTokens >= 1000) {
      return `${(usage.totalTokens / 1000).toFixed(1)}K tok`
    }
    return `${usage.totalTokens} tok`
  }
  return usage?.unavailableMessage?.trim() || '—'
}

function extractFirstLineSummary(raw: string | null | undefined): string {
  if (!raw) {
    return ''
  }
  const firstNonEmpty = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  if (!firstNonEmpty) {
    return ''
  }
  if (firstNonEmpty.length <= BODY_MAX_LENGTH) {
    return firstNonEmpty
  }
  return `${firstNonEmpty.slice(0, BODY_MAX_LENGTH - 1)}…`
}

function resolveRunBody(run: AutomationRun): string {
  return (
    extractFirstLineSummary(run.outputSnapshot?.content) ||
    extractFirstLineSummary(run.error) ||
    extractFirstLineSummary(run.precheckResult?.stderr) ||
    '本次运行无输出正文。'
  )
}

function resolveRunDuration(run: AutomationRun): {
  durationText?: string
  durationEstimated?: boolean
} {
  const startAt = run.dispatchedAt ?? run.startedAt ?? run.createdAt
  if (
    run.outputSnapshot &&
    typeof run.outputSnapshot.capturedAt === 'number' &&
    typeof startAt === 'number' &&
    run.outputSnapshot.capturedAt > startAt
  ) {
    const formatted = formatTimelineDuration(run.outputSnapshot.capturedAt - startAt)
    if (formatted) {
      return { durationText: formatted, durationEstimated: true }
    }
  }
  if (run.precheckResult && run.precheckResult.durationMs > 0) {
    const formatted = formatTimelineDuration(run.precheckResult.durationMs)
    if (formatted) {
      return { durationText: `预检 ${formatted}`, durationEstimated: false }
    }
  }
  return {}
}

function buildAutomationFilterDefs(nodes: readonly TimelineNode[]): TimelineFilterDef[] {
  return [
    { key: 'all', label: '全部', count: nodes.length },
    {
      key: 'error',
      label: '异常',
      count: nodes.filter((node) => node.isError).length
    }
  ]
}

export function buildAutomationTimelineGraph(
  automation: Automation | null | undefined,
  runs: readonly AutomationRun[] | null | undefined,
  options?: BuildAutomationTimelineGraphOptions
): TimelineGraph {
  if (!automation || !runs || runs.length === 0) {
    return {
      dialect: 'automation',
      nodes: [],
      arcs: [],
      filterDefs: buildAutomationFilterDefs([])
    }
  }

  const agentName = options?.agentLabel?.trim() || automation.agentId || 'AI 代理'
  const nodes: TimelineNode[] = runs.map((run) => {
    const presentation = AUTOMATION_STATUS_MAP[run.status]
    const usageText = formatUsageText(run.usage)
    const { durationText, durationEstimated } = resolveRunDuration(run)
    const anchorId = `auto-run-${run.id}`
    const baseTitle = run.title?.trim() || automation.name?.trim() || '定时任务'
    const triggerLabel = TRIGGER_LABELS[run.trigger] ?? '定时触发'
    const timestamp = run.scheduledFor || run.startedAt || run.createdAt

    const statusText =
      presentation.zeroTokenSkipLabel ??
      (run.status === 'completed'
        ? `巡检完成 · ${usageText}`
        : usageText !== '—'
          ? `${presentation.titleSuffix} · ${usageText}`
          : presentation.titleSuffix)

    return {
      id: run.id,
      anchorId,
      kind: presentation.kind,
      track: 'trunk',
      title: `${baseTitle} · ${presentation.titleSuffix}`,
      subtitle: `${agentName} · ${triggerLabel}`,
      body: resolveRunBody(run),
      time: formatTimelineClock(timestamp) || '—',
      agent: automation.agentId || 'automation',
      state: presentation.state,
      statusText,
      statusTone: presentation.statusTone,
      isExchange: false,
      isError: presentation.isError,
      jumpLabel: run.chatSessionId ? '打开关联会话' : '定位该次报告',
      jumpTargetId: anchorId,
      createdAt: timestamp,
      durationText,
      durationEstimated
    }
  })

  return {
    dialect: 'automation',
    nodes,
    arcs: [],
    filterDefs: buildAutomationFilterDefs(nodes)
  }
}
