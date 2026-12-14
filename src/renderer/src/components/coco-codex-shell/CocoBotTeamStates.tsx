import React, { useEffect } from 'react'
import { Play, Plus, RefreshCw, Square } from 'lucide-react'
import {
  PIPELINE_GOAL_STRUCTURED_TEMPLATE,
  PIPELINE_TEMPLATES,
  type PipelineTemplateId
} from '../../../../shared/pipelines/pipeline-templates'
import {
  PIPELINE_MAX_STEPS,
  type BotPipelineDefinition,
  type PipelineCatalogSnapshot,
  type PipelinePreflightReport,
  type PipelineRunRecord
} from '../../../../shared/pipelines/pipeline-types'
import { describeIsolationKind, describePipelineRunStatus } from './coco-bot-team-helper'

export function CocoBotTeamTopbar(props: {
  pipelines?: BotPipelineDefinition[]
  onSelectPipeline?: (pipelineId: string) => void
  activePipeline: BotPipelineDefinition | null
  activeRun: PipelineRunRecord | null
  runCount: number
  totalUsableModels: number
  activeTab: 'builder' | 'runs'
  busy: boolean
  preflight: PipelinePreflightReport | null
  onChangeTab: (tab: 'builder' | 'runs') => void
  onStart: () => void
  onStop: () => void
  onResume: () => void
  onOpenNewModal: () => void
}): React.JSX.Element {
  const {
    pipelines = [],
    onSelectPipeline,
    activePipeline,
    activeRun,
    runCount,
    totalUsableModels,
    activeTab,
    busy,
    preflight,
    onChangeTab,
    onStart,
    onStop,
    onResume,
    onOpenNewModal
  } = props
  const isRunning = activeRun?.status === 'running'
  const dotState =
    totalUsableModels === 0
      ? 'idle'
      : activeRun?.status === 'running'
        ? 'running'
        : activeRun?.status === 'awaiting_approval'
          ? 'awaiting'
          : activeRun?.status === 'applied'
            ? 'ready'
            : 'idle'

  return (
    <header className="coco-v2-bt-topbar">
      <div className="coco-v2-bt-topbar-left">
        <span className="coco-v2-status-dot coco-v2-bt-dot" data-bt-state={dotState} />
        {pipelines.length > 1 && onSelectPipeline ? (
          <select
            aria-label="切换 Bot 团队"
            value={activePipeline?.id ?? ''}
            onChange={(event) => onSelectPipeline(event.target.value)}
            className="h-7 max-w-[200px] rounded-md border border-border bg-background px-2 text-xs font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {pipelines.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="coco-v2-bt-topbar-name">{activePipeline?.name || 'Bot 团队'}</span>
        )}
        <span className="coco-v2-bt-topbar-meta">
          · 固定流程团队 ·{' '}
          {totalUsableModels === 0
            ? '先配置一个可用模型'
            : describePipelineRunStatus(activeRun?.status)}
        </span>
      </div>

      <div className="coco-v2-bt-topbar-right">
        {activePipeline ? (
          <>
            <div className="coco-v2-bt-seg">
              <button
                type="button"
                className="coco-v2-bt-seg-btn"
                data-active={activeTab === 'builder' ? 'true' : 'false'}
                onClick={() => onChangeTab('builder')}
              >
                流程步骤
              </button>
              <button
                type="button"
                className="coco-v2-bt-seg-btn"
                data-active={activeTab === 'runs' ? 'true' : 'false'}
                onClick={() => onChangeTab('runs')}
              >
                运行记录（{runCount}）
              </button>
            </div>
            {isRunning ? (
              <button
                type="button"
                className="coco-v2-btn-secondary coco-v2-bt-danger-btn"
                onClick={onStop}
              >
                <Square size={12} />
                <span>停止</span>
              </button>
            ) : (
              <>
                {activeRun?.status === 'failed' ? (
                  <button
                    type="button"
                    className="coco-v2-btn-secondary"
                    disabled={busy}
                    onClick={onResume}
                  >
                    <RefreshCw size={12} />
                    <span>重试失败步骤</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="coco-v2-btn-primary"
                  disabled={busy || totalUsableModels === 0 || !preflight?.ready}
                  onClick={onStart}
                >
                  <Play size={12} />
                  <span>{activeRun ? '再跑一遍' : '跑一遍'}</span>
                </button>
              </>
            )}
          </>
        ) : (
          <button type="button" className="coco-v2-btn-primary" onClick={onOpenNewModal}>
            <Plus size={13} />
            <span>新建 Bot 团队</span>
          </button>
        )}
      </div>
    </header>
  )
}

export function CocoBotTeamZeroModelState(props: {
  onOpenApiTokens: () => void
  onOpenHealth: () => void
  onRefresh: () => void
}): React.JSX.Element {
  return (
    <div className="coco-v2-bt-empty-card">
      <div className="coco-v2-bt-empty-badges">
        <span className="coco-v2-bt-badge" data-tone="warn">
          首次启动 · 当前电脑尚未就绪可用模型
        </span>
        <span className="coco-v2-bt-badge" data-tone="neutral">
          零 CLI 也能完整运行
        </span>
      </div>
      <h2 className="coco-v2-bt-empty-title">配好任意 1 个模型，即可启动 Bot 团队机械流水线</h2>
      <p className="coco-v2-bt-empty-desc">
        无需提前安装命令行工具。你可以直接填写任意官方或兼容 <strong>自定义 API 令牌</strong>
        （OpenAI、Anthropic、Google Gemini、DeepSeek、Qwen、本地 Ollama，Windows DPAPI
        加密存储），或安装任意本机官方 CLI（Claude / Codex / Gemini / Antigravity 等）。
        写码步骤强制在隔离 Git Worktree 或快照沙箱内运行，结束后由你审阅真实 Diff 再应用。
      </p>
      <div className="coco-v2-bt-empty-actions">
        <button type="button" className="coco-v2-btn-primary" onClick={props.onOpenApiTokens}>
          添加自定义 API 令牌
        </button>
        <button type="button" className="coco-v2-btn-secondary" onClick={props.onOpenHealth}>
          检测本机已安装 CLI
        </button>
        <button type="button" className="coco-v2-btn-secondary" onClick={props.onRefresh}>
          <RefreshCw size={13} />
          <span>刷新模型检测</span>
        </button>
      </div>
    </div>
  )
}

export function CocoBotTeamTemplateEmptyState(props: {
  catalog: PipelineCatalogSnapshot
  onSelectTemplate: (templateId: PipelineTemplateId, name: string) => void
}): React.JSX.Element {
  return (
    <div className="coco-v2-bt-empty-card">
      <h2 className="coco-v2-bt-empty-title">选择一套角色槽位模板，秒建 Bot 团队</h2>
      <p className="coco-v2-bt-empty-desc">
        已检测到当前电脑有 {props.catalog.cliCount} 个本机 CLI、{props.catalog.apiTokenModelCount}{' '}
        个自定义 API 令牌模型。点击下方任意模板将自动装配模型。
      </p>
      <div className="coco-v2-bt-tpl-grid">
        {PIPELINE_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            className="coco-v2-bt-tpl-card"
            onClick={() => props.onSelectTemplate(tpl.id, tpl.name)}
          >
            <strong>{tpl.name}</strong>
            <span>{tpl.summary}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function CocoBotTeamRunsList(props: {
  runs: readonly PipelineRunRecord[]
  onInspectRun: (runId: string) => void
}): React.JSX.Element {
  return (
    <div className="coco-v2-bt-runs-list">
      {props.runs.length === 0 ? (
        <div className="coco-v2-bt-muted-note">
          当前流水线尚未运行过，点击右上角「运行流水线」开始首次机械执行。
        </div>
      ) : (
        props.runs.map((run) => (
          <div key={run.id} className="coco-v2-bt-run-row">
            <div className="coco-v2-bt-run-main">
              <div className="coco-v2-bt-run-title">
                <span>{run.id}</span>
                <span className="coco-v2-bt-badge" data-tone="neutral">
                  {describePipelineRunStatus(run.status)}
                </span>
                {run.isolation ? (
                  <span className="coco-v2-bt-badge" data-tone="write">
                    {describeIsolationKind(run.isolation.kind)}
                  </span>
                ) : null}
              </div>
              <div className="coco-v2-bt-run-sub">
                {run.goal || run.pipelineName} · 变更文件 {run.diffs.length} 个
              </div>
            </div>
            <button
              type="button"
              className="coco-v2-btn-secondary"
              onClick={() => props.onInspectRun(run.id)}
            >
              查看产物与 Diff
            </button>
          </div>
        ))
      )}
    </div>
  )
}

export function CocoBotTeamGoalBox(props: {
  goal: string
  disabled: boolean
  onChangeGoal: (nextGoal: string) => void
}): React.JSX.Element {
  return (
    <div className="coco-v2-bt-goal-box">
      <div className="coco-v2-bt-goal-label">
        <span>本次机械流水线任务目标（第 1 步唯一初始输入，无聊天室历史杂音）</span>
        <span className="coco-v2-bt-goal-hint">
          上限 {PIPELINE_MAX_STEPS} 步 · 修复回路 ≤2 次 · API 工具 ≤12 轮 ·{' '}
          <button
            type="button"
            className="coco-v2-bt-link-btn"
            disabled={props.disabled}
            onClick={() => {
              const trimmed = props.goal.trim()
              const next = trimmed
                ? `${trimmed}\n\n${PIPELINE_GOAL_STRUCTURED_TEMPLATE}`
                : PIPELINE_GOAL_STRUCTURED_TEMPLATE
              props.onChangeGoal(next)
            }}
          >
            插入结构化目标模板
          </button>
        </span>
      </div>
      <textarea
        className="coco-v2-bt-goal-input"
        rows={3}
        disabled={props.disabled}
        placeholder="描述清晰的任务目标、边界条件与验收要求…"
        value={props.goal}
        onChange={(event) => props.onChangeGoal(event.target.value)}
      />
    </div>
  )
}

export function CocoBotTeamTemplateGrid(props: {
  disabled: boolean
  onApplyTemplate: (templateId: PipelineTemplateId, name: string) => void
}): React.JSX.Element {
  return (
    <div className="coco-v2-bt-tpl-section">
      <div className="coco-v2-bt-tpl-heading">
        角色槽位模板（点击即按当前电脑已就绪模型自动装配，零硬编码厂商）
      </div>
      <div className="coco-v2-bt-tpl-grid">
        {PIPELINE_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            className="coco-v2-bt-tpl-card"
            disabled={props.disabled}
            onClick={() => props.onApplyTemplate(tpl.id, tpl.name)}
          >
            <strong>{tpl.name}</strong>
            <span>{tpl.summary}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function CocoBotTeamDeleteDialog(props: {
  name: string
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}): React.JSX.Element {
  const { name, busy, onCancel, onConfirm } = props

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !busy) {
        onCancel()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onCancel])

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="删除 Bot 团队流水线确认"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel()
        }
      }}
    >
      <div className="coco-v2-modal-card">
        <h2 className="coco-v2-modal-title">删除 Bot 团队「{name}」？</h2>
        <p className="coco-v2-modal-desc">
          删除后该流水线的步骤编排与配置将从本机移除且无法恢复，不会修改或删除你的目标代码目录。
        </p>
        <div className="coco-v2-modal-actions">
          <button
            type="button"
            className="coco-v2-btn-secondary"
            disabled={busy}
            onClick={onCancel}
          >
            取消
          </button>
          <button type="button" className="coco-v2-btn-danger" disabled={busy} onClick={onConfirm}>
            {busy ? '正在删除…' : '确认删除'}
          </button>
        </div>
      </div>
    </div>
  )
}
