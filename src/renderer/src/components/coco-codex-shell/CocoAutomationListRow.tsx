import React from 'react'
import { Play, Trash2 } from 'lucide-react'
import type { Automation } from '../../../../shared/automations/automation-definition'
import {
  countRecentConsecutiveFailures,
  normalizeCocoAutomationMaxFailures
} from '../../../../shared/automations/coco-automation-guard'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import {
  formatCocoAutomationScheduleSummary,
  resolveCocoAutomationAgentLabel,
  resolveCocoAutomationRepoName
} from './coco-automations-helper'

export type AutomationRowConfirmState = {
  id: string
  action: 'run' | 'enable'
  version: number
}

export function CocoAutomationListRow(props: {
  item: Automation
  runs: readonly AutomationRun[] | undefined
  repos: readonly { id: string; displayName: string }[]
  isSelected: boolean
  isBusy: boolean
  confirm: AutomationRowConfirmState | null
  onSelect: () => void
  onCancelConfirm: () => void
  onConfirmAction: (action: 'run' | 'enable') => void
  onRequestAction: (action: 'run' | 'enable') => void
  onRequestDelete: () => void
}): React.JSX.Element {
  const {
    item,
    runs,
    repos,
    isSelected,
    isBusy,
    confirm,
    onSelect,
    onCancelConfirm,
    onConfirmAction,
    onRequestAction,
    onRequestDelete
  } = props

  const last = runs?.[0]
  const stopped =
    !item.enabled &&
    runs &&
    countRecentConsecutiveFailures(
      runs.filter((row) => row.createdAt > (item.cocoGuard?.resetAt ?? 0))
    ) >= normalizeCocoAutomationMaxFailures(item.cocoGuard?.maxConsecutiveFailures)

  const execution = !runs
    ? '记录不可用'
    : !last
      ? '尚未执行'
      : last.status === 'completed'
        ? '上次成功'
        : last.status === 'dispatch_failed'
          ? '上次失败'
          : last.status === 'pending'
            ? '等待执行'
            : last.status === 'dispatching'
              ? '提交中'
              : last.status === 'dispatched'
                ? '执行中'
                : '上次跳过'

  const repoName = resolveCocoAutomationRepoName(item, repos)
  const agentLabel = resolveCocoAutomationAgentLabel(item.agentId)
  const scheduleText = formatCocoAutomationScheduleSummary(item.rrule)
  const isConfirming = confirm?.id === item.id && confirm.version === item.updatedAt

  return (
    <div
      className="coco-v2-auto-row"
      data-selected={isSelected ? 'true' : 'false'}
      onClick={onSelect}
    >
      <div className="coco-v2-auto-main">
        <div className="coco-v2-auto-title-row">
          <span className="coco-v2-status-dot" data-state={item.enabled ? 'active' : 'idle'} />
          <span className="coco-v2-card-title">{item.name}</span>
          <span className="coco-v2-tag">{repoName}</span>
          <span className="coco-v2-tag">
            {item.workspaceMode === 'new_per_run' ? '每次隔离 Worktree' : '复用工作区'}
          </span>
          <span className="coco-v2-tag">{agentLabel}</span>
        </div>
        <div className="coco-v2-auto-meta-row">
          <span>{scheduleText}</span>
          <span>{execution}</span>
          {item.rrule ? (
            <span className="coco-v2-rrule-code" title={item.rrule}>
              {item.rrule}
            </span>
          ) : null}
          <span>
            {item.enabled && item.nextRunAt
              ? `下次运行：${new Date(item.nextRunAt).toLocaleString()}`
              : stopped
                ? '连续失败已停止'
                : item.enabled
                  ? '等待调度'
                  : '已暂停'}
          </span>
        </div>
      </div>

      {isConfirming && confirm ? (
        <div className="coco-v2-canvas-actions">
          <span>官方 API 按量计费</span>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={(e) => {
              e.stopPropagation()
              onCancelConfirm()
            }}
          >
            取消
          </button>
          <button
            type="button"
            className="coco-v2-btn-primary"
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation()
              onConfirmAction(confirm.action)
            }}
          >
            确认{confirm.action === 'run' ? '运行' : '启用'}
          </button>
        </div>
      ) : (
        <div className="coco-v2-canvas-actions">
          <button
            type="button"
            className="coco-v2-switch-pill"
            data-enabled={item.enabled ? 'true' : 'false'}
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation()
              onRequestAction('enable')
            }}
          >
            {item.enabled ? '已启用' : stopped ? '恢复' : '启用'}
          </button>
          <button
            type="button"
            className="coco-v2-btn-secondary coco-v2-btn-compact"
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation()
              onRequestAction('run')
            }}
          >
            <Play size={11} />
            <span>{last?.status === 'dispatch_failed' ? '重跑' : '立即运行'}</span>
          </button>
          <button
            type="button"
            className="coco-v2-btn-ghost-danger"
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation()
              onRequestDelete()
            }}
            aria-label={`删除 ${item.name}`}
          >
            <Trash2 size={12} />
          </button>
        </div>
      )}
    </div>
  )
}
