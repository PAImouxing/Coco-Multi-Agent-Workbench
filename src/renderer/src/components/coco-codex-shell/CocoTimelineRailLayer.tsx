import React from 'react'
import { GitBranch, Terminal as TerminalIcon } from 'lucide-react'
import type { TimelineArc, TimelineNode, TimelineRailMetrics } from '../../../../shared/timeline'
import { CocoAgentIconById } from './CocoAgentIcons'
import type { MatchedGroupWorktrees } from './coco-team-room-helper'
import type {
  ArcPathGeometry,
  TimelineNodePosition,
  TimelineTaskSummaryItem
} from './coco-timeline-svg-helper'

export function CocoTimelineRailLayers(props: {
  metrics: TimelineRailMetrics
  stageHeight: number
  trunkNodes: readonly TimelineNode[]
  filteredNodes: readonly TimelineNode[]
  visibleArcs: readonly { arc: TimelineArc; geom: ArcPathGeometry }[]
  rowPositions: ReadonlyMap<string, TimelineNodePosition>
  commanderAgentId?: string
  commanderName?: string
  commanderCursor?: { y: number; visible: boolean; longGlide: boolean; live: boolean }
}): React.JSX.Element {
  const {
    metrics,
    stageHeight,
    trunkNodes,
    filteredNodes,
    visibleArcs,
    rowPositions,
    commanderAgentId,
    commanderName,
    commanderCursor
  } = props
  const lastTrunkNode = trunkNodes.at(-1)
  const lastTrunkCy = lastTrunkNode ? (rowPositions.get(lastTrunkNode.id)?.cy ?? 0) : 0

  return (
    <>
      <svg
        className="coco-tl-svg-layer"
        viewBox={`0 0 ${metrics.railW} ${stageHeight}`}
        style={{ height: `${stageHeight}px` }}
        aria-hidden="true"
      >
        {trunkNodes.slice(1).map((node, idx) => {
          const prevNode = trunkNodes[idx]
          const prevPos = rowPositions.get(prevNode.id)
          const currPos = rowPositions.get(node.id)
          if (!prevPos || !currPos) {
            return null
          }
          return (
            <path
              key={`trunk:${prevNode.id}:${node.id}`}
              className="coco-tl-trunk-path"
              data-trunk-to={node.id}
              d={`M ${metrics.trunkX} ${prevPos.cy} L ${metrics.trunkX} ${currPos.cy}`}
            />
          )
        })}

        {trunkNodes.length >= 2 ? (
          <line
            className="coco-tl-trunk-tail"
            x1={metrics.trunkX}
            y1={lastTrunkCy + 8}
            x2={metrics.trunkX}
            y2={lastTrunkCy + 22}
          />
        ) : null}

        {visibleArcs.map(({ arc, geom }) => (
          <path
            key={arc.id}
            className="coco-tl-arc-path"
            data-arc-id={arc.id}
            data-tone={arc.tone}
            data-kind={arc.kind}
            data-orig-dash={geom.dashed ?? ''}
            d={geom.d}
            strokeDasharray={geom.dashed}
          />
        ))}

        {filteredNodes.map((node) => {
          const pos = rowPositions.get(node.id)
          if (!pos) {
            return null
          }
          const cx = node.track === 'sub' ? metrics.subX : metrics.trunkX
          if (node.kind === 'user') {
            return (
              <g key={`dot:${node.id}`}>
                <circle
                  className="coco-tl-dot-user"
                  cx={cx}
                  cy={pos.cy}
                  r={metrics.tier === 'compact' ? 6.2 : 7}
                />
                <circle className="coco-tl-dot-user-inner" cx={cx} cy={pos.cy - 1.4} r={1.9} />
              </g>
            )
          }
          if (node.kind === 'sub-fold') {
            return null
          }
          return (
            <circle
              key={`dot:${node.id}`}
              className="coco-tl-dot"
              data-state={node.state}
              data-tone={node.statusTone}
              data-kind={node.kind}
              cx={cx}
              cy={pos.cy}
              r={node.state === 'running' ? 4.8 : 4.2}
            />
          )
        })}
      </svg>

      <div className="coco-tl-overlay-layer" aria-hidden="true">
        {visibleArcs.map(({ arc, geom }) => {
          if (arc.kind === 'broken') {
            return (
              <React.Fragment key={`ov:${arc.id}`}>
                <div
                  className="coco-tl-arc-err-x"
                  style={{ left: `${geom.overlayX}px`, top: `${geom.overlayY}px` }}
                >
                  ×
                </div>
                {arc.durationText && geom.secondaryOverlayY !== undefined ? (
                  <div
                    className="coco-tl-dur-pill"
                    data-tone="err"
                    style={{ left: `${geom.overlayX}px`, top: `${geom.secondaryOverlayY}px` }}
                  >
                    {arc.durationText}
                  </div>
                ) : null}
              </React.Fragment>
            )
          }
          if (arc.kind === 'roundtrip' && arc.durationText) {
            return (
              <div
                key={`ov:${arc.id}`}
                className="coco-tl-dur-pill"
                data-tone={arc.tone}
                data-estimated={arc.durationEstimated ? 'true' : 'false'}
                title={arc.durationEstimated ? '历史记录估算耗时' : '实测耗时'}
                style={{ left: `${geom.overlayX}px`, top: `${geom.overlayY}px` }}
              >
                {arc.durationText}
              </div>
            )
          }
          if (arc.kind === 'retry') {
            const label =
              metrics.railW <= 86
                ? `↻ ${(arc.durationText ?? '重试').replace(/^重试\s*/, '')}`
                : `↻ ${arc.durationText ?? '重试'}`
            return (
              <div
                key={`ov:${arc.id}`}
                className="coco-tl-dur-pill"
                data-tone="warn"
                data-estimated={arc.durationEstimated ? 'true' : 'false'}
                title={arc.durationEstimated ? '重试（历史估算耗时）' : '重试实测耗时'}
                style={{ left: `${geom.overlayX}px`, top: `${geom.overlayY}px` }}
              >
                {label}
              </div>
            )
          }
          if (
            arc.kind === 'pending' ||
            (arc.kind === 'outbound' && arc.tone !== 'muted') ||
            arc.kind === 'inbound'
          ) {
            return (
              <div
                key={`ov:${arc.id}`}
                className="coco-tl-arc-avatar"
                style={{ left: `${geom.overlayX}px`, top: `${geom.overlayY}px` }}
              >
                <CocoAgentIconById agentId={arc.agent} size={11} />
              </div>
            )
          }
          return null
        })}

        {filteredNodes.map((node) => {
          if (node.kind !== 'sub-fold') {
            return null
          }
          const pos = rowPositions.get(node.id)
          if (!pos) {
            return null
          }
          return (
            <div
              key={`fold:${node.id}`}
              className="coco-tl-fold-pill"
              style={{ left: `${metrics.subX}px`, top: `${pos.cy}px` }}
            >
              {node.foldBadge ?? '+1'}
            </div>
          )
        })}
      </div>

      <div className="coco-tl-tip-layer" aria-hidden="true">
        {commanderAgentId && commanderCursor?.visible ? (
          <div
            className="coco-tl-commander-cursor"
            data-long-glide={commanderCursor.longGlide ? 'true' : 'false'}
            data-live={commanderCursor.live ? 'true' : 'false'}
            style={{
              transform: `translate3d(${metrics.commanderX}px, ${commanderCursor.y.toFixed(1)}px, 0)`
            }}
            title="总指挥当前推进前沿"
          >
            <CocoAgentIconById agentId={commanderAgentId} name={commanderName} size={11} />
          </div>
        ) : null}
      </div>
    </>
  )
}

