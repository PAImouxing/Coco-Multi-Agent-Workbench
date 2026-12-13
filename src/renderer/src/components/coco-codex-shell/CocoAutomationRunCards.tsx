import React from 'react'
import { ExternalLink } from 'lucide-react'
import type { Automation } from '../../../../shared/automations/automation-definition'
import type {
  AutomationRun,
  AutomationRunStatus
} from '../../../../shared/automations/history/automation-run'
import {
  formatTimelineClock,
  formatTimelineDuration,
  type TimelineTone
} from '../../../../shared/timeline'

const RUN_STATUS_META: Readonly<
  Record<AutomationRunStatus, { label: string; tone: TimelineTone }>
> = {
  completed: { label: '巡检完成', tone: 'ok' },
  dispatch_failed: { label: '运行失败', tone: 'err' },
  skipped_needs_interactive_auth: { label: '需官方 API Key', tone: 'warn' },
  skipped_precheck: { label: '预检跳过', tone: 'muted' },
  skipped_missed: { label: '错过窗口', tone: 'muted' },
  skipped_unavailable: { label: '环境不可用', tone: 'muted' },
  pending: { label: '等待执行', tone: 'wait' },
  dispatching: { label: '提交中', tone: 'wait' },
  dispatched: { label: '运行中', tone: 'wait' }
}

function summarizeRunOutput(run: AutomationRun): string {
  return (
    run.outputSnapshot?.content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ||
    run.error ||
    run.precheckResult?.stderr ||
    '本次运行无输出正文。'
  )
}

function formatRunTokens(run: AutomationRun): string {
  if (run.usage?.status === 'known' && typeof run.usage.totalTokens === 'number') {
    return run.usage.totalTokens >= 1000
      ? `${(run.usage.totalTokens / 1000).toFixed(1)}K tok`
      : `${run.usage.totalTokens} tok`
  }
  return '—'
}

export function CocoAutomationRunCards(props: {
  automation: Automation
  runs: readonly AutomationRun[]
  onOpenSession: (run: AutomationRun) => void
}): React.JSX.Element {
  const { automation, runs, onOpenSession } = props

  return (
    <div>
      <div className="coco-v2-section-label">
        <span>运行记录 · {automation.name}</span>
        <span>{runs.length}</span>
      </div>
      {runs.length === 0 ? (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">
            该定时任务尚未产生运行记录；启用或手动触发后，结果与预检摘要会实时同步到这里。
          </p>
        </div>
      ) : (
        <div className="coco-v2-auto-run-list">
          {runs.map((run) => {
            const meta = RUN_STATUS_META[run.status]
            const precheckDur =
              run.precheckResult && run.precheckResult.durationMs > 0
                ? ` · 预检 ${formatTimelineDuration(run.precheckResult.durationMs)}`
                : ''
            const triggerText =
              run.trigger === 'manual'
                ? '手动触发'
                : run.trigger === 'event'
                  ? '事件触发'
                  : '定时触发'
            return (
              <div
                key={run.id}
                className="coco-v2-auto-run-card"
                data-tl-anchor={`auto-run-${run.id}`}
              >
                <div className="coco-v2-auto-run-head">
                  <div className="coco-v2-auto-title-row">
                    <span className="coco-v2-card-title">
                      {formatTimelineClock(run.scheduledFor || run.startedAt || run.createdAt)} ·{' '}
                      {run.title || automation.name}
                    </span>
                    <span className="coco-tl-mini-badge" data-tone={meta.tone}>
                      {meta.label}
                    </span>
                  </div>
                  {run.chatSessionId && run.workspaceId ? (
                    <button
                      type="button"
                      className="coco-v2-btn-secondary coco-v2-btn-compact"
                      onClick={() => onOpenSession(run)}
                    >
                      <ExternalLink size={11} />
                      <span>打开关联会话</span>
                    </button>
                  ) : null}
                </div>
                <p className="coco-v2-auto-run-summary">{summarizeRunOutput(run)}</p>
                <div className="coco-v2-auto-meta-row">
                  <span>{formatRunTokens(run)}</span>
                  <span>
                    {triggerText}
                    {precheckDur}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
