import { TASK_EVIDENCE_KIND_LABELS } from '../task-center/task-center-sanitize'
import type {
  TaskDerivedView,
  TaskRecord,
  TaskTimelineGlyphKind,
  TaskTimelineViewItem
} from '../task-center/task-center-types'
import { formatTimelineClock, packArcLanes } from './pack-arc-lanes'
import type {
  TimelineArc,
  TimelineFilterDef,
  TimelineGraph,
  TimelineNode,
  TimelineNodeKind,
  TimelineNodeState,
  TimelineTone
} from './timeline-types'

const AUDIT_NODE_KIND_BY_EVIDENCE: Record<TaskTimelineGlyphKind, TimelineNodeKind> = {
  chat: 'audit-chat',
  flow: 'audit-flow',
  file: 'audit-file',
  review: 'audit-review',
  repair: 'audit-repair',
  verify: 'audit-verify',
  clock: 'audit-clock',
  link: 'audit-link'
}

function buildTaskAuditFilterDefs(nodes: readonly TimelineNode[]): TimelineFilterDef[] {
  return [
    { key: 'all', label: '全部', count: nodes.length },
    {
      key: 'exchange',
      label: '评审/验证',
      count: nodes.filter((node) => node.isExchange).length
    },
    {
      key: 'error',
      label: '风险/过期',
      count: nodes.filter((node) => node.isError).length,
      isErr: true
    }
  ]
}

function resolveAuditAgent(item: TaskTimelineViewItem): string {
  const haystack = `${item.detail} ${item.summaryLines.join(' ')}`
  if (/claude/i.test(haystack)) {
    return 'Claude Code'
  }
  if (/codex/i.test(haystack)) {
    return 'Codex'
  }
  if (/gemini|antigravity/i.test(haystack)) {
    return 'Antigravity'
  }
  if (item.kind === 'verify' || item.kind === 'flow') {
    return '门禁'
  }
  return 'Coco'
}

function matchesRelatedReview(repair: TaskTimelineViewItem, review: TaskTimelineViewItem): boolean {
  if (!repair.relatedReviewId) {
    return true
  }
  return (
    repair.relatedReviewId === review.refId ||
    repair.relatedReviewId === review.id ||
    `review:${repair.relatedReviewId}` === review.id
  )
}

