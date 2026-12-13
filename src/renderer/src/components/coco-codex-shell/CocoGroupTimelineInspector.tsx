import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import type { BotGroupMessage } from '../../../../shared/bots/bot-group-schema'
import {
  TIMELINE_DEFAULT_WIDTH,
  buildGroupTimelineGraph,
  clampTimelineInspectorWidth,
  resolveTimelineRailMetrics,
  type TimelineArc,
  type TimelineFilterKey,
  type TimelineNode
} from '../../../../shared/timeline'
import { useStickToBottom } from '../../hooks/useStickToBottom'
import type { MatchedGroupWorktrees } from './coco-team-room-helper'
import {
  animateSvgPathWithLineTip,
  buildArcPathGeometry,
  deriveTaskSummaries,
  readStoredTimelineWidth,
  writeStoredTimelineWidth,
  type ArcPathGeometry
} from './coco-timeline-svg-helper'
import { useTimelineMotionController } from './use-timeline-motion'
import {
  CocoTimelineChangesPane,
  CocoTimelineRailLayers,
  CocoTimelineTasksPane
} from './CocoTimelineRailLayer'

export type GroupInspectorTabKey = 'timeline' | 'tasks' | 'changes'

export function CocoGroupTimelineInspector(props: {
  commanderAgentId: string
  commanderBotId?: string
  commanderName?: string
  messages: readonly BotGroupMessage[]
  activeOperationIds: ReadonlySet<string>
  observedTurnDurationsMs: ReadonlyMap<string, number>
  matchedWorktrees: MatchedGroupWorktrees
  activeWorktreeId: string | null
  activeTab: GroupInspectorTabKey
  onSelectTab: (tab: GroupInspectorTabKey) => void
  onJumpToAnchor: (anchorId: string, messageId?: string) => void
  onWorktreeAction: (worktreeId: string, action: 'chat' | 'terminal' | 'diff') => void
}): React.JSX.Element {
  const {
    commanderAgentId,
    commanderBotId,
    commanderName,
    messages,
    activeOperationIds,
    observedTurnDurationsMs,
    matchedWorktrees,
    activeWorktreeId,
    activeTab,
    onSelectTab,
    onJumpToAnchor,
    onWorktreeAction
  } = props

  const asideRef = useRef<HTMLElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const resizeCleanupRef = useRef<(() => void) | null>(null)
  const [panelWidth, setPanelWidth] = useState<number>(() => readStoredTimelineWidth())
  const [resizing, setResizing] = useState(false)
  const [filterKey, setFilterKey] = useState<TimelineFilterKey>('all')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)

  const stick = useStickToBottom<HTMLDivElement, HTMLDivElement>({
    thresholdPx: 40,
    enabled: activeTab === 'timeline'
  })

  const graph = useMemo(
    () =>
      buildGroupTimelineGraph(messages, {
        commanderBotId,
        commanderName,
        activeOperationIds,
        observedTurnDurationsMs
      }),
    [activeOperationIds, commanderBotId, commanderName, messages, observedTurnDurationsMs]
  )

  const metrics = useMemo(() => resolveTimelineRailMetrics(panelWidth), [panelWidth])

  const filteredNodes = useMemo(() => {
    if (filterKey === 'exchange') {
      return graph.nodes.filter((n) => n.isExchange)
    }
    if (filterKey === 'error') {
      return graph.nodes.filter((n) => n.isError)
    }
    return graph.nodes
  }, [filterKey, graph.nodes])

  const filteredNodeIdSet = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes])

  const errorCount = useMemo(
    () => graph.nodes.reduce((sum, node) => sum + (node.isError ? 1 : 0), 0),
    [graph.nodes]
  )

  const taskItems = useMemo(() => deriveTaskSummaries(messages, graph), [graph, messages])

  const { rowPositions, stageHeight, commanderCursor } = useTimelineMotionController({
    active: activeTab === 'timeline',
    graph,
    filteredNodes,
    activeOperationCount: activeOperationIds.size,
    metrics,
    panelWidth,
    stageRef,
    asideRef
  })

  useEffect(() => () => resizeCleanupRef.current?.(), [])

  const handleStartResize = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return
      }
      event.preventDefault()
      resizeCleanupRef.current?.()
      const asideEl = asideRef.current
      const splitEl = asideEl?.parentElement ?? null
      const startX = event.clientX
      const startW = asideEl?.getBoundingClientRect().width || panelWidth
      setResizing(true)

      const onMove = (moveEvent: MouseEvent) => {
        const splitW = splitEl?.getBoundingClientRect().width || window.innerWidth
        const nextW = clampTimelineInspectorWidth(
          startW - (moveEvent.clientX - startX),
          splitW,
          window.innerWidth
        )
        setPanelWidth(nextW)
        writeStoredTimelineWidth(nextW)
      }
      const cleanup = () => {
        setResizing(false)
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', cleanup)
        window.removeEventListener('blur', cleanup)
        if (resizeCleanupRef.current === cleanup) {
          resizeCleanupRef.current = null
        }
      }
      resizeCleanupRef.current = cleanup
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', cleanup)
      window.addEventListener('blur', cleanup)
    },
    [panelWidth]
  )

  const handleResetWidth = useCallback(() => {
    const splitW =
      asideRef.current?.parentElement?.getBoundingClientRect().width || window.innerWidth
    const resetW = clampTimelineInspectorWidth(TIMELINE_DEFAULT_WIDTH, splitW, window.innerWidth)
    setPanelWidth(resetW)
    writeStoredTimelineWidth(resetW)
  }, [])

  const trunkNodes = useMemo(
    () =>
      graph.nodes.filter(
        (node) =>
          filteredNodeIdSet.has(node.id) && node.track !== 'sub' && rowPositions.has(node.id)
      ),
    [filteredNodeIdSet, graph.nodes, rowPositions]
  )

  const visibleArcs = useMemo(() => {
    const allVisible = filteredNodes.length === graph.nodes.length
    const list: { arc: TimelineArc; geom: ArcPathGeometry }[] = []
    for (const arc of graph.arcs) {
      if (arc.kind === 'sub-branch' && !allVisible) {
        continue
      }
      const fromPos = rowPositions.get(arc.fromNodeId)
      if (!fromPos) {
        continue
      }
      const toPos = rowPositions.get(arc.toNodeId)
      const y2 = toPos ? toPos.cy : fromPos.cy
      let firstSubY: number | undefined
      if (arc.kind === 'sub-branch') {
        const firstSubNode = graph.nodes
          .slice(arc.fromIdx + 1, arc.toIdx + 1)
          .find((n) => n.track === 'sub' && rowPositions.has(n.id))
        if (firstSubNode) {
          firstSubY = rowPositions.get(firstSubNode.id)?.cy
        }
      }
      const geom = buildArcPathGeometry(arc, fromPos.cy, y2, metrics, stageHeight, firstSubY)
      if (geom) {
        list.push({ arc, geom })
      }
    }
    return list
  }, [filteredNodes.length, graph.arcs, graph.nodes, metrics, rowPositions, stageHeight])

  const handleClickNode = useCallback(
    (node: TimelineNode) => {
      setSelectedNodeId(node.id)
      onJumpToAnchor(node.jumpTargetId ?? node.anchorId, node.messageId)
      const stageEl = stageRef.current
      if (!stageEl) {
        return
      }
      const matchingArc = graph.arcs.find((a) => a.fromNodeId === node.id || a.toNodeId === node.id)
      if (!matchingArc) {
        return
      }
      const pathEl = stageEl.querySelector<SVGPathElement>(
        `path[data-arc-id="${CSS.escape(matchingArc.id)}"]`
      )
      if (pathEl) {
        animateSvgPathWithLineTip(stageEl, pathEl, { duration: 580, drawStroke: false })
      }
    },
    [graph.arcs, onJumpToAnchor]
  )

  return (
    <>
      <div className="coco-tl-resizer">
        <div
          className="coco-tl-resizer-handle"
          data-active={resizing ? 'true' : 'false'}
          role="separator"
          aria-orientation="vertical"
          aria-label="拖拽调整时间线边栏宽度"
          title="左右拖拽调整时间线边栏宽度（双击恢复默认宽度）"
          onMouseDown={handleStartResize}
          onDoubleClick={handleResetWidth}
        />
      </div>

      <aside
        ref={asideRef}
        className="coco-tl-inspector"
        data-resizing={resizing ? 'true' : 'false'}
        data-tier={metrics.tier}
        style={{ width: `${panelWidth}px` }}
        aria-label="右侧常驻时间线边栏"
      >
        <div className="coco-tl-head">
          <div className="coco-tl-tabs" role="tablist" aria-label="右侧协同检视标签">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'timeline'}
              className="coco-tl-tab"
              data-active={activeTab === 'timeline' ? 'true' : 'false'}
              onClick={() => onSelectTab('timeline')}
            >
              <span>时间线</span>
              {errorCount > 0 ? <span className="coco-tl-err-dot">{errorCount}</span> : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tasks'}
              className="coco-tl-tab"
              data-active={activeTab === 'tasks' ? 'true' : 'false'}
              onClick={() => onSelectTab('tasks')}
            >
              <span>任务</span>
              <span className="coco-tl-tab-count">{taskItems.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'changes'}
              className="coco-tl-tab"
              data-active={activeTab === 'changes' ? 'true' : 'false'}
              onClick={() => onSelectTab('changes')}
            >
              <span>改动</span>
              <span className="coco-tl-tab-count">{matchedWorktrees.worktrees.length}</span>
            </button>
          </div>
        </div>

        {activeTab === 'timeline' ? (
          <div className="coco-tl-filter-bar">
            <div className="coco-tl-filter-group">
              {graph.filterDefs.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  className="coco-tl-filter-pill"
                  data-active={filterKey === filter.key ? 'true' : 'false'}
                  data-err={filter.key === 'error' && filter.count > 0 ? 'true' : 'false'}
                  onClick={() => setFilterKey(filter.key)}
                >
                  <span>{filter.label}</span>
                  <span>{filter.count}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="coco-tl-body-wrap">
          <div ref={stick.containerRef} className="coco-tl-scroll">
            {activeTab === 'timeline' ? (
              filteredNodes.length > 0 ? (
                <div
                  ref={(el) => {
                    stageRef.current = el
                    stick.contentRef.current = el
                  }}
                  className="coco-tl-stage"
                >
                  <CocoTimelineRailLayers
                    metrics={metrics}
                    stageHeight={stageHeight}
                    trunkNodes={trunkNodes}
                    filteredNodes={filteredNodes}
                    visibleArcs={visibleArcs}
                    rowPositions={rowPositions}
                    commanderAgentId={commanderAgentId}
                    commanderName={commanderName}
                    commanderCursor={commanderCursor}
                  />

                  <div className="coco-tl-node-list">
                    {filteredNodes.map((node) => (
                      <div
                        key={node.id}
                        className="coco-tl-node-row"
                        data-tl-node-id={node.id}
                        data-state={node.state}
                        data-active={selectedNodeId === node.id ? 'true' : 'false'}
                        data-error={node.isError ? 'true' : 'false'}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleClickNode(node)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            handleClickNode(node)
                          }
                        }}
                      >
                        <div className="coco-tl-node-slot" />
                        <div className="coco-tl-node-content">
                          <div className="coco-tl-node-head">
                            <span className="coco-tl-node-title">{node.title}</span>
                            {node.durationText || node.time ? (
                              <span className="coco-tl-node-meta">
                                {node.durationText && metrics.tier !== 'compact' ? (
                                  <span
                                    className="coco-tl-node-dur"
                                    data-estimated={node.durationEstimated ? 'true' : 'false'}
                                    title={node.durationEstimated ? '历史记录估算耗时' : '实测耗时'}
                                  >
                                    {node.durationText}
                                  </span>
                                ) : null}
                                {node.time ? (
                                  <span className="coco-tl-node-time">{node.time}</span>
                                ) : null}
                              </span>
                            ) : null}
                          </div>
                          {node.subtitle ? (
                            <div className="coco-tl-node-subtitle">{node.subtitle}</div>
                          ) : null}
                          {node.body ? <div className="coco-tl-node-body">{node.body}</div> : null}
                          {node.statusText ? (
                            <div className="coco-tl-node-status-row">
                              <span className="coco-tl-status-text" data-tone={node.statusTone}>
                                {node.statusText}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="coco-tl-empty-hint">
                  {messages.length === 0
                    ? '新会话尚未产生协作记录。发送一条消息或 @ 成员后，这里会实时长出主干与并发轨迹。'
                    : '当前筛选条件下暂无事件，切换「全部」查看完整协作轨迹。'}
                </div>
              )
            ) : activeTab === 'tasks' ? (
              <CocoTimelineTasksPane taskItems={taskItems} onJumpToAnchor={onJumpToAnchor} />
            ) : (
              <CocoTimelineChangesPane
                matchedWorktrees={matchedWorktrees}
                activeWorktreeId={activeWorktreeId}
                onWorktreeAction={onWorktreeAction}
              />
            )}
          </div>

          {activeTab === 'timeline' && stick.showFollowButton ? (
            <button
              type="button"
              className="coco-tl-follow-fab"
              onClick={() => stick.scrollToBottom('smooth')}
            >
              <ArrowDown size={12} />
              <span>跟随最新</span>
            </button>
          ) : null}
        </div>
      </aside>
    </>
  )
}
