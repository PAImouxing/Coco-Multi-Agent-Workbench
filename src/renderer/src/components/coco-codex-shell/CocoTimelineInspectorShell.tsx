import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import {
  TIMELINE_DEFAULT_WIDTH,
  clampTimelineInspectorWidth,
  resolveTimelineRailMetrics,
  type TimelineArc,
  type TimelineFilterKey,
  type TimelineGraph,
  type TimelineNode
} from '../../../../shared/timeline'
import { useStickToBottom } from '../../hooks/useStickToBottom'
import {
  animateSvgPathWithLineTip,
  buildArcPathGeometry,
  readStoredTimelineWidth,
  writeStoredTimelineWidth,
  type ArcPathGeometry
} from './coco-timeline-svg-helper'
import { startTimelinePanelResize, useTimelineMotionController } from './use-timeline-motion'
import { CocoTimelineRailLayers } from './CocoTimelineRailLayer'

type TimelineStageStyle = React.CSSProperties & { '--coco-tl-rail-w': string }

export type TimelineInspectorTabDef<TTab extends string> = {
  key: TTab
  label: string
  count?: number
  showErrorBadge?: boolean
}

export type CocoTimelineInspectorShellProps<TTab extends string> = {
  graph: TimelineGraph
  tabs: readonly TimelineInspectorTabDef<TTab>[]
  timelineTabKey: TTab
  activeTab: TTab
  onSelectTab: (tab: TTab) => void
  onJumpToAnchor: (anchorId: string, messageId?: string, node?: TimelineNode) => void
  renderExtraPane: (tab: TTab) => React.ReactNode
  emptyGraphHint: string
  emptyFilterHint?: string
  activeOperationCount?: number
  commander?: {
    agentId: string
    name?: string
  }
  selectedNodeId?: string | null
  onSelectedNodeChange?: (nodeId: string | null) => void
  onJumpLinkClick?: (node: TimelineNode) => void
  ariaLabel?: string
  tablistAriaLabel?: string
}

