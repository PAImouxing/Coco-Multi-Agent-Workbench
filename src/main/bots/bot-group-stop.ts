import { botGroupRemoteKey, botGroupRoom } from '../../shared/bots/bot-group'
import { structuredAgentSessionPayloadFingerprint } from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { mintAgentSessionOperationId } from '../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import { requireStructuredHost } from './bot-chat-session'
import type { BotGroupRuntime } from './bot-group-runtime'

/** The cutoff and the cancels are one room operation, so a send at the new revision cannot start
 *  a turn that a late cancel then stops. */
export function stopBotGroup(
  groups: BotGroupRuntime,
  groupId: string,
  botId?: string,
  threadId?: string
) {
  return runKeyedSerializedOperation(groups.queues, groupId, async () => {
    const group = groups.store.get(groupId)
    const previous = botGroupRoom(group, threadId)
    const sequence = groups.store.roomMessages(groupId, threadId, 1)[0]?.sequence ?? 0
    const stopping = (member: { botId: string }) => !botId || member.botId === botId
    const members = previous.members.map((member) =>
      stopping(member) ? { ...member, stoppedThroughSequence: sequence } : member
    )
    const stoppedAt = Date.now()
    const priorStopByBot = new Map(
      previous.members.map((member) => [member.botId, member.stoppedThroughSequence ?? 0])
    )
    // Mark unsettled local turns cancelled and record stopped remote asks in one pass.
    for (const message of groups.store.roomMessages(groupId, threadId, 40)) {
      const stopsAsk = (ask: NonNullable<typeof message.remoteAsks>[number]) =>
        !ask.reply && !ask.stopped && stopping({ botId: botGroupRemoteKey(ask) })
      const stopsTurn = (turn: (typeof message.turns)[number]) =>
        message.sequence > (priorStopByBot.get(turn.botId) ?? 0) &&
        turn.reply === undefined &&
        !turn.answer &&
        !turn.frozenItems &&
        !turn.error &&
        !turn.failure &&
        !turn.revoked &&
        !turn.cancelled &&
        stopping({ botId: turn.botId })
      const hasStoppedAsks = Boolean(message.remoteAsks?.some(stopsAsk))
      const hasStoppedTurns = message.turns.some(stopsTurn)
      if (hasStoppedAsks || hasStoppedTurns) {
        groups.store.update({
          ...message,
          ...(hasStoppedAsks && message.remoteAsks
            ? {
                remoteAsks: message.remoteAsks.map((ask) =>
                  stopsAsk(ask) ? { ...ask, stopped: true as const } : ask
                )
              }
            : {}),
          ...(hasStoppedTurns
            ? {
                turns: message.turns.map((turn) =>
                  stopsTurn(turn)
                    ? {
                        ...turn,
                        cancelled: true as const,
                        completedAt: turn.completedAt ?? stoppedAt
                      }
                    : turn
                )
              }
            : {})
        })
      }
    }
    groups.store.put({
      ...group,
      revision: group.revision + 1,
      ...(threadId
        ? {
            threads: group.threads?.map((thread) =>
              thread.id === threadId ? { ...thread, members } : thread
            )
          }
        : { members })
    })
    groups.changed(group.id)
    const host = await requireStructuredHost(groups.runtime)
    return Promise.all(
      previous.members.filter(stopping).map(({ sessionId }) =>
        host.cancel(
          { callerKey: `bot-group-stop:${groupId}` },
          {
            envelope: {
              sessionId,
              clientOperationId: mintAgentSessionOperationId(Date.now()),
              expectedRuntimeFence:
                host.deps.store.requireWritableRecord(sessionId).lease.runtimeFence,
              payloadFingerprint: structuredAgentSessionPayloadFingerprint({
                method: 'agentSession.cancel',
                sessionId,
                fields: {}
              })
            }
          }
        )
      )
    )
  })
}
