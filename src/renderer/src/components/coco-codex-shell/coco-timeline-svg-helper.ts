import type { BotGroupMessage } from '../../../../shared/bots/bot-group-schema'
import {
  TIMELINE_DEFAULT_WIDTH,
  type TimelineArc,
  type TimelineGraph,
  type TimelineRailMetrics
} from '../../../../shared/timeline'

const WIDTH_STORAGE_KEY = 'coco.timeline.inspectorWidth'

export type TimelineNodePosition = {
  cy: number
  top: number
  height: number
}

export type TimelineTaskSummaryItem = {
  id: string
  title: string
  detail: string
  badge: string
  tone: 'ok' | 'wait' | 'err' | 'warn'
  anchorId: string
  messageId?: string
}

export type ArcPathGeometry = {
  d: string
  dashed?: string
  overlayX: number
  overlayY: number
  secondaryOverlayY?: number
}

export function readStoredTimelineWidth(): number {
  try {
    const raw = window.localStorage.getItem(WIDTH_STORAGE_KEY)
    if (!raw) {
      return TIMELINE_DEFAULT_WIDTH
    }
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : TIMELINE_DEFAULT_WIDTH
  } catch {
    return TIMELINE_DEFAULT_WIDTH
  }
}

export function writeStoredTimelineWidth(width: number): void {
  try {
    window.localStorage.setItem(WIDTH_STORAGE_KEY, String(Math.round(width)))
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function animateSvgPathWithLineTip(
  stageEl: HTMLElement,
  pathEl: SVGPathElement,
  opts: {
    duration: number
    startFrac?: number
    endFrac?: number
    drawStroke?: boolean
    onDone?: () => void
  }
): () => void {
  const tipLayer = stageEl.querySelector('.coco-tl-tip-layer')
  if (prefersReducedMotion() || !tipLayer || typeof pathEl.getTotalLength !== 'function') {
    opts.onDone?.()
    return () => {}
  }

  const totalLen = pathEl.getTotalLength()
  if (!Number.isFinite(totalLen) || totalLen < 4) {
    opts.onDone?.()
    return () => {}
  }

  const startFrac = opts.startFrac ?? 0
  const endFrac = opts.endFrac ?? 1
  const drawStroke = opts.drawStroke !== false
  const origDash = pathEl.dataset.origDash ?? ''
  const strokeColor = getComputedStyle(pathEl).stroke || 'currentColor'

  if (drawStroke) {
    pathEl.style.strokeDasharray = `${totalLen}`
    pathEl.style.strokeDashoffset = `${totalLen * (1 - startFrac)}`
  }

  const ns = 'http://www.w3.org/2000/svg'
  const tipHost = document.createElement('div')
  tipHost.className = 'coco-tl-line-tip'
  const tipSvg = document.createElementNS(ns, 'svg')
  tipSvg.setAttribute('viewBox', '-8 -7 16 14')
  const tipPath = document.createElementNS(ns, 'path')
  tipPath.setAttribute('d', 'M -4.2 -3.4 L 0.8 0 L -4.2 3.4')
  tipPath.setAttribute('fill', 'none')
  tipPath.setAttribute('stroke', strokeColor)
  tipPath.setAttribute('stroke-width', '1.7')
  tipPath.setAttribute('stroke-linecap', 'round')
  tipPath.setAttribute('stroke-linejoin', 'round')
  tipSvg.appendChild(tipPath)
  tipHost.appendChild(tipSvg)
  tipLayer.appendChild(tipHost)

  let rafId = 0
  let cancelled = false
  const t0 = performance.now()

  const step = (now: number) => {
    if (cancelled) {
      return
    }
    const raw = Math.min(1, (now - t0) / opts.duration)
    const eased = 1 - (1 - raw) ** 3
    const frac = startFrac + (endFrac - startFrac) * eased
    const dist = Math.max(0, Math.min(totalLen, totalLen * frac))
    const pt = pathEl.getPointAtLength(dist)
    const ahead = pathEl.getPointAtLength(Math.min(totalLen, dist + 1.8))
    const behind = pathEl.getPointAtLength(Math.max(0, dist - 1.8))
    const angle = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI
    const opacity = raw < 0.08 ? raw / 0.08 : raw > 0.86 ? Math.max(0, (1 - raw) / 0.14) : 1

    tipHost.style.opacity = opacity.toFixed(3)
    tipHost.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg)`
    if (drawStroke) {
      pathEl.style.strokeDashoffset = `${Math.max(0, totalLen * (1 - frac)).toFixed(1)}`
    }

    if (raw < 1) {
      rafId = requestAnimationFrame(step)
    } else {
      tipHost.remove()
      if (drawStroke && endFrac >= 0.99) {
        pathEl.style.strokeDasharray = origDash
        pathEl.style.strokeDashoffset = ''
      }
      opts.onDone?.()
    }
  }

  rafId = requestAnimationFrame(step)
  return () => {
    cancelled = true
    cancelAnimationFrame(rafId)
    tipHost.remove()
    if (drawStroke) {
      pathEl.style.strokeDasharray = origDash
      pathEl.style.strokeDashoffset = ''
    }
  }
}

export function buildArcPathGeometry(
  arc: TimelineArc,
  y1: number,
  y2: number,
  metrics: TimelineRailMetrics,
  totalHeight: number,
  optsFirstSubY?: number
): ArcPathGeometry | null {
  const { trunkX, laneXs, subX, railW } = metrics
  if (arc.kind === 'roundtrip' && y2 > y1 + 4) {
    const lx = laneXs[arc.lane] ?? laneXs[0]
    const spanY = y2 - y1
    const dx = Math.max(8, lx - trunkX)
    const r = Math.min(10, dx * 0.55, spanY * 0.24)
    const d = `M ${trunkX} ${y1} L ${lx - r} ${y1} Q ${lx} ${y1}, ${lx} ${y1 + r} L ${lx} ${y2 - r} Q ${lx} ${y2}, ${lx - r} ${y2} L ${trunkX} ${y2}`
    return {
      d,
      dashed: arc.tone === 'wait' ? '4 3' : undefined,
      overlayX: lx,
      overlayY: (y1 + y2) / 2
    }
  }
  if (arc.kind === 'retry' && y2 > y1 + 4) {
    const isCompact = railW <= 86
    const lx = isCompact ? laneXs[0] - 2 : laneXs[0] + 6
    const spanY = y2 - y1
    const dx = Math.max(8, lx - trunkX)
    const r = Math.min(9, dx * 0.55, spanY * 0.24)
    const d = `M ${trunkX} ${y1} L ${lx - r} ${y1} Q ${lx} ${y1}, ${lx} ${y1 + r} L ${lx} ${y2 - r} Q ${lx} ${y2}, ${lx - r} ${y2} L ${trunkX} ${y2}`
    return { d, dashed: '4 3', overlayX: lx, overlayY: (y1 + y2) / 2 }
  }
  if (arc.kind === 'broken') {
    const bx = laneXs[arc.lane] ?? laneXs[0]
    // 跨节点失效断弧（如 stale verify -> 后续代码变更）走虚线主弧并在中点上下分排 × 与「已过期」胶囊
    if (arc.toNodeId !== arc.fromNodeId && y2 > y1 + 4) {
      const bend = Math.min(18, (y2 - y1) * 0.28)
      const d = `M ${trunkX} ${y1} C ${bx} ${y1 + 2}, ${bx} ${y1 + bend}, ${bx} ${y1 + bend + 2} L ${bx} ${y2 - bend - 2} C ${bx} ${y2 - bend}, ${bx} ${y2 - 2}, ${trunkX} ${y2}`
      const midY = (y1 + y2) / 2
      return {
        d,
        dashed: '4 3',
        overlayX: bx,
        overlayY: Math.max(y1 + 14, midY - 12),
        secondaryOverlayY: midY + 11
      }
    }
    const by = y1 + 18
    const d = `M ${trunkX} ${y1} C ${bx - 9} ${y1 + 1}, ${bx} ${y1 + 6}, ${bx} ${by}`
    return {
      d,
      overlayX: bx,
      overlayY: by,
      secondaryOverlayY: arc.durationText ? by + 18 : undefined
    }
  }
  if (arc.kind === 'inbound') {
    const ix = laneXs[0]
    const d = `M ${ix} ${y1 - 22} C ${ix} ${y1 - 8}, ${ix - 8} ${y1 - 2}, ${trunkX} ${y1}`
    return { d, overlayX: ix, overlayY: y1 - 22 }
  }
  if (arc.kind === 'outbound') {
    const ox = laneXs[0]
    const d = `M ${trunkX} ${y1} C ${ox - 8} ${y1 + 2}, ${ox} ${y1 + 8}, ${ox} ${y1 + 20}`
    return { d, overlayX: ox, overlayY: y1 + 22 }
  }
  if (arc.kind === 'pending') {
    const px = laneXs[arc.lane] ?? laneXs[0]
    const endY = Math.min(totalHeight - 16, Math.max(y2, y1 + 38))
    const d = `M ${trunkX} ${y1} C ${px} ${y1 + 2}, ${px} ${y1 + 12}, ${px} ${y1 + 16} L ${px} ${endY}`
    return { d, dashed: '3.5 3.5', overlayX: px, overlayY: y1 + 18 }
  }
  if (arc.kind === 'sub-branch' && y2 >= y1) {
    const firstSubY = optsFirstSubY ?? Math.min(y2, y1 + 36)
    const forkY = Math.max(y1 + 12, Math.min(firstSubY - 14, y1 + 22))
    const d = `M ${trunkX} ${forkY} C ${subX - 9} ${forkY + 2}, ${subX} ${forkY + 8}, ${subX} ${firstSubY} L ${subX} ${y2}`
    return { d, dashed: '3 3', overlayX: subX, overlayY: y2 }
  }
  return null
}

export function deriveTaskSummaries(
  messages: readonly BotGroupMessage[],
  graph: TimelineGraph
): TimelineTaskSummaryItem[] {
  const items: TimelineTaskSummaryItem[] = []
  for (const node of graph.nodes) {
    if (node.kind === 'sub-worker' || node.kind === 'sub-fold') {
      items.push({
        id: node.id,
        title: node.title,
        detail: node.body || '并行子任务执行中',
        badge: node.state === 'error' ? '出错' : node.state === 'running' ? '进行中' : '已完成',
        tone: node.state === 'error' ? 'err' : node.state === 'running' ? 'wait' : 'ok',
        anchorId: node.anchorId,
        messageId: node.messageId
      })
    } else if (node.kind === 'approval') {
      items.push({
        id: node.id,
        title: node.title,
        detail: node.body,
        badge: node.state === 'done' ? '已恢复' : '待确认',
        tone: node.state === 'done' ? 'ok' : 'warn',
        anchorId: node.anchorId,
        messageId: node.messageId
      })
    } else if (node.kind === 'turn' && (node.state === 'running' || node.state === 'error')) {
      items.push({
        id: node.id,
        title: node.title,
        detail: node.body || node.subtitle || '正在处理当前群聊请求',
        badge: node.state === 'error' ? '出错' : '运行中',
        tone: node.state === 'error' ? 'err' : 'wait',
        anchorId: node.anchorId,
        messageId: node.messageId
      })
    }
  }
  if (items.length === 0 && messages.length > 0) {
    for (const node of graph.nodes) {
      if (node.kind === 'remote-ask' && (node.state === 'waiting' || node.state === 'error')) {
        items.push({
          id: node.id,
          title: node.title,
          detail: node.body,
          badge: node.statusText ?? (node.isError ? '未送达' : '等待回复'),
          tone: node.isError ? 'err' : 'wait',
          anchorId: node.anchorId,
          messageId: node.messageId
        })
      }
    }
  }
  return items
}

export function focusTimelineAnchorInContainer(
  container: HTMLElement | null,
  anchorId: string
): boolean {
  if (!container || !anchorId) {
    return false
  }
  const target = container.querySelector<HTMLElement>(`[data-tl-anchor="${CSS.escape(anchorId)}"]`)
  if (!target) {
    return false
  }
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  target.classList.remove('coco-tl-anchor-flash')
  void target.offsetWidth
  target.classList.add('coco-tl-anchor-flash')
  window.setTimeout(() => target.classList.remove('coco-tl-anchor-flash'), 1400)
  return true
}
