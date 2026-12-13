import {
  TIMELINE_DEFAULT_WIDTH,
  TIMELINE_MAX_WIDTH,
  TIMELINE_MIN_WIDTH,
  type TimelineArc,
  type TimelineArcKind,
  type TimelineRailMetrics
} from './timeline-types'

const PACKABLE_ARC_KINDS: ReadonlySet<TimelineArcKind> = new Set([
  'roundtrip',
  'pending',
  'broken',
  'retry'
])

export function packArcLanes(arcs: readonly TimelineArc[]): TimelineArc[] {
  const candidates: { index: number; start: number; end: number; span: number }[] = []

  for (let index = 0; index < arcs.length; index += 1) {
    const arc = arcs[index]
    if (!PACKABLE_ARC_KINDS.has(arc.kind)) {
      continue
    }
    const start = Math.min(arc.fromIdx, arc.toIdx)
    const end = Math.max(arc.fromIdx, arc.toIdx)
    candidates.push({ index, start, end, span: end - start })
  }

  candidates.sort((a, b) => {
    if (a.start !== b.start) {
      return a.start - b.start
    }
    if (a.span !== b.span) {
      return b.span - a.span
    }
    return a.index - b.index
  })

  const laneEnds: [number, number] = [-Infinity, -Infinity]
  const assignedLanes = new Map<number, 0 | 1>()

  for (const item of candidates) {
    let lane: 0 | 1
    if (item.start >= laneEnds[0]) {
      lane = 0
    } else if (item.start >= laneEnds[1]) {
      lane = 1
    } else {
      // Max 2 lanes: when 3+ arcs overlap simultaneously, place in the lane finishing earliest.
      lane = laneEnds[0] <= laneEnds[1] ? 0 : 1
    }
    laneEnds[lane] = Math.max(laneEnds[lane], item.end)
    assignedLanes.set(item.index, lane)
  }

  return arcs.map((arc, index) => ({
    ...arc,
    lane: assignedLanes.get(index) ?? 0
  }))
}

export function resolveTimelineRailMetrics(panelWidth: number): TimelineRailMetrics {
  if (panelWidth <= 256) {
    return {
      tier: 'compact',
      railW: 64,
      commanderX: 11,
      trunkX: 27,
      laneXs: [45, 56],
      subX: 46,
      rowCyOffset: 14
    }
  }
  if (panelWidth <= 366) {
    return {
      tier: 'standard',
      railW: 84,
      commanderX: 13,
      trunkX: 32,
      laneXs: [56, 73],
      subX: 57,
      rowCyOffset: 16
    }
  }
  return {
    tier: 'wide',
    railW: 112,
    commanderX: 17,
    trunkX: 40,
    laneXs: [70, 95],
    subX: 72,
    rowCyOffset: 16
  }
}

export function clampTimelineInspectorWidth(
  width: number,
  splitWidth: number,
  viewportWidth: number
): number {
  const safeWidth = Number.isFinite(width) ? width : TIMELINE_DEFAULT_WIDTH
  const safeViewportCap = Number.isFinite(viewportWidth)
    ? Math.floor(viewportWidth * 0.5)
    : TIMELINE_MAX_WIDTH
  const safeSplitCap = Number.isFinite(splitWidth)
    ? Math.max(TIMELINE_MIN_WIDTH, Math.floor(splitWidth - 360))
    : TIMELINE_MAX_WIDTH
  const maxAllowed = Math.max(
    TIMELINE_MIN_WIDTH,
    Math.min(TIMELINE_MAX_WIDTH, safeViewportCap, safeSplitCap)
  )
  return Math.min(maxAllowed, Math.max(TIMELINE_MIN_WIDTH, Math.round(safeWidth)))
}

export function formatTimelineDuration(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) {
    return ''
  }
  if (ms < 1000) {
    return '<1s'
  }
  const totalSeconds = Math.floor(ms / 1000)
  if (ms < 60_000) {
    return `${totalSeconds}s`
  }
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (seconds === 0) {
    return `${minutes} 分钟`
  }
  return `${minutes}m${seconds}s`
}

export function formatTimelineClock(ts: number | null | undefined): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts)) {
    return ''
  }
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}
