import React from 'react'
import { FolderOpen, Trash2 } from 'lucide-react'
import {
  PIPELINE_MAX_STEPS,
  type PipelineCatalogSnapshot,
  type PipelinePreflightReport
} from '../../../../shared/pipelines/pipeline-types'
import { describeIsolationKind } from './coco-bot-team-helper'

export type PipelineAddStepPreset = 'read' | 'write' | 'shell' | 'approval'

const ADD_STEP_PRESETS: readonly (readonly [PipelineAddStepPreset, string])[] = [
  ['read', '+ AI 只读分析步'],
  ['write', '+ AI 隔离写码步'],
  ['shell', '+ Shell 质检门禁'],
  ['approval', '+ 人工审批门']
]

export function CocoBotTeamPreflightBar(props: {
  preflight: PipelinePreflightReport | null
  catalog: PipelineCatalogSnapshot
  projectDir: string
  isRunning: boolean
  busy: boolean
  onPickProjectDir: () => void
  onRequestDelete: () => void
}): React.JSX.Element {
  const { preflight, catalog, projectDir, isRunning, busy, onPickProjectDir, onRequestDelete } =
    props

  return (
    <>
      <div className="coco-v2-bt-preflight">
        <div className="coco-v2-bt-preflight-item">
          <span className="coco-v2-bt-badge" data-tone={preflight?.ready ? 'ok' : 'warn'}>
            {preflight
              ? `就绪 ${preflight.readyAgentSteps}/${preflight.totalAgentSteps}`
              : '检测中'}
          </span>
          <span>
            本机 CLI {catalog.cliCount} · 自定义 API 令牌 {catalog.apiTokenModelCount}
          </span>
        </div>
        <div className="coco-v2-bt-preflight-item">
          <span
            className="coco-v2-bt-badge"
            data-tone={
              preflight?.isolationKind === 'git-worktree'
                ? 'write'
                : preflight?.isolationKind === 'snapshot-sandbox'
                  ? 'warn'
                  : 'ok'
            }
          >
            {describeIsolationKind(preflight?.isolationKind ?? 'git-worktree')}
          </span>
          <button
            type="button"
            className="coco-v2-bt-dir-btn"
            title="点击切换目标工作目录"
            onClick={onPickProjectDir}
          >
            <FolderOpen size={12} />
            <span>{projectDir || '点击选择目标目录…'}</span>
          </button>
        </div>
        <div className="coco-v2-bt-preflight-right">
          <span className="coco-v2-bt-badge" data-tone="neutral">
            手动触发 · 防封合规
          </span>
          <button
            type="button"
            className="coco-v2-icon-btn"
            disabled={isRunning || busy}
            title={isRunning ? '运行中无法删除，请先停止流水线' : '删除此流水线'}
            aria-label="删除此流水线"
            onClick={onRequestDelete}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {preflight && preflight.issues.length > 0 ? (
        <div className="coco-v2-bt-issues">
          {preflight.issues.map((issue, idx) => (
            <div
              key={`${issue.code}-${idx}`}
              className="coco-v2-bt-issue-row"
              data-level={issue.level}
            >
              {issue.message}
            </div>
          ))}
        </div>
      ) : null}
    </>
  )
}

export function CocoBotTeamAddStepBar(props: {
  stepCount: number
  disabled: boolean
  onAddStep: (preset: PipelineAddStepPreset) => void
  onRebindModels: () => void
}): React.JSX.Element {
  const { stepCount, disabled, onAddStep, onRebindModels } = props

  return (
    <div className="coco-v2-bt-add-row">
      <div className="coco-v2-bt-add-group">
        {ADD_STEP_PRESETS.map(([preset, label]) => (
          <button
            key={preset}
            type="button"
            className="coco-v2-btn-secondary"
            disabled={disabled || stepCount >= PIPELINE_MAX_STEPS}
            onClick={() => onAddStep(preset)}
          >
            {label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="coco-v2-bt-link-btn"
        disabled={disabled}
        onClick={onRebindModels}
      >
        按当前环境自动重配模型槽位
      </button>
    </div>
  )
}