export function buildTaskAuditTimelineGraph(
  task: Pick<TaskRecord, 'id' | 'title'> | null | undefined,
  view: TaskDerivedView | null | undefined
): TimelineGraph {
  if (!task || !view || view.items.length === 0) {
    return {
      dialect: 'task-audit',
      nodes: [],
      arcs: [],
      filterDefs: buildTaskAuditFilterDefs([])
    }
  }

  const items = view.items
  const nodes: TimelineNode[] = items.map((item, idx) => {
    const isStale = Boolean(item.stale)
    const isClock = item.kind === 'clock'
    const isSubmittedOnly = item.kind === 'repair' && item.repairState === 'submitted'
    const isReviewIssue =
      item.kind === 'review' && Boolean(item.reviewVerdict) && item.reviewVerdict !== 'pass'

    const state: TimelineNodeState =
      isStale || isReviewIssue ? 'error' : isClock || isSubmittedOnly ? 'waiting' : 'done'

    const statusTone: TimelineTone =
      isStale || isReviewIssue
        ? 'err'
        : isClock || isSubmittedOnly
          ? 'warn'
          : item.kind === 'verify'
            ? 'ok'
            : item.kind === 'file'
              ? 'alt'
              : 'muted'

    const label = TASK_EVIDENCE_KIND_LABELS[item.kind]
    let statusText: string
    if (isStale) {
      statusText = `已过期 · 原对应 ${item.versionLabel}`
    } else if (isClock) {
      statusText = '缺少验证证据 · 不判完成'
    } else if (isSubmittedOnly) {
      statusText = '已提交修补 · 等待回执'
    } else if (isReviewIssue) {
      statusText = '发现阻断项 · 待修补'
    } else if (item.kind === 'verify') {
      statusText = `检查通过 · ${item.versionLabel}`
    } else {
      statusText =
        item.versionLabel && item.versionLabel !== '—' ? `${label} · ${item.versionLabel}` : label
    }

    const isExchange =
      item.kind === 'review' ||
      item.kind === 'repair' ||
      item.kind === 'verify' ||
      item.kind === 'clock'
    const isError = Boolean(isStale || isReviewIssue || isClock || isSubmittedOnly)
    const anchorId = `ct-row-${idx}`
    const formattedTime = item.createdAt ? formatTimelineClock(item.createdAt) : ''

    return {
      id: `ta-${task.id}-${idx}`,
      anchorId,
      kind: AUDIT_NODE_KIND_BY_EVIDENCE[item.kind],
      track: 'trunk',
      title: item.title,
      subtitle: item.refId && item.refId !== '—' ? item.refId : undefined,
      body: item.detail || item.summaryLines[0] || '',
      time: formattedTime || '—',
      agent: resolveAuditAgent(item),
      state,
      statusText,
      statusTone,
      isExchange,
      isError,
      jumpLabel: item.sourceRoute && item.sourceLabel ? item.sourceLabel : '查看详情',
      jumpTargetId: anchorId,
      sourceRoute: item.sourceRoute,
      createdAt: item.createdAt ?? undefined
    }
  })

  const rawArcs: TimelineArc[] = []

  for (let idx = 0; idx < items.length; idx += 1) {
    const row = items[idx]

    if (row.kind === 'review') {
      let repairIdx = -1
      for (let j = idx + 1; j < items.length; j += 1) {
        const cand = items[j]
        if (cand.kind === 'repair' && matchesRelatedReview(cand, row)) {
          repairIdx = j
          break
        }
      }
      if (repairIdx >= 0) {
        const repair = items[repairIdx]
        rawArcs.push({
          id: `arc-retry-${idx}-${repairIdx}`,
          kind: 'retry',
          fromIdx: idx,
          toIdx: repairIdx,
          fromNodeId: nodes[idx].id,
          toNodeId: nodes[repairIdx].id,
          agent: nodes[repairIdx].agent,
          durationText: repair.repairState === 'submitted' ? '待回执' : '打回修补',
          tone: 'warn',
          lane: 0,
          progress: 'complete'
        })
      }
    }

    if (row.kind === 'repair' && row.repairState === 'submitted') {
      let clockIdx = -1
      for (let j = idx + 1; j < items.length; j += 1) {
        if (items[j].kind === 'clock') {
          clockIdx = j
          break
        }
      }
      const toIdx = clockIdx >= 0 ? clockIdx : idx
      rawArcs.push({
        id: `arc-pending-${idx}-${toIdx}`,
        kind: 'pending',
        fromIdx: idx,
        toIdx,
        fromNodeId: nodes[idx].id,
        toNodeId: nodes[toIdx].id,
        agent: nodes[idx].agent,
        durationText: '待回执',
        tone: 'wait',
        lane: 0,
        progress: 'opening'
      })
    }

    if (row.kind === 'verify' && !row.stale) {
      let sourceIdx = -1
      for (let j = idx - 1; j >= 0; j -= 1) {
        const cand = items[j]
        if (cand.kind === 'file' || (cand.kind === 'repair' && cand.repairState !== 'submitted')) {
          sourceIdx = j
          break
        }
      }
      if (sourceIdx >= 0) {
        rawArcs.push({
          id: `arc-roundtrip-${sourceIdx}-${idx}`,
          kind: 'roundtrip',
          fromIdx: sourceIdx,
          toIdx: idx,
          fromNodeId: nodes[sourceIdx].id,
          toNodeId: nodes[idx].id,
          agent: nodes[idx].agent,
          durationText:
            row.versionLabel && row.versionLabel !== '—' ? `${row.versionLabel} 通过` : '已验证',
          tone: 'ok',
          lane: 0,
          progress: 'complete'
        })
      }
    }

    if (row.kind === 'verify' && row.stale) {
      let driftIdx = -1
      for (let j = idx + 1; j < items.length; j += 1) {
        const cand = items[j]
        if (cand.kind === 'file' || (cand.kind === 'repair' && cand.repairState === 'applied')) {
          driftIdx = j
          break
        }
      }
      // Degrade to a self-loop broken stub when no subsequent change row exists.
      const toIdx = driftIdx > idx ? driftIdx : idx
      rawArcs.push({
        id: `arc-broken-${idx}-${toIdx}`,
        kind: 'broken',
        fromIdx: idx,
        toIdx,
        fromNodeId: nodes[idx].id,
        toNodeId: nodes[toIdx].id,
        agent: nodes[idx].agent,
        durationText: '已过期',
        tone: 'err',
        lane: 0,
        progress: 'complete'
      })
    }
  }

  return {
    dialect: 'task-audit',
    nodes,
    arcs: packArcLanes(rawArcs),
    filterDefs: buildTaskAuditFilterDefs(nodes)
  }
}
