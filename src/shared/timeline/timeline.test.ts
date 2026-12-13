import { describe, expect, it } from 'vitest'
import type { BotGroupMessage, BotGroupRemoteAsk, BotGroupTurn } from '../bots/bot-group-schema'
import {
  buildGroupTimelineGraph,
  clampTimelineInspectorWidth,
  diffTimelineTransitions,
  formatTimelineClock,
  formatTimelineDuration,
  packArcLanes,
  resolveTimelineRailMetrics,
  TIMELINE_DEFAULT_WIDTH,
  TIMELINE_MAX_WIDTH,
  TIMELINE_MIN_WIDTH,
  type TimelineArc
} from './index'

function makeTurn(overrides: Partial<BotGroupTurn> & { operationId: string }): BotGroupTurn {
  return {
    botId: 'bot-a',
    botName: 'Alpha',
    avatar: null,
    agent: 'codex',
    sessionId: 'sess-a',
    reply: 'done',
    ...overrides
  }
}

function makeRemoteAsk(
  overrides: Partial<BotGroupRemoteAsk> & { requestId: string; state: BotGroupRemoteAsk['state'] }
): BotGroupRemoteAsk {
  return {
    environmentId: 'env-remote-1',
    botId: 'remote-bot-1',
    chatSessionId: 'chat-remote-1',
    computer: 'MacStudio',
    joinedAfter: 0,
    name: 'RemoteBot',
    avatar: null,
    agent: 'claude',
    ...overrides
  }
}

function makeMessage(
  overrides: Partial<BotGroupMessage> & { id: string; sequence: number }
): BotGroupMessage {
  return {
    groupId: 'grp-1',
    author: { kind: 'owner' },
    text: 'hello',
    createdAt: 1_700_000_000_000,
    turns: [],
    ...overrides
  }
}

describe('packArcLanes & rail/width/format helpers', () => {
  it('packs overlapping roundtrip/pending/broken arcs into 2 lanes without mutating input', () => {
    const arcs: TimelineArc[] = [
      {
        id: 'a1',
        kind: 'roundtrip',
        fromIdx: 1,
        toIdx: 5,
        fromNodeId: 'n1',
        toNodeId: 'n5',
        agent: 'codex',
        tone: 'ok',
        lane: 0,
        progress: 'complete'
      },
      {
        id: 'a2',
        kind: 'pending',
        fromIdx: 1,
        toIdx: 3,
        fromNodeId: 'n1',
        toNodeId: 'n3',
        agent: 'claude',
        tone: 'wait',
        lane: 0,
        progress: 'opening'
      },
      {
        id: 'a3',
        kind: 'broken',
        fromIdx: 3,
        toIdx: 6,
        fromNodeId: 'n3',
        toNodeId: 'n6',
        agent: 'codex',
        tone: 'err',
        lane: 0,
        progress: 'complete'
      },
      {
        id: 'a4',
        kind: 'outbound',
        fromIdx: 1,
        toIdx: 4,
        fromNodeId: 'n1',
        toNodeId: 'n4',
        agent: 'codex',
        tone: 'alt',
        lane: 1,
        progress: 'complete'
      }
    ]

    const snapshot = structuredClone(arcs)
    const packed = packArcLanes(arcs)

    expect(arcs).toEqual(snapshot)
    // a1 (1..5, span 4) gets lane 0; a2 (1..3, span 2) overlaps a1 -> lane 1;
    // a3 (3..6) starts at 3 >= lane1 end (3) -> reuses lane 1; a4 (outbound) resets to lane 0.
    expect(packed.map((a) => ({ id: a.id, lane: a.lane }))).toEqual([
      { id: 'a1', lane: 0 },
      { id: 'a2', lane: 1 },
      { id: 'a3', lane: 1 },
      { id: 'a4', lane: 0 }
    ])
  })

  it('resolves compact, standard, and wide rail metrics', () => {
    expect(resolveTimelineRailMetrics(256)).toEqual({
      tier: 'compact',
      railW: 64,
      commanderX: 11,
      trunkX: 27,
      laneXs: [45, 56],
      subX: 46,
      rowCyOffset: 14
    })
    expect(resolveTimelineRailMetrics(366)).toEqual({
      tier: 'standard',
      railW: 84,
      commanderX: 13,
      trunkX: 32,
      laneXs: [56, 73],
      subX: 57,
      rowCyOffset: 16
    })
    expect(resolveTimelineRailMetrics(367)).toEqual({
      tier: 'wide',
      railW: 112,
      commanderX: 17,
      trunkX: 40,
      laneXs: [70, 95],
      subX: 72,
      rowCyOffset: 16
    })
  })

  it('clamps inspector width to [208, min(580, floor(viewport*0.5), max(208, floor(split-360)))]', () => {
    expect(TIMELINE_DEFAULT_WIDTH).toBe(276)
    expect(TIMELINE_MIN_WIDTH).toBe(208)
    expect(TIMELINE_MAX_WIDTH).toBe(580)

    expect(clampTimelineInspectorWidth(120, 1200, 1600)).toBe(208)
    expect(clampTimelineInspectorWidth(900, 1200, 1600)).toBe(580)
    expect(clampTimelineInspectorWidth(500, 1200, 900)).toBe(450)
    expect(clampTimelineInspectorWidth(500, 700, 1600)).toBe(340)
    expect(clampTimelineInspectorWidth(500, 500, 1600)).toBe(208)
  })

  it('formats durations and clocks accurately', () => {
    expect(formatTimelineDuration(0)).toBe('<1s')
    expect(formatTimelineDuration(999)).toBe('<1s')
    expect(formatTimelineDuration(1000)).toBe('1s')
    expect(formatTimelineDuration(45_900)).toBe('45s')
    expect(formatTimelineDuration(120_000)).toBe('2 分钟')
    expect(formatTimelineDuration(125_000)).toBe('2m5s')
    expect(formatTimelineDuration(-5)).toBe('')
    expect(formatTimelineDuration(Number.NaN)).toBe('')

    const localTs = new Date(2026, 5, 1, 9, 7, 0).getTime()
    expect(formatTimelineClock(localTs)).toBe('09:07')
    expect(formatTimelineClock(Number.NaN)).toBe('')
    expect(formatTimelineClock(undefined)).toBe('')
  })
})

