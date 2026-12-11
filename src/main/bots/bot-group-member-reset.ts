import { collectRemoteAnswers, presentPageAnswers } from './bot-group-remote-answers'
import { settleDeadGroupMailTurns } from './bot-group-dead-mail-turns'
import type { Bot } from '../../shared/bot-types'
import type {
  BotGroup,
  BotGroupMember,
  BotGroupMessage,
  BotGroupTurn
} from '../../shared/bots/bot-group'
import { BotFailureError } from '../../shared/bots/bot-failure-copy'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import {
  closeSessions,
  requireGroupBots,
  retireMembers,
  startMembers
} from './bot-group-membership'
import { deliverTurn } from './bot-group-delivery'
import { reserveGroupTurns } from './bot-group-turn-reservation'
import type { BotGroupRuntime } from './bot-group-runtime'

/** One room's latest page; its `group` carries that room's member sessions. */
export function readBotGroup(
  groups: BotGroupRuntime,
  groupId: string,
  beforeSequence?: number,
  threadId?: string
) {
  const group = groups.store.room(groupId, threadId)
  const messages = collectRemoteAnswers(
    groups,
    groups.store.roomMessages(groupId, threadId, 40, beforeSequence)
  )
  settleDeadGroupMailTurns(groups, messages)
  return {
    group,
    messages: presentPageAnswers(messages).map((message) => ({
      ...message,
      turns: message.turns.map(({ reply: _reply, ...turn }) => turn)
    })),
    hasEarlier:
      messages.length > 0 &&
      groups.store.roomMessages(groupId, threadId, 1, messages[0].sequence).length > 0
  }
}

/** Default auto @-handoff cap per human request to stop infinite bot-to-bot ping-pong. */
const DEFAULT_MAX_AUTO_HOPS = 3

/** Resolves the room commander (explicit `bot` reply target, else first member). */
export function resolveRoomCommanderBotId(
  room: Pick<BotGroup, 'members' | 'replyMode'>,
  bots: readonly Pick<Bot, 'id' | 'paused'>[],
  isActive: (botId: string) => boolean = () => true
): string | null {
  const preferred = room.replyMode.kind === 'bot' ? room.replyMode.botId : room.members[0]?.botId
  if (!preferred) {
    return null
  }
  return room.members.some((member) => member.botId === preferred) &&
    isActive(preferred) &&
    bots.some((bot) => bot.id === preferred && !bot.paused)
    ? preferred
    : null
}

