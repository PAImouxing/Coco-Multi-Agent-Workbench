import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'

const deliverTurnMock = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('./bot-group-delivery', () => ({
  deliverTurn: deliverTurnMock
}))
vi.mock('./bot-group-completed-replies', () => ({
  completedGroupReplies: vi.fn(async () => new Map())
}))

import { BotGroupStore } from './bot-group-store'
import { botGroupAudience } from '../../shared/bots/bot-group-mentions'
import { botGroupTurnBody } from './bot-group-turn-body'
import {
  DEFAULT_BOT_GROUP_MAX_AUTO_HOPS,
  handOffGroupMentions,
  resumeBotGroupHops
} from './bot-group-mention-handoffs'
import type { BotGroup, BotGroupMessage, BotGroupTurn } from '../../shared/bots/bot-group'
import type { BotGroupRuntime } from './bot-group-runtime'

const databases: OrchestrationDb[] = []
afterEach(() => {
  deliverTurnMock.mockClear()
  for (const db of databases.splice(0)) {
    db.close()
  }
})

function createInMemoryStore(): BotGroupStore {
  const orch = new OrchestrationDb(':memory:')
  databases.push(orch)
  return new BotGroupStore(orch.db)
}

function makeGroup(overrides: Partial<BotGroup> = {}): BotGroup {
  return {
    id: 'grp-1',
    name: '默认主力协同群',
    hostId: 'local',
    revision: 1,
    folder: 'group-default',
    folderWorkspaceId: 'folder:grp-1',
    createdAt: 1000,
    members: [
      { botId: 'bot-claude', sessionId: 'sess-claude' },
      { botId: 'bot-agy', sessionId: 'sess-agy' },
      { botId: 'bot-codex', sessionId: 'sess-codex' }
    ],
    formerSessionIds: [],
    replyMode: { kind: 'bot', botId: 'bot-claude' },
    maxAutoHops: DEFAULT_BOT_GROUP_MAX_AUTO_HOPS,
    ...overrides
  }
}

const BOTS = [
  { id: 'bot-claude', name: 'Claude', agent: 'claude' as const, avatar: null, paused: false },
  {
    id: 'bot-agy',
    name: 'Antigravity',
    agent: 'antigravity' as const,
    avatar: null,
    paused: false
  },
  { id: 'bot-codex', name: 'Codex', agent: 'codex' as const, avatar: null, paused: false }
]

