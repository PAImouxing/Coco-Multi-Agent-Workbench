// Settles finished member turn replies onto their group messages so later posts quote them without
// reopening member chats on every send.
import {
  botGroupCompletedText,
  botGroupTurnReplyText,
  type BotGroupMessage,
  type BotGroupTurn
} from '../../shared/bots/bot-group'
import type { AgentJournalRenderItem } from '../../shared/agent-session/journal/agent-session-journal-types'
import { botChatReads } from './bot-chat-reads'
import type { BotGroupRuntime } from './bot-group-runtime'

/** Each finished turn's reply text, keyed by operation: saved when the turn ended, or a retired
 *  member's from its frozen rows. Only turns saved before replies were read their member's chat. */
export async function completedGroupReplies(
  groups: BotGroupRuntime,
  messages: readonly BotGroupMessage[]
): Promise<Map<string, string>> {
  const turns = messages.flatMap((message) => message.turns)
  const unsaved = Map.groupBy(
    turns.filter(
      (turn) => turn.reply === undefined && !turn.frozenItems && !turn.error && !turn.cancelled
    ),
    (turn) => turn.sessionId
  )
  const reads = botChatReads(groups.runtime)
  const read = new Map<string, AgentJournalRenderItem[]>()
  for (const [sessionId, sessionTurns] of unsaved) {
    for (const [operationId, items] of await reads.turnItems(sessionId, sessionTurns)) {
      read.set(operationId, items)
    }
  }
  // Each message as it stands now: the reads above may have let an answer, error or reply land on it.
  const current = messages.map(({ id }) => groups.store.message(id))
  const answers = new Map(
    current
      .flatMap((message) => message?.turns ?? [])
      .map((turn) => [turn.operationId, turn.answer])
  )
  const replies = new Map<string, string>()
  const completed = new Map<string, string>()
  for (const turn of turns) {
    const reply =
      turn.reply === undefined
        ? botGroupCompletedText(turn.frozenItems ?? read.get(turn.operationId) ?? [])
        : turn.reply
    if (reply) {
      replies.set(turn.operationId, reply)
    }
    // An answer to a member's request went by mail; the room history carries it too.
    const text = botGroupTurnReplyText(reply, answers.get(turn.operationId) ?? turn.answer)
    if (text) {
      completed.set(turn.operationId, text)
    }
  }
  // What a read settles is saved too, so the next post reads that chat no more: the reply, or null
  // for a turn that ended without one (stopped, failed). Saved on the message as it stands now.
  const settled = new Map<
    string,
    { reply: string | null; startedAt?: number; completedAt?: number; cancelled?: true }
  >()
  for (const [operationId, items] of read) {
    const endedTurn = items.find(
      (
        item
      ): item is AgentJournalRenderItem & {
        body: Extract<AgentJournalRenderItem['body'], { kind: 'turn' }>
      } => item.body.kind === 'turn' && item.body.state !== 'running'
    )
    if (replies.has(operationId) || endedTurn) {
      const replyText = replies.get(operationId) ?? null
      const interrupted =
        endedTurn?.body.state === 'interrupted' && !endedTurn.body.steered && replyText === null
      settled.set(operationId, {
        reply: replyText,
        ...(endedTurn?.body.startedAt !== undefined ? { startedAt: endedTurn.body.startedAt } : {}),
        ...(endedTurn?.body.completedAt !== undefined
          ? { completedAt: endedTurn.body.completedAt }
          : {}),
        ...(interrupted ? { cancelled: true as const } : {})
      })
    }
  }
  const found = (turn: BotGroupTurn) =>
    turn.reply === undefined &&
    !turn.cancelled &&
    !turn.error &&
    !turn.failure &&
    !turn.revoked &&
    !turn.frozenItems &&
    settled.has(turn.operationId)
  for (const message of current) {
    if (message?.turns.some(found)) {
      groups.store.update({
        ...message,
        turns: message.turns.map((turn) => {
          if (!found(turn)) {
            return turn
          }
          const info = settled.get(turn.operationId)!
          return {
            ...turn,
            reply: info.reply,
            ...(turn.startedAt === undefined && info.startedAt !== undefined
              ? { startedAt: info.startedAt }
              : {}),
            ...(turn.completedAt === undefined && info.completedAt !== undefined
              ? { completedAt: info.completedAt }
              : {}),
            ...(info.cancelled ? { cancelled: true as const } : {})
          }
        })
      })
    }
  }
  return completed
}
