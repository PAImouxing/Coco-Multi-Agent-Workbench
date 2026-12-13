import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  clampTimelineInspectorWidth,
  diffTimelineTransitions,
  type TimelineGraph,
  type TimelineNode,
  type TimelineRailMetrics
} from '../../../../shared/timeline'
import {
  animateSvgPathWithLineTip,
  prefersReducedMotion,
  writeStoredTimelineWidth,
  type TimelineNodePosition
} from './coco-timeline-svg-helper'

export function startTimelinePanelResize(params: {
  startX: number
  startW: number
  splitEl: HTMLElement | null
  onWidthChange: (nextW: number) => void
  onEnd: () => void
}): () => void {
  const { startX, startW, splitEl, onWidthChange, onEnd } = params
  const onMove = (moveEvent: MouseEvent) => {
    const splitW = splitEl?.getBoundingClientRect().width || window.innerWidth
    const nextW = clampTimelineInspectorWidth(
      startW - (moveEvent.clientX - startX),
      splitW,
      window.innerWidth
    )
    onWidthChange(nextW)
    writeStoredTimelineWidth(nextW)
  }
  const cleanup = () => {
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', cleanup)
    window.removeEventListener('blur', cleanup)
    onEnd()
  }
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', cleanup)
  window.addEventListener('blur', cleanup)
  return cleanup
}

export function useTimelineMotionController(params: {
  active: boolean
  graph: TimelineGraph
  filteredNodes: readonly TimelineNode[]
  activeOperationCount: number
  metrics: TimelineRailMetrics
  panelWidth: number
  stageRef: RefObject<HTMLDivElement | null>
  asideRef: RefObject<HTMLElement | null>
}) {
  const {
    active,
    graph,
    filteredNodes,
    activeOperationCount,
    metrics,
    panelWidth,
    stageRef,
    asideRef
  } = params
  const prevGraphRef = useRef<TimelineGraph | null>(null)
  const activeTimersRef = useRef<number[]>([])
  const activeCancelsRef = useRef<(() => void)[]>([])

  const [rowPositions, setRowPositions] = useState<ReadonlyMap<string, TimelineNodePosition>>(
    () => new Map()
  )
  const [stageHeight, setStageHeight] = useState(80)
  const [commanderCursor, setCommanderCursor] = useState<{
    y: number
    visible: boolean
    longGlide: boolean
    live: boolean
  }>({ y: 16, visible: false, longGlide: false, live: false })

  const clearScheduledMotion = useCallback(() => {
    for (const timer of activeTimersRef.current) {
      window.clearTimeout(timer)
    }
    activeTimersRef.current = []
    for (const cancel of activeCancelsRef.current) {
      cancel()
    }
    activeCancelsRef.current = []
  }, [])

  useEffect(() => () => clearScheduledMotion(), [clearScheduledMotion])

  const measureRows = useCallback(() => {
    const stageEl = stageRef.current
    if (!stageEl) {
      return
    }
    const stageRect = stageEl.getBoundingClientRect()
    if (stageRect.height < 4) {
      return
    }
    const rows = stageEl.querySelectorAll<HTMLElement>('.coco-tl-node-row')
    const nextMap = new Map<string, TimelineNodePosition>()
    rows.forEach((row) => {
      const id = row.dataset.tlNodeId
      if (!id) {
        return
      }
      const rect = row.getBoundingClientRect()
      nextMap.set(id, {
        cy: rect.top - stageRect.top + metrics.rowCyOffset,
        top: rect.top - stageRect.top,
        height: rect.height
      })
    })
    setRowPositions(nextMap)
    setStageHeight(Math.max(stageRect.height, 80))
  }, [metrics.rowCyOffset, stageRef])

  useLayoutEffect(() => {
    if (!active) {
      return
    }
    measureRows()
    const stageEl = stageRef.current
    const asideEl = asideRef.current
    if (typeof ResizeObserver === 'undefined' || !stageEl) {
      return
    }
    const observer = new ResizeObserver(() => measureRows())
    observer.observe(stageEl)
    if (asideEl) {
      observer.observe(asideEl)
    }
    return () => observer.disconnect()
  }, [active, asideRef, filteredNodes, measureRows, panelWidth, stageRef])

  useEffect(() => {
    if (!active) {
      return
    }
    const prev = prevGraphRef.current
    const plan = diffTimelineTransitions(prev, graph)
    prevGraphRef.current = graph

    const targetPos = plan.commanderTargetNodeId
      ? rowPositions.get(plan.commanderTargetNodeId)
      : undefined
    if (!targetPos) {
      setCommanderCursor((cur) => (cur.visible ? { ...cur, visible: false } : cur))
      return
    }

    const stageEl = stageRef.current
    if (plan.isInitialHydration || prefersReducedMotion() || !stageEl) {
      setCommanderCursor({
        y: targetPos.cy,
        visible: true,
        longGlide: false,
        live: activeOperationCount > 0
      })
      return
    }

    clearScheduledMotion()

    const leadNodeId = plan.commanderLeadLineTrunkNodeId
    const leadSeg = leadNodeId
      ? stageEl.querySelector<SVGPathElement>(`path[data-trunk-to="${CSS.escape(leadNodeId)}"]`)
      : null
    const hasSubGrowth = plan.addedNodeIds.some((id) =>
      graph.nodes.some((n) => n.id === id && n.track === 'sub')
    )
    if (leadSeg) {
      activeCancelsRef.current.push(
        animateSvgPathWithLineTip(stageEl, leadSeg, { duration: hasSubGrowth ? 240 : 180 })
      )
    }
    for (const arcId of plan.openedArcIds) {
      const pathEl = stageEl.querySelector<SVGPathElement>(
        `path[data-arc-id="${CSS.escape(arcId)}"]`
      )
      if (pathEl) {
        activeCancelsRef.current.push(
          animateSvgPathWithLineTip(stageEl, pathEl, { duration: 420, startFrac: 0, endFrac: 0.52 })
        )
      }
    }
    for (const arcId of plan.completedArcIds) {
      const pathEl = stageEl.querySelector<SVGPathElement>(
        `path[data-arc-id="${CSS.escape(arcId)}"]`
      )
      if (pathEl) {
        activeCancelsRef.current.push(
          animateSvgPathWithLineTip(stageEl, pathEl, { duration: 460, startFrac: 0.52, endFrac: 1 })
        )
      }
    }
    for (const arcId of plan.addedInstantArcIds) {
      const pathEl = stageEl.querySelector<SVGPathElement>(
        `path[data-arc-id="${CSS.escape(arcId)}"]`
      )
      if (pathEl) {
        activeCancelsRef.current.push(
          animateSvgPathWithLineTip(stageEl, pathEl, { duration: 380, startFrac: 0, endFrac: 1 })
        )
      }
    }

    const followDelay = leadSeg ? (hasSubGrowth ? 190 : 130) : 0
    const timer = window.setTimeout(() => {
      setCommanderCursor({
        y: targetPos.cy,
        visible: true,
        longGlide: hasSubGrowth,
        live: activeOperationCount > 0
      })
    }, followDelay)
    activeTimersRef.current.push(timer)
  }, [active, activeOperationCount, clearScheduledMotion, graph, rowPositions, stageRef])

  return { rowPositions, stageHeight, commanderCursor }
}