describe('buildGroupTimelineGraph', () => {
  it('returns empty graph and zeroed filterDefs for empty messages', () => {
    const graph = buildGroupTimelineGraph([])
    expect(graph.dialect).toBe('group')
    expect(graph.nodes).toEqual([])
    expect(graph.arcs).toEqual([])
    expect(graph.filterDefs).toEqual([
      { key: 'all', label: '全部', count: 0 },
      { key: 'exchange', label: '互发', count: 0 },
      { key: 'error', label: '出错', count: 0 }
    ])
  })

  it('does not synthesize fake arcs for pure single-line owner Q&A', () => {
    const graph = buildGroupTimelineGraph([
      makeMessage({
        id: 'm1',
        sequence: 1,
        text: 'Summarize status',
        turns: [
          makeTurn({ operationId: 'op1', botId: 'b1', botName: 'Planner', reply: 'All green' })
        ]
      })
    ])

    expect(graph.nodes).toHaveLength(2)
    expect(graph.nodes[0]).toMatchObject({
      kind: 'user',
      track: 'trunk',
      title: '你',
      anchorId: 'm1',
      isExchange: false
    })
    expect(graph.nodes[1]).toMatchObject({
      id: 'turn:m1:op1',
      anchorId: 'op1',
      kind: 'turn',
      isExchange: false,
      state: 'done'
    })
    expect(graph.arcs).toEqual([])
    expect(graph.filterDefs.find((f) => f.key === 'exchange')?.count).toBe(0)
  })

  it('builds roundtrip, outbound, pending, and broken arcs with real duration only', () => {
    const t0 = 1_700_000_000_000
    const messages: BotGroupMessage[] = [
      makeMessage({
        id: 'm1',
        sequence: 1,
        createdAt: t0,
        turns: [
          makeTurn({
            operationId: 'op-lead',
            botId: 'lead',
            botName: 'Lead',
            mailed: ['dev', 'qa', 'ops']
          })
        ]
      }),
      makeMessage({
        id: 'm2',
        sequence: 2,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 12_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [makeTurn({ operationId: 'op-dev', botId: 'dev', botName: 'Dev', reply: 'Fixed' })]
      }),
      makeMessage({
        id: 'm3',
        sequence: 3,
        author: { kind: 'bot', id: 'qa', name: 'QA' },
        createdAt: t0,
        requester: { id: 'lead', name: 'Lead', told: true },
        turns: [makeTurn({ operationId: 'op-qa', botId: 'qa', botName: 'QA', reply: 'Noted' })]
      }),
      makeMessage({
        id: 'm4',
        sequence: 4,
        author: { kind: 'bot', id: 'ops', name: 'Ops' },
        createdAt: t0 + 25_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [
          makeTurn({
            operationId: 'op-ops',
            botId: 'ops',
            botName: 'Ops',
            reply: undefined,
            error: 'timeout'
          })
        ]
      })
    ]

    const graph = buildGroupTimelineGraph(messages, {
      observedTurnDurationsMs: new Map([['op-dev', 4_000]])
    })

    const devArc = graph.arcs.find((a) => a.toNodeId === 'turn:m2:op-dev')
    expect(devArc).toMatchObject({
      kind: 'roundtrip',
      progress: 'complete',
      durationText: '4s',
      tone: 'ok'
    })

    const qaArc = graph.arcs.find((a) => a.toNodeId === 'turn:m3:op-qa')
    expect(qaArc).toMatchObject({
      kind: 'outbound',
      progress: 'complete',
      durationText: undefined
    })

    const opsNode = graph.nodes.find((n) => n.id === 'turn:m4:op-ops')
    const opsArc = graph.arcs.find((a) => a.toNodeId === 'turn:m4:op-ops')
    expect(opsNode).toMatchObject({ state: 'error', isError: true, provenUnsent: false })
    expect(opsArc).toMatchObject({ kind: 'broken', tone: 'err', progress: 'complete' })
  })

  it('distinguishes remoteAsk failed (provenUnsent=true), unknown (provenUnsent=false), pending, and answered', () => {
    const graph = buildGroupTimelineGraph([
      makeMessage({
        id: 'm-remote',
        sequence: 1,
        remoteAsks: [
          makeRemoteAsk({ requestId: 'r-fail', state: 'failed', error: 'refused' }),
          makeRemoteAsk({ requestId: 'r-unk', state: 'unknown' }),
          makeRemoteAsk({ requestId: 'r-wait', state: 'sent' }),
          makeRemoteAsk({
            requestId: 'r-ok',
            state: 'sent',
            reply: { kind: 'answer', text: 'ready' }
          })
        ]
      })
    ])

    expect(graph.nodes.find((n) => n.id === 'ask:m-remote:r-fail')).toMatchObject({
      state: 'error',
      isError: true,
      provenUnsent: true
    })
    expect(graph.nodes.find((n) => n.id === 'ask:m-remote:r-unk')).toMatchObject({
      state: 'error',
      isError: true,
      provenUnsent: false
    })
    expect(graph.nodes.find((n) => n.id === 'ask:m-remote:r-wait')).toMatchObject({
      state: 'waiting',
      isError: false
    })
    expect(graph.nodes.find((n) => n.id === 'ask:m-remote:r-ok')).toMatchObject({
      state: 'done',
      body: 'ready'
    })

    expect(graph.arcs.find((a) => a.toNodeId === 'ask:m-remote:r-fail')?.kind).toBe('broken')
    expect(graph.arcs.find((a) => a.toNodeId === 'ask:m-remote:r-unk')?.kind).toBe('broken')
    expect(graph.arcs.find((a) => a.toNodeId === 'ask:m-remote:r-wait')).toMatchObject({
      kind: 'pending',
      progress: 'opening'
    })
    expect(graph.arcs.find((a) => a.toNodeId === 'ask:m-remote:r-ok')).toMatchObject({
      kind: 'roundtrip',
      progress: 'complete'
    })
  })

  it('folds workerDispatchIds > 2 into sub-fold and renders pausedAfter approval gate', () => {
    const graph = buildGroupTimelineGraph([
      makeMessage({
        id: 'm-sub',
        sequence: 1,
        turns: [
          makeTurn({
            operationId: 'op-sub',
            botId: 'b1',
            botName: 'WorkerLead',
            workerDispatchIds: ['w1', 'w2', 'w3', 'w4']
          })
        ]
      }),
      makeMessage({
        id: 'm-pause',
        sequence: 2,
        author: { kind: 'bot', id: 'b1', name: 'WorkerLead' },
        pausedAfter: 3,
        text: 'Reached max auto hops'
      }),
      makeMessage({
        id: 'm-resumed',
        sequence: 3,
        author: { kind: 'bot', id: 'b1', name: 'WorkerLead' },
        pausedAfter: 3,
        pausedResumed: true,
        text: 'Resumed'
      })
    ])

    const subNodes = graph.nodes.filter((n) => n.track === 'sub')
    expect(subNodes).toHaveLength(2)
    expect(subNodes[0].kind).toBe('sub-worker')
    expect(subNodes[1]).toMatchObject({
      kind: 'sub-fold',
      foldBadge: '+3'
    })
    expect(graph.arcs.find((a) => a.kind === 'sub-branch')).toMatchObject({
      fromNodeId: 'turn:m-sub:op-sub',
      toNodeId: subNodes[1].id,
      foldBadge: '+3'
    })

    const approvalWaiting = graph.nodes.find((n) => n.id === 'approval:m-pause')
    const approvalDone = graph.nodes.find((n) => n.id === 'approval:m-resumed')
    expect(approvalWaiting).toMatchObject({
      kind: 'approval',
      statusTone: 'warn',
      state: 'waiting',
      isExchange: true
    })
    expect(approvalDone).toMatchObject({
      kind: 'approval',
      statusTone: 'warn',
      state: 'done',
      isExchange: true
    })
  })
})

