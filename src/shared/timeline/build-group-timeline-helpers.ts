import type { BotGroupMessage, BotGroupTurn } from '../bots/bot-group-schema'
import { formatTimelineDuration } from './pack-arc-lanes'
import type {
  TimelineArc,
  TimelineFilterDef,
  TimelineNode,
  TimelineNodeState,
  TimelineTone
} from './timeline-types'

export { appendRemoteAskNodes, resolveRemoteAskBody } from './build-group-timeline-remote-asks'

export type BuildGroupTimelineGraphOptions = {
  commanderBotId?: string
  commanderName?: string
  activeOperationIds?: ReadonlySet<string>
  observedTurnDurationsMs?: ReadonlyMap<string, number> | Readonly<Record<string, number>>
}

export function getObservedDurationMs(
  observed: BuildGroupTimelineGraphOptions['observedTurnDurationsMs'],
  operationId: string
): number | undefined {
  if (!observed) {
    return undefined
  }
  if (observed instanceof Map) {
    return observed.get(operationId)
  }
  if ('get' in observed && typeof observed.get === 'function') {
    const mapValue: unknown = observed.get(operationId)
    return typeof mapValue === 'number' ? mapValue : undefined
  }
  const value: unknown = Object.hasOwn(observed, operationId)
    ? Reflect.get(observed, operationId)
    : undefined
  return typeof value === 'number' ? value : undefined
}

export type ResolvedTimelineDuration = {
  durationText: string
  durationEstimated: boolean
}

export function resolveTurnDuration(params: {
  turn: BotGroupTurn
  observedTurnDurationsMs?: BuildGroupTimelineGraphOptions['observedTurnDurationsMs']
  upstreamCreatedAt?: number
  messageCreatedAt?: number
}): ResolvedTimelineDuration | undefined {
  const { turn, observedTurnDurationsMs, upstreamCreatedAt, messageCreatedAt } = params

  if (
    typeof turn.startedAt === 'number' &&
    Number.isFinite(turn.startedAt) &&
    turn.startedAt >= 0 &&
    typeof turn.completedAt === 'number' &&
    Number.isFinite(turn.completedAt) &&
    turn.completedAt >= turn.startedAt
  ) {
    const formatted = formatTimelineDuration(turn.completedAt - turn.startedAt)
    return formatted ? { durationText: formatted, durationEstimated: false } : undefined
  }

  const observedMs = getObservedDurationMs(observedTurnDurationsMs, turn.operationId)
  if (typeof observedMs === 'number' && Number.isFinite(observedMs) && observedMs >= 0) {
    const formatted = formatTimelineDuration(observedMs)
    return formatted ? { durationText: formatted, durationEstimated: false } : undefined
  }

  if (
    typeof upstreamCreatedAt === 'number' &&
    Number.isFinite(upstreamCreatedAt) &&
    typeof messageCreatedAt === 'number' &&
    Number.isFinite(messageCreatedAt) &&
    upstreamCreatedAt < messageCreatedAt
  ) {
    const formatted = formatTimelineDuration(messageCreatedAt - upstreamCreatedAt)
    return formatted ? { durationText: `~${formatted}`, durationEstimated: true } : undefined
  }

  return undefined
}

export function buildFilterDefs(nodes: readonly TimelineNode[]): TimelineFilterDef[] {
  let exchangeCount = 0
  let errorCount = 0
  for (const node of nodes) {
    if (node.isExchange) {
      exchangeCount += 1
    }
    if (node.isError) {
      errorCount += 1
    }
  }
  return [
    { key: 'all', label: '全部', count: nodes.length },
    { key: 'exchange', label: '互发', count: exchangeCount },
    { key: 'error', label: '出错', count: errorCount }
  ]
}

export function resolveTurnBody(turn: BotGroupTurn): string {
  if (turn.error) {
    return turn.error
  }
  if (turn.failure) {
    return turn.failure.code
  }
  const reply = turn.reply?.trim()
  const answer = turn.answer?.trim()
  if (reply && answer && !reply.includes(answer)) {
    return `${reply}\n\n${answer}`
  }
  return reply || answer || ''
}

