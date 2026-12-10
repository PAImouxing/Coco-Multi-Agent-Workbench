import React from 'react'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { AutomationWorkspaceMode } from '../../../../shared/automations/automation-definition'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'
import {
  buildCocoAutomationRrule,
  COCO_AUTOMATION_AGENT_OPTIONS,
  type CocoAutomationPreset
} from './coco-automations-helper'

export type CocoAutomationCreateModalState = {
  name: string
  prompt: string
  repoId: string
  workspaceMode: AutomationWorkspaceMode
  workspaceId: string
  agentId: TuiAgent
  preset: CocoAutomationPreset
  time: string
  dayOfWeek: number
  maxTurns: number
  maxConsecutiveFailures: number
  tosApiKeyConfirmed: boolean
}

export function CocoAutomationCreateDialog(props: {
  draft: CocoAutomationCreateModalState
  repos: readonly Repo[]
  worktreesByRepo: Readonly<Record<string, readonly Worktree[] | undefined>>
  creating: boolean
  errorText: string | null
  onChange: (next: CocoAutomationCreateModalState) => void
  onClose: () => void
  onImportRepo: () => void
  onSubmit: (enableImmediately: boolean) => void
}): React.JSX.Element {
  const {
    draft,
    repos,
    worktreesByRepo,
    creating,
    errorText,
    onChange,
    onClose,
    onImportRepo,
    onSubmit
  } = props

  const rrulePreview = buildCocoAutomationRrule({
    preset: draft.preset,
    time: draft.time,
    dayOfWeek: draft.dayOfWeek
  })
  const selectedRepoWorktrees = draft.repoId ? (worktreesByRepo[draft.repoId] ?? []) : []

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="创建定时任务"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !creating) {
          onClose()
        }
      }}
    >
      <div className="coco-v2-modal coco-v2-modal-wide">
        <h2 className="coco-v2-modal-title">创建定时任务</h2>
        <p className="coco-v2-modal-desc">
          确认目标仓库、标准调度规则与官方 API Key 合规后，将直接写入宿主定时任务调度器。
        </p>

        {errorText ? <div className="coco-v2-error-bar">{errorText}</div> : null}

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-auto-name">
            任务名称
          </label>
          <input
            id="coco-auto-name"
            className="coco-v2-input"
            value={draft.name}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
            placeholder="例如：工作日仓库健康巡检"
          />
        </div>

        <div className="coco-v2-form-row-2">
          <div className="coco-v2-field">
            <label className="coco-v2-field-label" htmlFor="coco-auto-repo">
              绑定项目仓库
            </label>
            {repos.length > 0 ? (
              <select
                id="coco-auto-repo"
                className="coco-v2-input"
                value={draft.repoId}
                onChange={(event) => {
                  const nextRepoId = event.target.value
                  const nextWts = worktreesByRepo[nextRepoId] ?? []
                  const mainWt = nextWts.find((wt) => wt.isMainWorktree) ?? nextWts[0]
                  onChange({ ...draft, repoId: nextRepoId, workspaceId: mainWt?.id ?? '' })
                }}
              >
                {repos.map((repo) => (
                  <option key={repo.id} value={repo.id}>
                    {repo.displayName}
                  </option>
                ))}
              </select>
            ) : (
              <button type="button" className="coco-v2-btn-secondary" onClick={onImportRepo}>
                暂无仓库，先导入本地项目
              </button>
            )}
          </div>

          <div className="coco-v2-field">
            <label className="coco-v2-field-label" htmlFor="coco-auto-wt-mode">
              工作区隔离策略
            </label>
            <select
              id="coco-auto-wt-mode"
              className="coco-v2-input"
              value={draft.workspaceMode}
              onChange={(event) =>
                onChange({
                  ...draft,
                  workspaceMode: event.target.value === 'existing' ? 'existing' : 'new_per_run'
                })
              }
            >
              <option value="new_per_run">新建隔离 Worktree（推荐）</option>
              <option value="existing">复用现有工作区</option>
            </select>
          </div>
        </div>

        {draft.workspaceMode === 'existing' && selectedRepoWorktrees.length > 0 ? (
          <div className="coco-v2-field">
            <label className="coco-v2-field-label" htmlFor="coco-auto-wt-id">
              复用目标 Worktree
            </label>
            <select
              id="coco-auto-wt-id"
              className="coco-v2-input"
              value={draft.workspaceId}
              onChange={(event) => onChange({ ...draft, workspaceId: event.target.value })}
            >
              {selectedRepoWorktrees.map((wt) => (
                <option key={wt.id} value={wt.id}>
                  {wt.branch || wt.displayName || wt.id}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="coco-v2-form-row-2">
          <div className="coco-v2-field">
            <label className="coco-v2-field-label" htmlFor="coco-auto-preset">
              调度频率
            </label>
            <select
              id="coco-auto-preset"
              className="coco-v2-input"
              value={draft.preset}
              onChange={(event) => {
                const value = event.target.value
                const preset: CocoAutomationPreset =
                  value === 'weekdays' || value === 'weekly' || value === 'hourly' ? value : 'daily'
                onChange({ ...draft, preset })
              }}
            >
              <option value="daily">每天（FREQ=DAILY）</option>
              <option value="weekdays">工作日（周一至周五）</option>
              <option value="weekly">每周一次（周一）</option>
              <option value="hourly">每小时</option>
            </select>
          </div>

          <div className="coco-v2-field">
            <label className="coco-v2-field-label" htmlFor="coco-auto-time">
              触发时间（本地时区）
            </label>
            <input
              id="coco-auto-time"
              type="time"
              className="coco-v2-input"
              value={draft.time}
              onChange={(event) => onChange({ ...draft, time: event.target.value })}
            />
          </div>
        </div>

        <div className="coco-v2-field">
          <span className="coco-v2-field-label">调度规则预览（iCalendar RRULE）</span>
          <input className="coco-v2-input coco-v2-input-mono" readOnly value={rrulePreview} />
        </div>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-auto-agent">
            执行代理（仅限配置了官方 API Key 的通道）
          </label>
          <select
            id="coco-auto-agent"
            className="coco-v2-input"
            value={draft.agentId}
            onChange={(event) => {
              const found = COCO_AUTOMATION_AGENT_OPTIONS.find(
                (opt) => opt.id === event.target.value
              )
              if (found) {
                onChange({ ...draft, agentId: found.id })
              }
            }}
          >
            {COCO_AUTOMATION_AGENT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}（{opt.apiKeyHint}）
              </option>
            ))}
          </select>
        </div>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-auto-prompt">
            执行提示词
          </label>
          <textarea
            id="coco-auto-prompt"
            className="coco-v2-textarea"
            value={draft.prompt}
            onChange={(event) => onChange({ ...draft, prompt: event.target.value })}
          />
        </div>

        <div className="coco-v2-field">
          <span className="coco-v2-field-label">
            主进程安全硬熔断（调度前强制校验官方 API Key 并防止无人值守死循环）
          </span>
          <div className="coco-v2-field-row">
            <label className="coco-v2-field-label" htmlFor="coco-auto-max-turns">
              单次轮数上限
              <input
                id="coco-auto-max-turns"
                type="number"
                min={1}
                max={30}
                className="coco-v2-input"
                value={draft.maxTurns}
                onChange={(event) =>
                  onChange({ ...draft, maxTurns: Number(event.target.value) || 8 })
                }
              />
            </label>
            <label className="coco-v2-field-label" htmlFor="coco-auto-max-failures">
              连败熔断阈值（次）
              <input
                id="coco-auto-max-failures"
                type="number"
                min={1}
                max={10}
                className="coco-v2-input"
                value={draft.maxConsecutiveFailures}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    maxConsecutiveFailures: Number(event.target.value) || 3
                  })
                }
              />
            </label>
          </div>
        </div>

        <label className="coco-v2-tos-box">
          <input
            type="checkbox"
            checked={draft.tosApiKeyConfirmed}
            onChange={(event) => onChange({ ...draft, tosApiKeyConfirmed: event.target.checked })}
          />
          <span>
            <strong>防封合规确认（必填）</strong>
            ：我确认所选代理在后台定时任务中仅通过官方 API Key 计费运行，绝未使用消费订阅 OAuth
            登录态自动轮询。
          </span>
        </label>

        <div className="coco-v2-modal-footer">
          <button
            type="button"
            className="coco-v2-btn-secondary"
            disabled={creating}
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            disabled={creating || !draft.repoId}
            onClick={() => onSubmit(false)}
          >
            {creating ? '保存中...' : '存为暂停草稿'}
          </button>
          <button
            type="button"
            className="coco-v2-btn-primary"
            disabled={creating || !draft.repoId || !draft.tosApiKeyConfirmed}
            onClick={() => onSubmit(true)}
          >
            {creating ? '创建中...' : '创建并启用'}
          </button>
        </div>
      </div>
    </div>
  )
}