/** Handles hop-cap circuit break: auto-escalates once to commander (non-propagating) if a non-commander hit the cap, then posts the pause line. */
export async function triggerHopCapCircuitBreak(params: {
  groups: BotGroupRuntime
  room: BotGroup
  bots: readonly Bot[]
  message: BotGroupMessage
  turn: BotGroupTurn
  rootRequestId: string
  rootSequence: number
  usedHops: number
  hopLimit: number
  recentRoom: readonly BotGroupMessage[]
  isActive: (botId: string) => boolean
  markHandedOff: () => void
  attachSpeakerContext: (context: string) => string
}): Promise<BotGroupMessage[]> {
  const {
    groups,
    room,
    bots,
    message,
    turn,
    rootRequestId,
    rootSequence,
    usedHops,
    hopLimit,
    recentRoom,
    isActive,
    markHandedOff,
    attachSpeakerContext
  } = params
  const { groupId, threadId } = message
  const pauseId = `paused:${rootRequestId}:${usedHops}`
  const alreadyEscalated = recentRoom.some(
    (item) => (item.rootRequestId ?? item.id) === rootRequestId && item.hopEscalation === true
  )
  const preferred = resolveRoomCommanderBotId(room, bots, isActive)
  const commanderBotId =
    hopLimit > 0 && !alreadyEscalated && preferred && preferred !== turn.botId ? preferred : null

  const escalatedStored: BotGroupMessage[] = []
  if (commanderBotId) {
    const { turns: cmdTurns, contexts: cmdContexts } = await reserveGroupTurns(
      groups,
      room,
      threadId,
      bots,
      [commanderBotId]
    )
    const commanderTurn = cmdTurns[0]
    if (commanderTurn) {
      const ctx = cmdContexts.get(commanderTurn.operationId)
      if (ctx !== undefined) {
        cmdContexts.set(commanderTurn.operationId, attachSpeakerContext(ctx))
      }
      const escalateId = `escalate:${rootRequestId}:${usedHops}`
      groups.store.transaction(() => {
        markHandedOff()
        if (!groups.store.message(escalateId)) {
          escalatedStored.push(
            groups.store.append(
              {
                groupId,
                ...(threadId ? { threadId } : {}),
                rootRequestId,
                rootSequence,
                id: escalateId,
                author: { kind: 'bot', id: turn.botId, name: turn.botName },
                text: `自动 @ 接力触顶（${usedHops}/${hopLimit} 轮），已转总指挥 ${commanderTurn.botName} 诊断收口。`,
                createdAt: Date.now(),
                requester: { id: turn.botId, name: turn.botName },
                hopEscalation: true,
                turns: [commanderTurn]
              },
              cmdContexts
            )
          )
        }
        if (!groups.store.message(pauseId)) {
          groups.store.append({
            groupId,
            ...(threadId ? { threadId } : {}),
            rootRequestId,
            rootSequence,
            id: pauseId,
            author: { kind: 'bot', id: turn.botId, name: turn.botName },
            text: `本轮自动 @ 接力已达上限（${usedHops}/${hopLimit} 轮），已暂停自动互 @ 并转总指挥 ${commanderTurn.botName} 诊断收口。`,
            createdAt: Date.now(),
            pausedAfter: Math.max(1, usedHops || 1),
            turns: []
          })
        }
      })
      groups.changed(groupId)
      return escalatedStored
    }
  }

  groups.store.transaction(() => {
    markHandedOff()
    if (!groups.store.message(pauseId)) {
      groups.store.append({
        groupId,
        ...(threadId ? { threadId } : {}),
        rootRequestId,
        rootSequence,
        id: pauseId,
        author: { kind: 'bot', id: turn.botId, name: turn.botName },
        text:
          hopLimit === 0
            ? '本群已关闭自动 @ 接力，等待你发话指示下一步。'
            : `本轮自动 @ 接力已达上限（${usedHops}/${hopLimit} 轮），已暂停后续自动唤醒以防互 @ 烧额度。`,
        createdAt: Date.now(),
        pausedAfter: Math.max(1, usedHops || 1),
        turns: []
      })
    }
  })
  groups.changed(groupId)
  return []
}

/** Grants extra auto-handoff hops on a paused root request (idempotent per pause line) and wakes
 *  the room commander to diagnose and continue under the same root request. */
