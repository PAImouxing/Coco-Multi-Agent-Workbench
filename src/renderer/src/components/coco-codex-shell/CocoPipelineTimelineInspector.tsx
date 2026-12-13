import React, { useMemo } from 'react'
import type {
  BotPipelineDefinition,
  PipelineModelOption,
  PipelinePreflightReport,
  PipelineRunRecord,
  PipelineRunStatus
} from '../../../../shared/pipelines/pipeline-types'
import {
  buildPipelineTimelineGraph,
  type TimelineNode,
  type TimelineTone
} from '../../../../shared/timeline'
import { describeIsolationKind } from './coco-bot-team-helper'
import {
  CocoTimelineInspectorShell,
  type TimelineInspectorTabDef
} from './CocoTimelineInspectorShell'

export type PipelineInspectorTabKey = 'timeline' | 'delivery'

const PIPELINE_STATUS_BADGE: Readonly<
  Record<PipelineRunStatus, { label: string; tone: TimelineTone }>
> = {
  idle: { label: '就绪', tone: 'muted' },
  running: { label: '运行中', tone: 'wait' },
  awaiting_approval: { label: '待审 Diff', tone: 'warn' },
  applied: { label: '已应用', tone: 'ok' },
  kept_branch: { label: '已保留分支', tone: 'alt' },
  discarded: { label: '已丢弃', tone: 'muted' },
  failed: { label: '执行失败', tone: 'err' },
  cancelled: { label: '已取消', tone: 'muted' }
}

function summarizePatchPreview(patch: string): string {
  const lines = patch
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) => line.length > 0 && !line.startsWith('diff --git') && !line.startsWith('index ')
    )
    .slice(0, 2)
  return lines.join(' ') || '已生成隔离改动补丁'
}

export function CocoPipelineTimelineInspector(props: {
  pipeline: BotPipelineDefinition
  run: PipelineRunRecord | null
  preflight: PipelinePreflightReport | null
  models: readonly PipelineModelOption[]
  activeTab: PipelineInspectorTabKey
  onSelectTab: (tab: PipelineInspectorTabKey) => void
  onJumpToAnchor: (anchorId: string, node?: TimelineNode) => void
}): React.JSX.Element {
  const { pipeline, run, preflight, models, activeTab, onSelectTab, onJumpToAnchor } = props

  const modelLabelsById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const model of models) {
      map[model.id] = model.label
    }
    return map
  }, [models])

  const graph = useMemo(
    () => buildPipelineTimelineGraph(pipeline, run, { modelLabelsById }),
    [modelLabelsById, pipeline, run]
  )

  const diffs = run?.diffs ?? []
  const runStatus: PipelineRunStatus = run?.status ?? 'idle'
  const statusBadge = PIPELINE_STATUS_BADGE[runStatus]

  const isolationSummary = useMemo(() => {
    if (run?.isolation) {
      const kindLabel = describeIsolationKind(run.isolation.kind)
      const branchPart = run.isolation.branchName ? ` · 分支 ${run.isolation.branchName}` : ''
      const cleanupPart = run.isolation.cleanedUp ? ' · 已清理' : ''
      return `${kindLabel}${branchPart}${cleanupPart}`
    }
    if (preflight) {
      return `${describeIsolationKind(preflight.isolationKind)}（未运行）`
    }
    return '未建立隔离区'
  }, [preflight, run?.isolation])

  const tabs = useMemo<readonly TimelineInspectorTabDef<PipelineInspectorTabKey>[]>(
    () => [
      { key: 'timeline', label: '时间线', showErrorBadge: true },
      { key: 'delivery', label: '交付', count: diffs.length }
    ],
    [diffs.length]
  )

  return (
    <CocoTimelineInspectorShell
      graph={graph}
      tabs={tabs}
      timelineTabKey="timeline"
      activeTab={activeTab}
      onSelectTab={onSelectTab}
      onJumpToAnchor={(anchorId, _messageId, node) => onJumpToAnchor(anchorId, node)}
      activeOperationCount={runStatus === 'running' ? 1 : 0}
      ariaLabel="工作流时间线与交付检视边栏"
      tablistAriaLabel="工作流检视标签"
      emptyGraphHint="当前流水线暂无步骤。添加分析、写码或门禁步骤后，这里会实时映射执行轨与回路。"
      emptyFilterHint="当前筛选条件下暂无步骤节点，切换「全部」查看完整流水线轨迹。"
      renderExtraPane={() => (
        <div className="coco-tl-pane-pad">
          <div className="coco-tl-pane-section">运行状态与隔离环境</div>
          <button
            type="button"
            className="coco-tl-mini-card"
            onClick={() => onJumpToAnchor('bt-delivery')}
          >
            <div className="coco-tl-mini-head">
              <span className="coco-tl-mini-title">当前决策状态</span>
              <span className="coco-tl-mini-badge" data-tone={statusBadge.tone}>
                {statusBadge.label}
              </span>
            </div>
            <div className="coco-tl-mini-desc">{isolationSummary}</div>
          </button>

          <div className="coco-tl-pane-section coco-tl-pane-section-spaced">
            隔离改动 Diff（{diffs.length}）
          </div>
          {diffs.length > 0 ? (
            diffs.map((file) => (
              <button
                key={file.path}
                type="button"
                className="coco-tl-mini-card"
                onClick={() => onJumpToAnchor('bt-delivery')}
              >
                <div className="coco-tl-mini-head">
                  <span className="coco-tl-mini-title coco-tl-mono-truncate" title={file.path}>
                    {file.path}
                  </span>
                  <span className="coco-tl-mini-badge" data-tone="ok">
                    +{file.additions} -{file.deletions}
                  </span>
                </div>
                <div className="coco-tl-mini-desc">{summarizePatchPreview(file.patch)}</div>
              </button>
            ))
          ) : (
            <div className="coco-tl-empty-hint">本次运行无代码改动。</div>
          )}
        </div>
      )}
    />
  )
}