export function CocoTimelineTasksPane(props: {
  taskItems: readonly TimelineTaskSummaryItem[]
  onJumpToAnchor: (anchorId: string, messageId?: string) => void
}): React.JSX.Element {
  const { taskItems, onJumpToAnchor } = props
  return (
    <div className="coco-tl-pane-pad">
      <div className="coco-tl-pane-section">本群实时任务与卡口（{taskItems.length}）</div>
      {taskItems.length > 0 ? (
        taskItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className="coco-tl-mini-card"
            onClick={() => onJumpToAnchor(item.anchorId, item.messageId)}
          >
            <div className="coco-tl-mini-head">
              <span className="coco-tl-mini-title">{item.title}</span>
              <span className="coco-tl-mini-badge" data-tone={item.tone}>
                {item.badge}
              </span>
            </div>
            <div className="coco-tl-mini-desc">{item.detail}</div>
          </button>
        ))
      ) : (
        <div className="coco-tl-empty-hint">
          当前暂无并行子任务或待确认卡口；触发成员派发或子代理后将自动同步到这里。
        </div>
      )}
    </div>
  )
}

export function CocoTimelineChangesPane(props: {
  matchedWorktrees: MatchedGroupWorktrees
  activeWorktreeId: string | null
  onWorktreeAction: (worktreeId: string, action: 'chat' | 'terminal' | 'diff') => void
}): React.JSX.Element {
  const { matchedWorktrees, activeWorktreeId, onWorktreeAction } = props
  return (
    <div className="coco-tl-pane-pad">
      <div className="coco-tl-pane-section">
        绑定工作区与隔离 Worktree（{matchedWorktrees.worktrees.length}）
      </div>
      {matchedWorktrees.worktrees.length > 0 ? (
        matchedWorktrees.worktrees.map((wt) => {
          const isCurrent = wt.id === activeWorktreeId
          return (
            <div
              key={wt.id}
              className="coco-tl-mini-card"
              data-active={isCurrent ? 'true' : 'false'}
            >
              <div className="coco-tl-mini-head">
                <span className="coco-tl-mini-branch">
                  <GitBranch size={11} />
                  <span>{wt.branch || wt.displayName || 'detached'}</span>
                </span>
                <span className="coco-tl-mini-badge" data-tone={isCurrent ? 'ok' : 'muted'}>
                  {wt.isMainWorktree ? '主树' : '隔离'}
                </span>
              </div>
              <div className="coco-tl-mini-path" title={wt.path}>
                {wt.path}
              </div>
              <div className="coco-tl-mini-actions">
                <button
                  type="button"
                  className="coco-tl-mini-btn"
                  onClick={() => onWorktreeAction(wt.id, 'diff')}
                >
                  查看 Diff
                </button>
                <button
                  type="button"
                  className="coco-tl-mini-btn"
                  onClick={() => onWorktreeAction(wt.id, 'terminal')}
                >
                  <TerminalIcon size={11} />
                  <span>终端</span>
                </button>
              </div>
            </div>
          )
        })
      ) : (
        <div className="coco-tl-empty-hint">
          当前群尚未绑定本地 Git 仓库；绑定项目目录后可在此直达隔离 Worktree 与 Diff 审阅。
        </div>
      )}
    </div>
  )
}