export async function resumeBotGroupHops(
  groups: BotGroupRuntime,
  input: { groupId: string; threadId?: string; rootRequestId: string; extraHops?: number }
): Promise<{ resumed: boolean; newLimit: number }> {
  const outcome = await runKeyedSerializedOperation(groups.queues, input.groupId, async () => {
    const room = groups.store.room(input.groupId, input.threadId)
    const root = groups.store.message(input.rootRequestId)
    const baseLimit =
      typeof room.maxAutoHops === 'number' ? room.maxAutoHops : DEFAULT_MAX_AUTO_HOPS
    if (!root) {
      return { resumed: false, newLimit: baseLimit, dispatched: null }
    }
    const recent = groups.store.roomMessages(input.groupId, input.threadId, 200)
    const activePause = recent.find(
      (item) =>
        (item.rootRequestId ?? item.id) === input.rootRequestId &&
        item.pausedAfter !== undefined &&
        !item.pausedResumed
    )
    if (!activePause) {
      return { resumed: false, newLimit: baseLimit + (root.extraAutoHops ?? 0), dispatched: null }
    }
    const add = input.extraHops ?? 3
    const nextExtra = (root.extraAutoHops ?? 0) + add
    const bots = groups.runtime.bots.list()
    const commanderBotId = resolveRoomCommanderBotId(room, bots)

    let reserved: Awaited<ReturnType<typeof reserveGroupTurns>> | null = null
    if (commanderBotId) {
      reserved = await reserveGroupTurns(groups, room, input.threadId, bots, [commanderBotId])
    }
    const commanderTurn = reserved?.turns[0]
    const dispatched: { current: { message: BotGroupMessage; turn: BotGroupTurn } | null } = {
      current: null
    }

    groups.store.transaction(() => {
      groups.store.update({ ...root, extraAutoHops: nextExtra })
      groups.store.update({ ...activePause, pausedResumed: true })
      if (commanderTurn && reserved) {
        const resumeId = `resume:${activePause.id}`
        if (!groups.store.message(resumeId)) {
          const message = groups.store.append(
            {
              groupId: input.groupId,
              ...(input.threadId ? { threadId: input.threadId } : {}),
              rootRequestId: input.rootRequestId,
              rootSequence: root.sequence,
              id: resumeId,
              author: { kind: 'bot', id: commanderTurn.botId, name: commanderTurn.botName },
              text: `已授权总指挥 ${commanderTurn.botName} 继续推进（额外 +${add} 轮自动接力）。`,
              createdAt: Date.now(),
              hopResume: true,
              turns: [commanderTurn]
            },
            reserved.contexts
          )
          dispatched.current = { message, turn: commanderTurn }
        }
      }
    })
    groups.changed(input.groupId)
    return { resumed: true, newLimit: baseLimit + nextExtra, dispatched: dispatched.current }
  })
  if (outcome.dispatched) {
    void deliverTurn(groups, outcome.dispatched.message, outcome.dispatched.turn)
  }
  return { resumed: outcome.resumed, newLimit: outcome.newLimit }
}

/** Resets a single member's session in the room while keeping every other member's session intact. */
export function resetBotGroupMemberSession(
  groups: BotGroupRuntime,
  input: { groupId: string; threadId?: string; botId: string; handoffSummary?: string }
): Promise<{ group: BotGroup; sessionId: string }> {
  return runKeyedSerializedOperation(groups.queues, input.groupId, async () => {
    const previous = groups.store.get(input.groupId)
    const room = input.threadId
      ? previous.threads?.find((thread) => thread.id === input.threadId)
      : previous
    if (!room) {
      throw new BotFailureError('groupChanged')
    }
    const existing = room.members.find((member) => member.botId === input.botId)
    if (!existing) {
      throw new BotFailureError('groupReplierNotMember')
    }
    const [bot] = requireGroupBots(groups, [input.botId])
    const [fresh] = await startMembers(groups, [bot!])
    if (!fresh) {
      throw new BotFailureError('groupReplierNotMember')
    }
    const replaceIn = (members: readonly BotGroupMember[]) =>
      members.map((member) => (member.botId === input.botId ? fresh : member))
    try {
      const next = await retireMembers(groups, {
        ...previous,
        ...(input.threadId
          ? {
              threads: previous.threads?.map((thread) =>
                thread.id === input.threadId
                  ? { ...thread, members: replaceIn(thread.members) }
                  : thread
              )
            }
          : { members: replaceIn(previous.members) })
      })
      const summary = input.handoffSummary?.trim()
      if (summary) {
        groups.store.append({
          id: `reset:${input.botId}:${Date.now()}`,
          groupId: input.groupId,
          ...(input.threadId ? { threadId: input.threadId } : {}),
          author: { kind: 'bot', id: bot!.id, name: bot!.name },
          text: `已为 ${bot!.name} 换新会话（其余成员保留记忆）。交接背景：\n${summary}`,
          createdAt: Date.now(),
          turns: []
        })
        groups.changed(input.groupId)
      }
      return { group: next, sessionId: fresh.sessionId }
    } catch (error) {
      await closeSessions(groups, [fresh])
      throw error
    }
  })
}
