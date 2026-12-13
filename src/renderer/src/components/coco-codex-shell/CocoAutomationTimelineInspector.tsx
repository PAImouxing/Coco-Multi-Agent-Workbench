import React, { useMemo } from 'react'
import {
  CUSTOM_API_TOKEN_PROVIDER_LABELS,
  type ScheduledApiKeyStatus
} from '../../../../shared/api-tokens/custom-api-tokens'
import type { Automation } from '../../../../shared/automations/automation-definition'
import {
  countRecentConsecutiveFailures,
  normalizeCocoAutomationMaxFailures,
  normalizeCocoAutomationMaxTurns
} from '../../../../shared/automations/coco-automation-guard'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import {
  buildAutomationTimelineGraph,
  type TimelineNode,
  type TimelineTone
} from '../../../../shared/timeline'
import {
  formatCocoAutomationScheduleSummary,
  resolveCocoAutomationAgentLabel
} from './coco-automations-helper'
import {
  CocoTimelineInspectorShell,
  type TimelineInspectorTabDef
} from './CocoTimelineInspectorShell'

export type AutomationInspectorTabKey = 'runs-rail' | 'guard'

const RUNNING_STATUSES = new Set(['pending', 'dispatching', 'dispatched'])

export function CocoAutomationTimelineInspector(props: {
  automation: Automation
  runs: readonly AutomationRun[]
  apiKeyStatus: ScheduledApiKeyStatus | null
  activeTab: AutomationInspectorTabKey
  onSelectTab: (tab: AutomationInspectorTabKey) => void
  onJumpToRun: (anchorId: string, run: AutomationRun | undefined, node?: TimelineNode) => void
}): React.JSX.Element {
  const { automation, runs, apiKeyStatus, activeTab, onSelectTab, onJumpToRun } = props

  const agentLabel = useMemo(
    () => resolveCocoAutomationAgentLabel(automation.agentId),
    [automation.agentId]
  )

  const graph = useMemo(
    () => buildAutomationTimelineGraph(automation, runs, { agentLabel }),
    [agentLabel, automation, runs]
  )

  const runsById = useMemo(() => {
    const map = new Map<string, AutomationRun>()
    for (const run of runs) {
      map.set(run.id, run)
    }
    return map
  }, [runs])

  const activeOperationCount = useMemo(
    () => runs.reduce((sum, run) => sum + (RUNNING_STATUSES.has(run.status) ? 1 : 0), 0),
    [runs]
  )

  const guardSummary = useMemo(() => {
    const maxFailures = normalizeCocoAutomationMaxFailures(
      automation.cocoGuard?.maxConsecutiveFailures
    )
    const maxTurns = normalizeCocoAutomationMaxTurns(automation.cocoGuard?.maxTurns)
    const resetAt = automation.cocoGuard?.resetAt ?? 0
    const recentFailures = countRecentConsecutiveFailures(
      runs.filter((row) => row.createdAt > resetAt)
    )
    const stopped = !automation.enabled && recentFailures >= maxFailures
    const scheduleLabel = formatCocoAutomationScheduleSummary(automation.rrule)
    const providerLabel = apiKeyStatus?.provider
      ? CUSTOM_API_TOKEN_PROVIDER_LABELS[apiKeyStatus.provider]
      : '对应厂商官方 API Key'

    let keyBadgeText = '检测中'
    let keyBadgeTone: TimelineTone = 'muted'
    if (apiKeyStatus) {
      if (apiKeyStatus.configured) {
        keyBadgeText = apiKeyStatus.source === 'env' ? '已绑定 · 环境变量' : '已绑定 · 令牌库'
        keyBadgeTone = 'ok'
      } else {
        keyBadgeText = '未配置'
        keyBadgeTone = 'err'
      }
    }

    return {
      maxFailures,
      maxTurns,
      recentFailures,
      stopped,
      scheduleLabel,
      providerLabel,
      keyBadgeText,
      keyBadgeTone,
      precheckCommand: automation.precheck?.command?.trim() || ''
    }
  }, [apiKeyStatus, automation, runs])

  const tabs = useMemo<readonly TimelineInspectorTabDef<AutomationInspectorTabKey>[]>(
    () => [
      { key: 'runs-rail', label: '运行轨', count: runs.length, showErrorBadge: true },
      { key: 'guard', label: '护栏' }
    ],
    [runs.length]
  )

  return (
    <CocoTimelineInspectorShell
      graph={graph}
      tabs={tabs}
      timelineTabKey="runs-rail"
      activeTab={activeTab}
      onSelectTab={onSelectTab}
      onJumpToAnchor={(anchorId, _messageId, node) =>
        onJumpToRun(anchorId, node ? runsById.get(node.id) : undefined, node)
      }
      activeOperationCount={activeOperationCount}
      ariaLabel="定时任务运行轨与防封护栏边栏"
      tablistAriaLabel="定时任务检视标签"
      emptyGraphHint="当前任务尚无运行记录。启用调度或点击「立即运行」后，这里会按单轨心跳线展示每次执行与预检结果。"
      emptyFilterHint="当前筛选条件下暂无异常运行记录，切换「全部」查看完整运行轨。"
      renderExtraPane={() => (
        <div className="coco-tl-pane-pad">
          <div className="coco-tl-pane-section">2026 防封 ToS 闸门</div>
          <div className="coco-tl-mini-card coco-tl-mini-card-static">
            <div className="coco-tl-mini-head">
              <span className="coco-tl-mini-title">官方 API Key 强校验</span>
              <span className="coco-tl-mini-badge" data-tone={guardSummary.keyBadgeTone}>
                {guardSummary.keyBadgeText}
              </span>
            </div>
            <div className="coco-tl-mini-desc">
              {guardSummary.providerLabel}；严禁借用订阅 OAuth 后台轮询，未配置时直接 0 Token 拦截。
            </div>
          </div>

          <div className="coco-tl-pane-section coco-tl-pane-section-spaced">熔断与单次上限</div>
          <div className="coco-tl-mini-card coco-tl-mini-card-static">
            <div className="coco-tl-mini-head">
              <span className="coco-tl-mini-title">连续失败熔断</span>
              <span
                className="coco-tl-mini-badge"
                data-tone={
                  guardSummary.stopped ? 'err' : guardSummary.recentFailures > 0 ? 'wait' : 'ok'
                }
              >
                {guardSummary.stopped
                  ? '已熔断暂停'
                  : `${guardSummary.recentFailures} / ${guardSummary.maxFailures}`}
              </span>
            </div>
            <div className="coco-tl-mini-desc">
              连续失败达到 {guardSummary.maxFailures} 次自动停机防死循环；单次运行上限{' '}
              {guardSummary.maxTurns} 轮。
            </div>
          </div>

          <div className="coco-tl-pane-section coco-tl-pane-section-spaced">调度与隔离契约</div>
          <div className="coco-tl-mini-card coco-tl-mini-card-static">
            <div className="coco-tl-mini-head">
              <span className="coco-tl-mini-title">触发频率</span>
              <span className="coco-tl-mini-badge" data-tone="ok">
                {guardSummary.scheduleLabel}
              </span>
            </div>
            <div className="coco-tl-mini-desc coco-tl-mono-break">
              {automation.rrule || 'RRULE 未设'}
            </div>
          </div>

          <div className="coco-tl-mini-card coco-tl-mini-card-static">
            <div className="coco-tl-mini-head">
              <span className="coco-tl-mini-title">工作区隔离</span>
              <span className="coco-tl-mini-badge" data-tone="wait">
                {automation.workspaceMode === 'new_per_run' ? '独立 Worktree' : '主工作区'}
              </span>
            </div>
            <div className="coco-tl-mini-desc">
              {guardSummary.precheckCommand
                ? `预检：${guardSummary.precheckCommand}`
                : '预检无变更自动 0 Token 跳过。'}
            </div>
          </div>
        </div>
      )}
    />
  )
}