export function CocoTimelineInspectorShell<TTab extends string>(
  props: CocoTimelineInspectorShellProps<TTab>
): React.JSX.Element {
  const {
    graph,
    tabs,
    timelineTabKey,
    activeTab,
    onSelectTab,
    onJumpToAnchor,
    renderExtraPane,
    emptyGraphHint,
    emptyFilterHint = '当前筛选条件下暂无事件，切换「全部」查看完整轨迹。',
    activeOperationCount = 0,
    commander,
    selectedNodeId: controlledSelectedNodeId,
    onSelectedNodeChange,
    onJumpLinkClick,
    ariaLabel = '右侧常驻时间线边栏',
    tablistAriaLabel = '右侧协同检视标签'
  } = props

  const asideRef = useRef<HTMLElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const resizeCleanupRef = useRef<(() => void) | null>(null)
  const [panelWidth, setPanelWidth] = useState<number>(() => readStoredTimelineWidth())
  const [resizing, setResizing] = useState(false)
  const [filterKey, setFilterKey] = useState<TimelineFilterKey>('all')
  const [internalSelectedNodeId, setInternalSelectedNodeId] = useState<string | null>(null)
  const activeSelectedNodeId =
    controlledSelectedNodeId !== undefined ? controlledSelectedNodeId : internalSelectedNodeId

  const isTimelineTab = activeTab === timelineTabKey

  // 切换方言/筛选定义不含当前 filterKey 时安全退回 all
  const effectiveFilterKey: TimelineFilterKey = useMemo(() => {
    if (graph.filterDefs.some((f) => f.key === filterKey)) {
      return filterKey
    }
    return 'all'
  }, [filterKey, graph.filterDefs])

  const stick = useStickToBottom<HTMLDivElement, HTMLDivElement>({
    thresholdPx: 40,
    enabled: isTimelineTab
  })

  const metrics = useMemo(() => resolveTimelineRailMetrics(panelWidth), [panelWidth])

  const filteredNodes = useMemo(() => {
    if (effectiveFilterKey === 'exchange') {
      return graph.nodes.filter((n) => n.isExchange)
    }
    if (effectiveFilterKey === 'error') {
      return graph.nodes.filter((n) => n.isError)
    }
    return graph.nodes
  }, [effectiveFilterKey, graph.nodes])

  const filteredNodeIdSet = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes])

  const errorCount = useMemo(
    () => graph.nodes.reduce((sum, node) => sum + (node.isError ? 1 : 0), 0),
    [graph.nodes]
  )

  const { rowPositions, stageHeight, commanderCursor } = useTimelineMotionController({
    active: isTimelineTab,
    graph,
    filteredNodes,
    activeOperationCount,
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
      setResizing(true)
      const cleanup = startTimelinePanelResize({
        startX: event.clientX,
        startW: asideEl?.getBoundingClientRect().width || panelWidth,
        splitEl: asideEl?.parentElement ?? null,
        onWidthChange: setPanelWidth,
        onEnd: () => {
          setResizing(false)
          if (resizeCleanupRef.current === cleanup) {
            resizeCleanupRef.current = null
          }
        }
      })
      resizeCleanupRef.current = cleanup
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
      if (controlledSelectedNodeId === undefined) {
        setInternalSelectedNodeId(node.id)
      }
      onSelectedNodeChange?.(node.id)
      onJumpToAnchor(node.jumpTargetId ?? node.anchorId, node.messageId, node)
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
    [controlledSelectedNodeId, graph.arcs, onJumpToAnchor, onSelectedNodeChange]
  )

  const stageStyle: TimelineStageStyle = { '--coco-tl-rail-w': `${metrics.railW}px` }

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
        data-dialect={graph.dialect}
        data-resizing={resizing ? 'true' : 'false'}
        data-tier={metrics.tier}
        style={{ width: `${panelWidth}px` }}
        aria-label={ariaLabel}
      >
        <div className="coco-tl-head">
          <div className="coco-tl-tabs" role="tablist" aria-label={tablistAriaLabel}>
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                className="coco-tl-tab"
                data-active={activeTab === tab.key ? 'true' : 'false'}
                onClick={() => onSelectTab(tab.key)}
              >
                <span>{tab.label}</span>
                {tab.showErrorBadge && errorCount > 0 ? (
                  <span className="coco-tl-err-dot">{errorCount}</span>
                ) : typeof tab.count === 'number' ? (
                  <span className="coco-tl-tab-count">{tab.count}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {isTimelineTab && graph.filterDefs.length > 0 ? (
          <div className="coco-tl-filter-bar">
            <div className="coco-tl-filter-group">
              {graph.filterDefs.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  className="coco-tl-filter-pill"
                  data-active={effectiveFilterKey === filter.key ? 'true' : 'false'}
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
            {isTimelineTab ? (
              filteredNodes.length > 0 ? (
                <div
                  ref={(el) => {
                    stageRef.current = el
                    stick.contentRef.current = el
                  }}
                  className="coco-tl-stage"
                  style={stageStyle}
                >
                  <CocoTimelineRailLayers
                    metrics={metrics}
                    stageHeight={stageHeight}
                    trunkNodes={trunkNodes}
                    filteredNodes={filteredNodes}
                    visibleArcs={visibleArcs}
                    rowPositions={rowPositions}
                    commanderAgentId={commander?.agentId}
                    commanderName={commander?.name}
                    commanderCursor={commander ? commanderCursor : undefined}
                  />

                  <div className="coco-tl-node-list">
                    {filteredNodes.map((node) => (
                      <div
                        key={node.id}
                        className="coco-tl-node-row"
                        data-tl-node-id={node.id}
                        data-state={node.state}
                        data-active={activeSelectedNodeId === node.id ? 'true' : 'false'}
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
                          {node.statusText || (onJumpLinkClick && node.jumpLabel) ? (
                            <div className="coco-tl-node-status-row">
                              {node.statusText ? (
                                <span className="coco-tl-status-text" data-tone={node.statusTone}>
                                  {node.statusText}
                                </span>
                              ) : null}
                              {onJumpLinkClick && node.jumpLabel ? (
                                <button
                                  type="button"
                                  className="coco-tl-node-jump-link"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    onJumpLinkClick(node)
                                  }}
                                >
                                  {node.jumpLabel}
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="coco-tl-empty-hint">
                  {graph.nodes.length === 0 ? emptyGraphHint : emptyFilterHint}
                </div>
              )
            ) : (
              renderExtraPane(activeTab)
            )}
          </div>

          {isTimelineTab && stick.showFollowButton ? (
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