describe('diffTimelineTransitions', () => {
  it('returns zero animations on initial hydration and targets last non-sub node', () => {
    const graph = buildGroupTimelineGraph([
      makeMessage({
        id: 'm1',
        sequence: 1,
        turns: [
          makeTurn({
            operationId: 'op1',
            workerDispatchIds: ['w1']
          })
        ]
      })
    ])

    const plan = diffTimelineTransitions(null, graph)
    expect(plan).toEqual({
      isInitialHydration: true,
      addedNodeIds: [],
      addedTrunkNodeIds: [],
      openedArcIds: [],
      completedArcIds: [],
      addedInstantArcIds: [],
      commanderTargetNodeId: 'turn:m1:op1',
      commanderLeadLineTrunkNodeId: null
    })
  })

  it('tracks incremental trunk lead-line across sub-track and arc opening -> complete transitions', () => {
    const t0 = 1_700_000_000_000
    const prevMessages: BotGroupMessage[] = [
      makeMessage({
        id: 'm1',
        sequence: 1,
        createdAt: t0,
        turns: [
          makeTurn({
            operationId: 'op1',
            botId: 'lead',
            botName: 'Lead',
            mailed: ['dev'],
            workerDispatchIds: ['w1']
          })
        ]
      }),
      makeMessage({
        id: 'm2',
        sequence: 2,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 1_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [makeTurn({ operationId: 'op2', botId: 'dev', botName: 'Dev', reply: undefined })]
      })
    ]

    const prevGraph = buildGroupTimelineGraph(prevMessages)
    const initialStep = diffTimelineTransitions(
      buildGroupTimelineGraph([prevMessages[0]]),
      prevGraph
    )
    expect(initialStep.isInitialHydration).toBe(false)
    expect(initialStep.addedTrunkNodeIds).toEqual(['turn:m2:op2'])
    expect(initialStep.openedArcIds).toEqual(['arc:turn:m2:op2'])
    expect(initialStep.commanderTargetNodeId).toBe('turn:m2:op2')
    expect(initialStep.commanderLeadLineTrunkNodeId).toBe('turn:m2:op2')

    // Now op2 finishes and m3 adds a new trunk node
    const nextMessages: BotGroupMessage[] = [
      prevMessages[0],
      makeMessage({
        id: 'm2',
        sequence: 2,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 5_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [makeTurn({ operationId: 'op2', botId: 'dev', botName: 'Dev', reply: 'Done!' })]
      }),
      makeMessage({
        id: 'm3',
        sequence: 3,
        author: { kind: 'owner' },
        createdAt: t0 + 6_000,
        text: 'Thanks'
      })
    ]
    const nextGraph = buildGroupTimelineGraph(nextMessages)
    const diff = diffTimelineTransitions(prevGraph, nextGraph)

    expect(diff.isInitialHydration).toBe(false)
    expect(diff.addedNodeIds).toEqual(['user:m3'])
    expect(diff.addedTrunkNodeIds).toEqual(['user:m3'])
    expect(diff.completedArcIds).toEqual(['arc:turn:m2:op2'])
    expect(diff.openedArcIds).toEqual([])
    expect(diff.commanderTargetNodeId).toBe('user:m3')
    expect(diff.commanderLeadLineTrunkNodeId).toBe('user:m3')
  })
})
