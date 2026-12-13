import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BotGroup, BotGroupMessage } from '../../shared/bots/bot-group'
import { BotGroupMessageSchema } from '../../shared/bots/bot-group-schema'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { BotGroupRuntime } from './bot-group-runtime'
import { stopBotGroup } from './bot-group-stop'
import { BotGroupStore } from './bot-group-store'

const mockCancel = vi.fn().mockResolvedValue({ ok: true })
vi.mock('./bot-chat-session', () => ({
  requireStructuredHost: vi.fn(async () => ({
    cancel: mockCancel,
    deps: {
      store: {
        requireWritableRecord: vi.fn(() => ({ lease: { runtimeFence: 'fence-1' } }))
      }
    }
  }))
}))

const databases: OrchestrationDb[] = []
afterEach(() => {
  mockCancel.mockClear()
  for (const database of databases.splice(0)) {
    database.close()
  }
})

function setupGroupStore() {
  const orchestration = new OrchestrationDb(':memory:')
  databases.push(orchestration)
  const store = new BotGroupStore(orchestration.db)
  const group: BotGroup = {
    id: 'group-tl-1',
    name: 'Timeline Squad',
    hostId: 'local',
    revision: 1,
    folder: 'group-timeline',
    folderWorkspaceId: 'home-1',
    createdAt: 1000,
    members: [
      {
        botId: 'bot-a',
        sessionId: 'bot-group-session-a'
      },
      {
        botId: 'bot-b',
        sessionId: 'bot-group-session-b'
      }
    ],
    replyMode: { kind: 'mentions' }
  }
  store.put(group)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stopBotGroup test double provides store, queues, runtime orchestration db, and changed spy.
  const runtime = {
    store,
    queues: new Map(),
    runtime: { getOrchestrationDb: () => orchestration },
    changed: vi.fn()
  } as unknown as BotGroupRuntime
  return { orchestration, store, group, runtime }
}

