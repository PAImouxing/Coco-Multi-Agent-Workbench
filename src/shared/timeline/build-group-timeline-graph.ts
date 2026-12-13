import type { BotGroupMessage } from '../bots/bot-group-schema'
import { formatTimelineClock, packArcLanes } from './pack-arc-lanes'
import {
  appendRemoteAskNodes,
  appendSubWorkerNodes,
  buildFilterDefs,
  resolveTurnBody,
  resolveTurnDuration,
  resolveTurnSubtitle,
  type BuildGroupTimelineGraphOptions
} from './build-group-timeline-helpers'
import type {
  TimelineArc,
  TimelineGraph,
  TimelineNode,
  TimelineNodeState,
  TimelineTone
} from './timeline-types'

export type { BuildGroupTimelineGraphOptions }

export function buildGroupTimelineGraph(
  messages: readonly BotGroupMessage[],
  options?: BuildGroupTimelineGraphOptions
): TimelineGraph {
  if (messages.length === 0) {
    return {
      dialect: 'group',
      nodes: [],
      arcs: [],
      filterDefs: buildFilterDefs([])
    }
  }

  const nodes: TimelineNode[] = []
  const rawArcs: TimelineArc[] = []
  const lastNodeIdxByBotId = new Map<string, number>()
  const lastNodeIdxByBotName = new Map<string, number>()
  const failedOrCancelledBotIdsInRound = new Set<string>()
  let lastOwnerIdx: number | undefined
  let lastBotTurnIdx: number | undefined
  let lastTrunkIdx: number | undefined

  const lookupBotIdx = (botId?: string, botName?: string): number | undefined => {
    if (botId) {
      const byId = lastNodeIdxByBotId.get(botId)
      if (byId !== undefined) {
        return byId
      }
    }
    if (botName) {
      const byName = lastNodeIdxByBotName.get(botName.toLowerCase())
      if (byName !== undefined) {
        return byName
      }
    }
    return undefined
  }

  for (const msg of messages) {
    const time = formatTimelineClock(msg.createdAt)
    let messageAnchorIdx: number | undefined

    if (msg.author.kind === 'owner') {
      const userIdx = nodes.length
      nodes.push({
        id: `user:${msg.id}`,
        anchorId: msg.id,
        kind: 'user',
        track: 'trunk',
        title: '你',
        body: msg.text,
        time,
        agent: 'owner',
        state: 'done',
        statusTone: 'ok',
        isExchange: false,
        isError: false,
        messageId: msg.id,
        createdAt: msg.createdAt
      })
      messageAnchorIdx = userIdx
      lastOwnerIdx = userIdx
      lastTrunkIdx = userIdx
      failedOrCancelledBotIdsInRound.clear()
    }

    if (typeof msg.pausedAfter === 'number' && msg.pausedAfter > 0) {
      const approvalIdx = nodes.length
      nodes.push({
        id: `approval:${msg.id}`,
        anchorId: msg.id,
        kind: 'approval',
        track: 'trunk',
        title: msg.pausedResumed ? '已恢复接力' : '循环熔断暂停',
        subtitle: `已达 ${msg.pausedAfter} 跳上限`,
        body: msg.text || `自动接力达到 ${msg.pausedAfter} 跳，等待人工确认`,
        time,
        agent: options?.commanderName ?? 'commander',
        state: msg.pausedResumed ? 'done' : 'waiting',
        statusText: msg.pausedResumed ? '已恢复' : '待确认',
        statusTone: 'warn',
        isExchange: true,
        isError: false,
        messageId: msg.id,
        createdAt: msg.createdAt
      })
      if (messageAnchorIdx === undefined) {
        messageAnchorIdx = approvalIdx
      }
      lastTrunkIdx = approvalIdx
    }

    for (const turn of msg.turns) {
      const isCancelled = Boolean(turn.cancelled) || turn.failure?.code === 'groupTurnInactive'
      const isErr = !isCancelled && Boolean(turn.error || turn.failure)
      const isRunning =
        !isErr &&
        !isCancelled &&
        ((turn.reply === undefined && !turn.answer && !turn.revoked) ||
          Boolean(options?.activeOperationIds?.has(turn.operationId)))
      const hasExchangeRelation = Boolean(
        msg.requester ||
        msg.answeredBy ||
        msg.mentioned ||
        (turn.mailed && turn.mailed.length > 0) ||
        (turn.handedOff && turn.handedOff.length > 0)
      )

      let state: TimelineNodeState
      let statusTone: TimelineTone
      let statusText: string | undefined
      if (isErr) {
        state = 'error'
        statusTone = 'err'
        statusText = '出错'
      } else if (isCancelled) {
        state = 'cancelled'
        statusTone = 'muted'
        statusText = '已取消'
      } else if (isRunning) {
        state = 'running'
        statusTone = 'wait'
        statusText = '运行中'
      } else if (turn.revoked) {
        state = 'skipped'
        statusTone = 'muted'
        statusText = '已撤回'
      } else {
        state = 'done'
        statusTone = 'ok'
      }

      const measuredDuration = resolveTurnDuration({
        turn,
        observedTurnDurationsMs: options?.observedTurnDurationsMs
      })
      const turnIdx = nodes.length
      const turnNodeId = `turn:${msg.id}:${turn.operationId}`

      nodes.push({
        id: turnNodeId,
        anchorId: turn.operationId,
        kind: 'turn',
        track: 'trunk',
        title: turn.botName,
        subtitle: resolveTurnSubtitle(msg, turn, options),
        body: resolveTurnBody(turn),
        time,
        agent: turn.agent,
        state,
        statusText,
        statusTone,
        isExchange: hasExchangeRelation,
        isError: isErr,
        provenUnsent: isErr ? false : undefined,
        messageId: msg.id,
        operationId: turn.operationId,
        createdAt: msg.createdAt,
        durationText: measuredDuration?.durationText,
        durationEstimated: measuredDuration?.durationEstimated
      })

      if (hasExchangeRelation) {
        let upstreamIdx: number | undefined
        if (msg.requester) {
          upstreamIdx = lookupBotIdx(msg.requester.id, msg.requester.name)
        } else if (msg.answeredBy) {
          upstreamIdx = lookupBotIdx(msg.answeredBy.id, msg.answeredBy.name)
        } else if (msg.mentioned) {
          upstreamIdx =
            msg.author.kind === 'bot'
              ? (lookupBotIdx(msg.author.id, msg.author.name) ?? lastBotTurnIdx)
              : lastBotTurnIdx
        }

        if (upstreamIdx !== undefined && upstreamIdx !== turnIdx) {
          const upstreamNode = nodes[upstreamIdx]
          const arcDuration =
            measuredDuration ??
            resolveTurnDuration({
              turn,
              observedTurnDurationsMs: options?.observedTurnDurationsMs,
              upstreamCreatedAt: upstreamNode.createdAt,
              messageCreatedAt: msg.createdAt
            })
          const baseArc = {
            id: `arc:turn:${msg.id}:${turn.operationId}`,
            fromIdx: upstreamIdx,
            toIdx: turnIdx,
            fromNodeId: upstreamNode.id,
            toNodeId: turnNodeId,
            agent: turn.agent,
            lane: 0 as const
          }

          if (isRunning && !msg.requester?.told) {
            rawArcs.push({ ...baseArc, kind: 'pending', tone: 'wait', progress: 'opening' })
          } else {
            const isRetry =
              !isErr &&
              !isCancelled &&
              !msg.requester?.told &&
              ((typeof turn.retryCount === 'number' && turn.retryCount > 0) ||
                (failedOrCancelledBotIdsInRound.has(turn.botId) &&
                  (lastOwnerIdx === undefined || upstreamIdx >= lastOwnerIdx)))
            const kind = isErr
              ? 'broken'
              : isCancelled || msg.requester?.told
                ? 'outbound'
                : isRetry
                  ? 'retry'
                  : 'roundtrip'
            const tone: TimelineTone = isErr
              ? 'err'
              : isCancelled
                ? 'muted'
                : msg.requester?.told
                  ? 'alt'
                  : isRetry
                    ? 'warn'
                    : 'ok'
            rawArcs.push({
              ...baseArc,
              kind,
              durationText: arcDuration?.durationText,
              durationEstimated: arcDuration?.durationEstimated,
              tone,
              progress: 'complete'
            })
          }
        }
      }

      if (state === 'error' || state === 'cancelled') {
        failedOrCancelledBotIdsInRound.add(turn.botId)
      } else if (state === 'done') {
        failedOrCancelledBotIdsInRound.delete(turn.botId)
      }

      appendSubWorkerNodes({
        msg,
        turn,
        turnIdx,
        turnNodeId,
        time,
        isErr,
        isRunning,
        nodes,
        rawArcs
      })

      lastNodeIdxByBotId.set(turn.botId, turnIdx)
      lastNodeIdxByBotName.set(turn.botName.toLowerCase(), turnIdx)
      lastBotTurnIdx = turnIdx
      lastTrunkIdx = turnIdx
      messageAnchorIdx = turnIdx
    }

    lastTrunkIdx = appendRemoteAskNodes({
      msg,
      time,
      messageAnchorIdx,
      lastTrunkIdx,
      nodes,
      rawArcs,
      lastNodeIdxByBotId,
      lastNodeIdxByBotName
    })
  }

  return {
    dialect: 'group',
    nodes,
    arcs: packArcLanes(rawArcs),
    filterDefs: buildFilterDefs(nodes)
  }
}
