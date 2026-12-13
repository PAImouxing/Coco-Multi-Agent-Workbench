import type { BotGroupMessage, BotGroupRemoteAsk } from '../bots/bot-group-schema'
import type { TimelineArc, TimelineNode, TimelineNodeState, TimelineTone } from './timeline-types'

export function resolveRemoteAskBody(ask: BotGroupRemoteAsk): string {
  if (ask.reply?.kind === 'answer') {
    return ask.reply.text
  }
  if (ask.error) {
    return ask.error
  }
  if (ask.failure) {
    return ask.failure.code
  }
  if (ask.reply?.kind === 'notice') {
    return '远端成员未作答'
  }
  if (ask.state === 'failed') {
    return '消息未送达远端主机'
  }
  if (ask.state === 'unknown') {
    return '远端送达状态未知'
  }
  if (ask.stopped) {
    return '已取消等待远端回复'
  }
  return ask.state === 'sending' ? '正在发送至远端主机' : '等待远端回复'
}

export function appendRemoteAskNodes(params: {
  msg: BotGroupMessage
  time: string
  messageAnchorIdx: number | undefined
  lastTrunkIdx: number | undefined
  nodes: TimelineNode[]
  rawArcs: TimelineArc[]
  lastNodeIdxByBotId: Map<string, number>
  lastNodeIdxByBotName: Map<string, number>
}): number | undefined {
  const { msg, time, messageAnchorIdx, nodes, rawArcs, lastNodeIdxByBotId, lastNodeIdxByBotName } =
    params
  let nextLastTrunkIdx = params.lastTrunkIdx

  for (const ask of msg.remoteAsks ?? []) {
    const askIdx = nodes.length
    const askNodeId = `ask:${msg.id}:${ask.requestId}`
    const upstreamIdx = messageAnchorIdx ?? nextLastTrunkIdx

    let state: TimelineNodeState
    let statusTone: TimelineTone
    let statusText: string | undefined
    let isError = false
    let provenUnsent: boolean | undefined

    const isCancelled =
      Boolean(ask.stopped) && !ask.reply && ask.state !== 'failed' && ask.state !== 'unknown'

    if (ask.state === 'failed') {
      state = 'error'
      statusTone = 'err'
      statusText = '未发出'
      isError = true
      provenUnsent = true
    } else if (ask.state === 'unknown') {
      state = 'error'
      statusTone = 'err'
      statusText = '状态未知'
      isError = true
      provenUnsent = false
    } else if (ask.reply?.kind === 'answer') {
      state = 'done'
      statusTone = 'ok'
    } else if (isCancelled) {
      state = 'cancelled'
      statusTone = 'muted'
      statusText = '已取消'
    } else if (ask.state === 'sending' || (ask.state === 'sent' && !ask.reply)) {
      state = 'waiting'
      statusTone = 'wait'
      statusText = ask.state === 'sending' ? '发送中' : '等待回复'
    } else {
      state = 'skipped'
      statusTone = 'muted'
      statusText = '未回复'
    }

    nodes.push({
      id: askNodeId,
      anchorId: ask.requestId,
      kind: 'remote-ask',
      track: 'trunk',
      title: ask.name,
      subtitle: ask.computer,
      body: resolveRemoteAskBody(ask),
      time,
      agent: ask.agent,
      state,
      statusText,
      statusTone,
      isExchange: true,
      isError,
      provenUnsent,
      messageId: msg.id,
      createdAt: msg.createdAt
    })

    if (upstreamIdx !== undefined && upstreamIdx !== askIdx) {
      const upstreamNode = nodes[upstreamIdx]
      const arcId = `arc:ask:${msg.id}:${ask.requestId}`
      if (ask.state === 'failed' || ask.state === 'unknown') {
        rawArcs.push({
          id: arcId,
          kind: 'broken',
          fromIdx: upstreamIdx,
          toIdx: askIdx,
          fromNodeId: upstreamNode.id,
          toNodeId: askNodeId,
          agent: ask.agent,
          tone: 'err',
          lane: 0,
          progress: 'complete'
        })
      } else if (ask.reply?.kind === 'answer') {
        rawArcs.push({
          id: arcId,
          kind: 'roundtrip',
          fromIdx: upstreamIdx,
          toIdx: askIdx,
          fromNodeId: upstreamNode.id,
          toNodeId: askNodeId,
          agent: ask.agent,
          tone: 'ok',
          lane: 0,
          progress: 'complete'
        })
      } else if (
        !isCancelled &&
        (ask.state === 'sending' || (ask.state === 'sent' && !ask.reply))
      ) {
        rawArcs.push({
          id: arcId,
          kind: 'pending',
          fromIdx: upstreamIdx,
          toIdx: askIdx,
          fromNodeId: upstreamNode.id,
          toNodeId: askNodeId,
          agent: ask.agent,
          tone: 'wait',
          lane: 0,
          progress: 'opening'
        })
      } else {
        rawArcs.push({
          id: arcId,
          kind: 'outbound',
          fromIdx: upstreamIdx,
          toIdx: askIdx,
          fromNodeId: upstreamNode.id,
          toNodeId: askNodeId,
          agent: ask.agent,
          tone: 'muted',
          lane: 0,
          progress: 'complete'
        })
      }
    }

    lastNodeIdxByBotId.set(ask.botId, askIdx)
    lastNodeIdxByBotName.set(ask.name.toLowerCase(), askIdx)
    nextLastTrunkIdx = askIdx
  }

  return nextLastTrunkIdx
}