describe('BotGroupTurn persisted lifecycle fields', () => {
  it('parses legacy turns without timing fields and sanitizes invalid optional values', () => {
    const legacy = BotGroupMessageSchema.parse({
      id: 'msg-legacy',
      groupId: 'group-tl-1',
      sequence: 1,
      author: { kind: 'owner' },
      text: 'legacy turn',
      createdAt: 1000,
      turns: [
        {
          operationId: 'op-legacy',
          botId: 'bot-a',
          botName: 'Alpha',
          avatar: null,
          agent: 'codex',
          sessionId: 'bot-group-session-a',
          reply: 'done'
        }
      ]
    })
    expect(legacy.turns[0].startedAt).toBeUndefined()
    expect(legacy.turns[0].completedAt).toBeUndefined()
    expect(legacy.turns[0].cancelled).toBeUndefined()
    expect(legacy.turns[0].retryCount).toBeUndefined()

    const malformed = BotGroupMessageSchema.parse({
      id: 'msg-malformed',
      groupId: 'group-tl-1',
      sequence: 2,
      author: { kind: 'owner' },
      text: 'bad optional values',
      createdAt: 2000,
      turns: [
        {
          operationId: 'op-bad',
          botId: 'bot-a',
          botName: 'Alpha',
          avatar: null,
          agent: 'codex',
          sessionId: 'bot-group-session-a',
          startedAt: -5,
          completedAt: 'bad',
          cancelled: false,
          retryCount: 0
        }
      ]
    })
    expect(malformed.turns[0].startedAt).toBeUndefined()
    expect(malformed.turns[0].completedAt).toBeUndefined()
    expect(malformed.turns[0].cancelled).toBeUndefined()
    expect(malformed.turns[0].retryCount).toBeUndefined()
  })

  it('retarget increments retryCount, refreshes startedAt, and clears prior settlement', () => {
    const { store, group } = setupGroupStore()
    const message: Omit<BotGroupMessage, 'sequence'> = {
      id: 'mail:bot-group-session-a:m1',
      groupId: group.id,
      author: { kind: 'bot', id: 'bot-a', name: 'Alpha' },
      text: 'Commander asked Alpha',
      createdAt: 1000,
      turns: [
        {
          operationId: 'op-1',
          botId: 'bot-a',
          botName: 'Alpha',
          avatar: null,
          agent: 'codex',
          sessionId: 'bot-group-session-a',
          mailbox: true,
          startedAt: 1000,
          completedAt: 1500,
          error: 'timeout',
          cancelled: true,
          reply: null,
          answer: 'stale answer',
          revoked: true
        }
      ]
    }
    store.append(message)

    store.retarget(message.id, 'op-2')
    const afterFirst = store.message(message.id)!.turns[0]
    expect(afterFirst.operationId).toBe('op-2')
    expect(afterFirst.retryCount).toBe(1)
    expect(afterFirst.error).toBeUndefined()
    expect(afterFirst.cancelled).toBeUndefined()
    expect(afterFirst.completedAt).toBeUndefined()
    expect(afterFirst.reply).toBeUndefined()
    expect(afterFirst.answer).toBeUndefined()
    expect(afterFirst.revoked).toBeUndefined()
    expect(typeof afterFirst.startedAt).toBe('number')
    expect(afterFirst.startedAt!).toBeGreaterThanOrEqual(1000)

    store.retarget(message.id, 'op-3')
    const afterSecond = store.message(message.id)!.turns[0]
    expect(afterSecond.operationId).toBe('op-3')
    expect(afterSecond.retryCount).toBe(2)
  })

  it('stopBotGroup marks unsettled local turns cancelled with completedAt without mutating settled turns', async () => {
    const { store, group, runtime } = setupGroupStore()
    store.append({
      id: 'msg-1',
      groupId: group.id,
      author: { kind: 'owner' },
      text: 'run all',
      createdAt: 1000,
      turns: [
        {
          operationId: 'op-running',
          botId: 'bot-a',
          botName: 'Alpha',
          avatar: null,
          agent: 'codex',
          sessionId: 'bot-group-session-a',
          startedAt: 1000
        },
        {
          operationId: 'op-done',
          botId: 'bot-b',
          botName: 'Beta',
          avatar: null,
          agent: 'claude',
          sessionId: 'bot-group-session-b',
          startedAt: 1000,
          completedAt: 1800,
          reply: 'already finished'
        },
        {
          operationId: 'op-answered',
          botId: 'bot-b',
          botName: 'Beta',
          avatar: null,
          agent: 'claude',
          sessionId: 'bot-group-session-b',
          startedAt: 1000,
          completedAt: 1900,
          answer: 'peer mail answered'
        }
      ],
      remoteAsks: [
        {
          environmentId: 'env-1',
          botId: 'remote-1',
          chatSessionId: '55555555-5555-4555-8555-555555555555',
          computer: 'RemoteBox',
          joinedAfter: 0,
          name: 'RemoteBot',
          avatar: null,
          agent: 'claude',
          requestId: 'req-1',
          state: 'sent'
        }
      ]
    })

    await stopBotGroup(runtime, group.id)

    const updated = store.message('msg-1')!
    const cancelledTurn = updated.turns.find((t) => t.operationId === 'op-running')!
    const finishedTurn = updated.turns.find((t) => t.operationId === 'op-done')!

    expect(cancelledTurn.cancelled).toBe(true)
    expect(typeof cancelledTurn.completedAt).toBe('number')
    expect(cancelledTurn.completedAt!).toBeGreaterThanOrEqual(1000)

    expect(finishedTurn.cancelled).toBeUndefined()
    expect(finishedTurn.completedAt).toBe(1800)
    expect(finishedTurn.reply).toBe('already finished')

    const answeredTurn = updated.turns.find((t) => t.operationId === 'op-answered')!
    expect(answeredTurn.cancelled).toBeUndefined()
    expect(answeredTurn.completedAt).toBe(1900)
    expect(answeredTurn.answer).toBe('peer mail answered')

    expect(updated.remoteAsks?.[0].stopped).toBe(true)
    expect(mockCancel).toHaveBeenCalledTimes(2)
  })
})