function makeRuntimeStub(store: BotGroupStore): BotGroupRuntime {
  const stub = {
    store,
    queues: new Map(),
    deliveries: new Set(),
    mailTurnChecks: new Map(),
    changed: vi.fn(),
    runtime: {
      bots: {
        list: () => BOTS
      },
      ensureStructuredAgentSessionHost: vi.fn()
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: unit-test stub supplies only the BotGroupRuntime fields exercised by handoff and resume helpers
  return stub as unknown as BotGroupRuntime
}

describe('bot-group routing and anti-loop guards', () => {
  it('routes last mode to recent speaker and avoids fanning out to all on cold start', () => {
    const group = makeGroup({ replyMode: { kind: 'last' } })
    expect(botGroupAudience('继续改一下报错文案', group, BOTS, 'bot-codex')).toEqual(['bot-codex'])
    expect(botGroupAudience('新群第一句话', group, BOTS, null)).toEqual(['bot-claude'])
    expect(botGroupAudience('@Antigravity 帮忙看下', group, BOTS, 'bot-codex')).toEqual(['bot-agy'])
  })

  it('routes sequential mode to first member when unmentioned', () => {
    const group = makeGroup({ replyMode: { kind: 'sequential' } })
    expect(botGroupAudience('开始流水线', group, BOTS)).toEqual(['bot-claude'])
  })

  it('injects NO_REPLY guidance and post-Stop non-resume boundary in botGroupTurnBody', () => {
    const msg: BotGroupMessage = {
      id: 'post-1',
      groupId: 'grp-1',
      sequence: 5,
      author: { kind: 'owner' },
      text: '换个方向做',
      createdAt: 1000,
      turns: []
    }
    const body = botGroupTurnBody({
      message: msg,
      original: msg,
      botName: 'Codex',
      roomName: '默认主力协同群',
      context: '[]',
      stoppedPreviously: true
    })
    const text = body.blocks[0]?.type === 'text' ? body.blocks[0].text : ''
    expect(text).toContain('NO_REPLY')
    expect(text).toContain('manually stopped by the owner')
  })

  it('pauses handoffs at maxAutoHops and makes resumeBotGroupHops idempotent', async () => {
    const store = createInMemoryStore()
    const group = makeGroup({ maxAutoHops: 2 })
    store.put(group)
    const groups = makeRuntimeStub(store)

    const rootTurn: BotGroupTurn = {
      operationId: 'op-root',
      botId: 'bot-claude',
      botName: 'Claude',
      avatar: null,
      agent: 'claude',
      sessionId: 'sess-claude',
      reply: '已拆解需求，请军师复核。'
    }
    const root = store.append({
      id: 'post-root',
      groupId: group.id,
      author: { kind: 'owner' },
      text: '开始方案评估',
      createdAt: 1000,
      turns: [rootTurn]
    })

    // Simulate 2 prior auto-handoffs under the same rootRequestId (reaches maxAutoHops=2)
    store.append({
      id: 'handoff:1',
      groupId: group.id,
      rootRequestId: root.id,
      rootSequence: root.sequence,
      author: { kind: 'bot', id: 'bot-claude', name: 'Claude' },
      text: 'Claude asked Antigravity',
      createdAt: 1001,
      requester: { id: 'bot-claude', name: 'Claude' },
      mentioned: true,
      turns: []
    })
    const latestTurn: BotGroupTurn = {
      operationId: 'op-hop-2',
      botId: 'bot-agy',
      botName: 'Antigravity',
      avatar: null,
      agent: 'antigravity',
      sessionId: 'sess-agy',
      reply: '@Codex 再帮我复核一遍'
    }
    const hop2 = store.append({
      id: 'handoff:2',
      groupId: group.id,
      rootRequestId: root.id,
      rootSequence: root.sequence,
      author: { kind: 'bot', id: 'bot-claude', name: 'Claude' },
      text: 'Claude asked Codex',
      createdAt: 1002,
      requester: { id: 'bot-claude', name: 'Claude' },
      mentioned: true,
      turns: [latestTurn]
    })

    await handOffGroupMentions(groups, hop2, latestTurn, {
      full: '@Codex 再帮我复核一遍',
      saved: '@Codex 再帮我复核一遍'
    })

    const messagesAfterPause = store.roomMessages(group.id, undefined, 20)
    // Non-commander hit the cap -> auto-escalates once to commander (Claude) with hopEscalation=true
    const escalationLine = messagesAfterPause.find((item) => item.hopEscalation === true)
    expect(escalationLine).toBeDefined()
    expect(escalationLine?.turns).toHaveLength(1)
    expect(escalationLine?.turns[0]?.botId).toBe('bot-claude')
    expect(deliverTurnMock).toHaveBeenCalledTimes(1)

    // Escalation turn itself is physically blocked from handing off further @mentions
    await handOffGroupMentions(groups, escalationLine!, escalationLine!.turns[0]!, {
      full: '@Codex 再跑一轮',
      saved: '@Codex 再跑一轮'
    })
    expect(
      store.roomMessages(group.id, undefined, 30).filter((item) => item.mentioned === true)
    ).toHaveLength(2)
    expect(deliverTurnMock).toHaveBeenCalledTimes(1)

    const pauseLine = messagesAfterPause.find((item) => item.pausedAfter !== undefined)
    expect(pauseLine).toBeDefined()
    expect(pauseLine?.pausedAfter).toBe(2)
    expect(pauseLine?.turns).toEqual([])

    const firstResume = await resumeBotGroupHops(groups, {
      groupId: group.id,
      rootRequestId: root.id,
      extraHops: 3
    })
    expect(firstResume).toEqual({ resumed: true, newLimit: 5 })

    // Owner resume truly dispatches a commander continuation turn under the same rootRequestId
    const resumeLine = store
      .roomMessages(group.id, undefined, 30)
      .find((item) => item.hopResume === true)
    expect(resumeLine).toBeDefined()
    expect(resumeLine?.rootRequestId).toBe(root.id)
    expect(resumeLine?.turns[0]?.botId).toBe('bot-claude')
    expect(deliverTurnMock).toHaveBeenCalledTimes(2)

    // Second click on the same pause line is a strict no-op (prevents 3/21 stacking bug)
    const secondResume = await resumeBotGroupHops(groups, {
      groupId: group.id,
      rootRequestId: root.id,
      extraHops: 3
    })
    expect(secondResume).toEqual({ resumed: false, newLimit: 5 })
    expect(deliverTurnMock).toHaveBeenCalledTimes(2)
  })

  it('injects circuit-breaker escalation and owner-resume directives in botGroupTurnBody', () => {
    const root: BotGroupMessage = {
      id: 'post-root',
      groupId: 'grp-1',
      sequence: 1,
      author: { kind: 'owner' },
      text: '评估重构方案',
      createdAt: 1000,
      turns: []
    }
    const escalationBody = botGroupTurnBody({
      message: {
        ...root,
        id: 'escalate:1',
        author: { kind: 'bot', id: 'bot-agy', name: 'Antigravity' },
        hopEscalation: true
      },
      original: root,
      botName: 'Claude',
      roomName: '默认主力协同群',
      context: '[]'
    })
    const escText = escalationBody.blocks[0]?.type === 'text' ? escalationBody.blocks[0].text : ''
    expect(escText).toContain('[Circuit-Breaker Escalation]')
    expect(escText).toContain('physically disabled')

    const resumeBody = botGroupTurnBody({
      message: {
        ...root,
        id: 'resume:1',
        author: { kind: 'bot', id: 'bot-claude', name: 'Claude' },
        hopResume: true
      },
      original: root,
      botName: 'Claude',
      roomName: '默认主力协同群',
      context: '[]'
    })
    const resText = resumeBody.blocks[0]?.type === 'text' ? resumeBody.blocks[0].text : ''
    expect(resText).toContain('[Owner Authorized Resume]')
  })

  it('halts propagation immediately when a member replies only NO_REPLY', async () => {
    const store = createInMemoryStore()
    const group = makeGroup({ replyMode: { kind: 'sequential' }, maxAutoHops: 3 })
    store.put(group)
    const groups = makeRuntimeStub(store)

    const turn: BotGroupTurn = {
      operationId: 'op-quiet',
      botId: 'bot-claude',
      botName: 'Claude',
      avatar: null,
      agent: 'claude',
      sessionId: 'sess-claude'
    }
    const root = store.append({
      id: 'post-quiet',
      groupId: group.id,
      author: { kind: 'owner' },
      text: '有异常再报',
      createdAt: 1000,
      turns: [turn]
    })

    await handOffGroupMentions(groups, root, turn, {
      full: 'NO_REPLY',
      saved: 'NO_REPLY'
    })

    const all = store.roomMessages(group.id, undefined, 20)
    expect(all.filter((m) => m.mentioned)).toHaveLength(0)
  })
})