export function resolveTurnSubtitle(
  msg: BotGroupMessage,
  turn: BotGroupTurn,
  options?: BuildGroupTimelineGraphOptions
): string | undefined {
  if (msg.requester?.told) {
    return `同步自 ${msg.requester.name}`
  }
  if (msg.requester) {
    return `回应 ${msg.requester.name}`
  }
  if (msg.answeredBy) {
    return `收到 ${msg.answeredBy.name} 回复`
  }
  if (msg.hopEscalation) {
    return '循环熔断诊断'
  }
  if (msg.hopResume) {
    return '人工恢复续跑'
  }
  if (options?.commanderBotId && turn.botId === options.commanderBotId) {
    return options.commanderName ? `总指挥 · ${options.commanderName}` : '总指挥'
  }
  return undefined
}

export function appendSubWorkerNodes(params: {
  msg: BotGroupMessage
  turn: BotGroupTurn
  turnIdx: number
  turnNodeId: string
  time: string
  isErr: boolean
  isRunning: boolean
  nodes: TimelineNode[]
  rawArcs: TimelineArc[]
}): void {
  const { msg, turn, turnIdx, turnNodeId, time, isErr, isRunning, nodes, rawArcs } = params
  const dispatches = turn.workerDispatchIds ?? []
  if (dispatches.length === 0) {
    return
  }

  const state: TimelineNodeState = isErr ? 'error' : isRunning ? 'running' : 'done'
  const statusTone: TimelineTone = isErr ? 'err' : isRunning ? 'wait' : 'alt'
  const firstDispatchId = dispatches[0]
  const firstSubIdx = nodes.length
  nodes.push({
    id: `sub:${msg.id}:${turn.operationId}:${firstDispatchId}`,
    anchorId: firstDispatchId,
    kind: 'sub-worker',
    track: 'sub',
    title: `子任务 ${firstDispatchId}`,
    body: `由 ${turn.botName} 派发`,
    time,
    agent: turn.agent,
    state,
    statusTone,
    isExchange: false,
    isError: isErr,
    messageId: msg.id,
    operationId: turn.operationId,
    createdAt: msg.createdAt
  })

  let lastSubIdx = firstSubIdx
  let foldBadge: string | undefined

  if (dispatches.length === 2) {
    const secondDispatchId = dispatches[1]
    lastSubIdx = nodes.length
    nodes.push({
      id: `sub:${msg.id}:${turn.operationId}:${secondDispatchId}`,
      anchorId: secondDispatchId,
      kind: 'sub-worker',
      track: 'sub',
      title: `子任务 ${secondDispatchId}`,
      body: `由 ${turn.botName} 派发`,
      time,
      agent: turn.agent,
      state,
      statusTone,
      isExchange: false,
      isError: isErr,
      messageId: msg.id,
      operationId: turn.operationId,
      createdAt: msg.createdAt
    })
  } else if (dispatches.length > 2) {
    const extra = dispatches.length - 1
    foldBadge = `+${extra}`
    lastSubIdx = nodes.length
    nodes.push({
      id: `sub-fold:${msg.id}:${turn.operationId}`,
      anchorId: dispatches[1],
      kind: 'sub-fold',
      track: 'sub',
      title: `其余 ${extra} 个子任务`,
      body: `由 ${turn.botName} 合并折叠`,
      time,
      agent: turn.agent,
      state,
      statusTone: 'alt',
      isExchange: false,
      isError: false,
      foldBadge,
      messageId: msg.id,
      operationId: turn.operationId,
      createdAt: msg.createdAt
    })
  }

  rawArcs.push({
    id: `arc:sub:${msg.id}:${turn.operationId}`,
    kind: 'sub-branch',
    fromIdx: turnIdx,
    toIdx: lastSubIdx,
    fromNodeId: turnNodeId,
    toNodeId: nodes[lastSubIdx].id,
    agent: turn.agent,
    tone: 'alt',
    foldBadge,
    lane: 0,
    progress: 'complete'
  })
}
