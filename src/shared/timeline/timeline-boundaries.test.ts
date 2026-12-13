import { describe, expect, it } from 'vitest'
import type { BotGroupMessage, BotGroupRemoteAsk, BotGroupTurn } from '../bots/bot-group-schema'
import { buildGroupTimelineGraph, packArcLanes } from './index'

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

describe('buildGroupTimelineGraph boundary hardening', () => {
  it('prioritizes persisted turn duration over observed and estimated durations', () => {
    const t0 = 1_700_000_000_000
    const graph = buildGroupTimelineGraph(
      [
        makeMessage({
          id: 'm-dur-1',
          sequence: 1,
          createdAt: t0,
          turns: [
            makeTurn({
              operationId: 'op-lead-dur',
              botId: 'lead',
              botName: 'Lead',
              startedAt: t0,
              completedAt: t0 + 3_000,
              mailed: ['dev', 'qa']
            })
          ]
        }),
        makeMessage({
          id: 'm-dur-2',
          sequence: 2,
          author: { kind: 'bot', id: 'dev', name: 'Dev' },
          createdAt: t0 + 25_000,
          requester: { id: 'lead', name: 'Lead' },
          turns: [
            makeTurn({
              operationId: 'op-dev-dur',
              botId: 'dev',
              botName: 'Dev',
              startedAt: t0 + 5_000,
              completedAt: t0 + 15_000,
              reply: 'Done with timestamps'
            })
          ]
        }),
        makeMessage({
          id: 'm-dur-3',
          sequence: 3,
          author: { kind: 'bot', id: 'qa', name: 'QA' },
          createdAt: t0 + 30_000,
          requester: { id: 'lead', name: 'Lead' },
          turns: [
            makeTurn({
              operationId: 'op-qa-dur',
              botId: 'qa',
              botName: 'QA',
              reply: 'Done with observed'
            })
          ]
        })
      ],
      {
        observedTurnDurationsMs: new Map([
          ['op-dev-dur', 4_000],
          ['op-qa-dur', 6_000]
        ])
      }
    )

    expect(graph.nodes.find((n) => n.id === 'turn:m-dur-1:op-lead-dur')).toMatchObject({
      durationText: '3s',
      durationEstimated: false
    })
    expect(graph.nodes.find((n) => n.id === 'turn:m-dur-2:op-dev-dur')).toMatchObject({
      durationText: '10s',
      durationEstimated: false
    })
    expect(graph.arcs.find((a) => a.toNodeId === 'turn:m-dur-2:op-dev-dur')).toMatchObject({
      durationText: '10s',
      durationEstimated: false
    })
    expect(graph.nodes.find((n) => n.id === 'turn:m-dur-3:op-qa-dur')).toMatchObject({
      durationText: '6s',
      durationEstimated: false
    })
    expect(graph.arcs.find((a) => a.toNodeId === 'turn:m-dur-3:op-qa-dur')).toMatchObject({
      durationText: '6s',
      durationEstimated: false
    })
  })

  it('falls back to estimated duration with ~ prefix on legacy arcs without polluting nodes', () => {
    const t0 = 1_700_000_000_000
    const graph = buildGroupTimelineGraph([
      makeMessage({
        id: 'm-leg-1',
        sequence: 1,
        createdAt: t0,
        turns: [
          makeTurn({
            operationId: 'op-leg-lead',
            botId: 'lead',
            botName: 'Lead',
            mailed: ['dev', 'qa']
          })
        ]
      }),
      makeMessage({
        id: 'm-leg-2',
        sequence: 2,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 12_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [makeTurn({ operationId: 'op-leg-dev', botId: 'dev', botName: 'Dev', reply: 'ok' })]
      }),
      makeMessage({
        id: 'm-leg-3',
        sequence: 3,
        author: { kind: 'bot', id: 'qa', name: 'QA' },
        createdAt: t0 + 500,
        requester: { id: 'lead', name: 'Lead' },
        turns: [makeTurn({ operationId: 'op-leg-qa', botId: 'qa', botName: 'QA', reply: 'fast' })]
      })
    ])

    const leadNode = graph.nodes.find((n) => n.id === 'turn:m-leg-1:op-leg-lead')
    const devNode = graph.nodes.find((n) => n.id === 'turn:m-leg-2:op-leg-dev')
    expect(leadNode?.durationText).toBeUndefined()
    expect(leadNode?.durationEstimated).toBeUndefined()
    expect(devNode?.durationText).toBeUndefined()
    expect(devNode?.durationEstimated).toBeUndefined()

    expect(graph.arcs.find((a) => a.toNodeId === 'turn:m-leg-2:op-leg-dev')).toMatchObject({
      durationText: '~12s',
      durationEstimated: true
    })
    expect(graph.arcs.find((a) => a.toNodeId === 'turn:m-leg-3:op-leg-qa')).toMatchObject({
      durationText: '~<1s',
      durationEstimated: true
    })
  })

  it('maps cancelled local turns (cancelled flag or groupTurnInactive) and stopped remote asks to cancelled + muted outbound', () => {
    const t0 = 1_700_000_000_000
    const graph = buildGroupTimelineGraph([
      makeMessage({
        id: 'm-cancel-1',
        sequence: 1,
        createdAt: t0,
        turns: [
          makeTurn({
            operationId: 'op-c-lead',
            botId: 'lead',
            botName: 'Lead',
            mailed: ['dev', 'qa']
          })
        ],
        remoteAsks: [
          makeRemoteAsk({ requestId: 'r-stopped', state: 'sent', stopped: true }),
          makeRemoteAsk({
            requestId: 'r-failed-stopped',
            state: 'failed',
            stopped: true,
            error: 'refused'
          })
        ]
      }),
      makeMessage({
        id: 'm-cancel-2',
        sequence: 2,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 2_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [
          makeTurn({
            operationId: 'op-c-dev',
            botId: 'dev',
            botName: 'Dev',
            reply: undefined,
            cancelled: true
          })
        ]
      }),
      makeMessage({
        id: 'm-cancel-3',
        sequence: 3,
        author: { kind: 'bot', id: 'qa', name: 'QA' },
        createdAt: t0 + 4_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [
          makeTurn({
            operationId: 'op-c-qa',
            botId: 'qa',
            botName: 'QA',
            reply: undefined,
            error: 'stopped',
            failure: { code: 'groupTurnInactive' }
          })
        ]
      })
    ])

    expect(graph.nodes.find((n) => n.id === 'turn:m-cancel-2:op-c-dev')).toMatchObject({
      state: 'cancelled',
      statusTone: 'muted',
      statusText: '已取消',
      isError: false
    })
    expect(graph.arcs.find((a) => a.toNodeId === 'turn:m-cancel-2:op-c-dev')).toMatchObject({
      kind: 'outbound',
      tone: 'muted',
      progress: 'complete'
    })

    expect(graph.nodes.find((n) => n.id === 'turn:m-cancel-3:op-c-qa')).toMatchObject({
      state: 'cancelled',
      statusTone: 'muted',
      statusText: '已取消',
      isError: false
    })
    expect(graph.arcs.find((a) => a.toNodeId === 'turn:m-cancel-3:op-c-qa')).toMatchObject({
      kind: 'outbound',
      tone: 'muted',
      progress: 'complete'
    })

    expect(graph.nodes.find((n) => n.id === 'ask:m-cancel-1:r-stopped')).toMatchObject({
      state: 'cancelled',
      statusTone: 'muted',
      statusText: '已取消',
      body: '已取消等待远端回复',
      isError: false
    })
    expect(graph.arcs.find((a) => a.toNodeId === 'ask:m-cancel-1:r-stopped')).toMatchObject({
      kind: 'outbound',
      tone: 'muted',
      progress: 'complete'
    })

    expect(graph.nodes.find((n) => n.id === 'ask:m-cancel-1:r-failed-stopped')).toMatchObject({
      state: 'error',
      isError: true
    })
    expect(graph.arcs.find((a) => a.toNodeId === 'ask:m-cancel-1:r-failed-stopped')?.kind).toBe(
      'broken'
    )
  })

  it('emits retry arcs for retryCount > 0 and same-round re-dispatch after failure, and packs retry lanes', () => {
    const t0 = 1_700_000_000_000
    const graph = buildGroupTimelineGraph([
      makeMessage({
        id: 'm-r1',
        sequence: 1,
        createdAt: t0,
        turns: [
          makeTurn({
            operationId: 'op-r-lead',
            botId: 'lead',
            botName: 'Lead',
            mailed: ['dev', 'qa']
          })
        ]
      }),
      makeMessage({
        id: 'm-r2',
        sequence: 2,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 2_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [
          makeTurn({
            operationId: 'op-r-dev-fail',
            botId: 'dev',
            botName: 'Dev',
            reply: undefined,
            error: 'timeout'
          })
        ]
      }),
      makeMessage({
        id: 'm-r3',
        sequence: 3,
        author: { kind: 'bot', id: 'qa', name: 'QA' },
        createdAt: t0 + 3_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [
          makeTurn({
            operationId: 'op-r-qa-retry',
            botId: 'qa',
            botName: 'QA',
            retryCount: 1,
            startedAt: t0 + 2_000,
            completedAt: t0 + 5_000,
            reply: 'Retried directly'
          })
        ]
      }),
      makeMessage({
        id: 'm-r4',
        sequence: 4,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 8_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [
          makeTurn({
            operationId: 'op-r-dev-ok',
            botId: 'dev',
            botName: 'Dev',
            reply: 'Recovered in same round'
          })
        ]
      })
    ])

    const qaRetryArc = graph.arcs.find((a) => a.toNodeId === 'turn:m-r3:op-r-qa-retry')
    const devRetryArc = graph.arcs.find((a) => a.toNodeId === 'turn:m-r4:op-r-dev-ok')
    expect(qaRetryArc).toMatchObject({
      kind: 'retry',
      tone: 'warn',
      progress: 'complete',
      durationText: '3s',
      durationEstimated: false
    })
    expect(devRetryArc).toMatchObject({
      kind: 'retry',
      tone: 'warn',
      progress: 'complete',
      durationText: '~8s',
      durationEstimated: true
    })

    const packed = packArcLanes([
      {
        id: 'rt',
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
        id: 're',
        kind: 'retry',
        fromIdx: 2,
        toIdx: 4,
        fromNodeId: 'n2',
        toNodeId: 'n4',
        agent: 'codex',
        tone: 'warn',
        lane: 0,
        progress: 'complete'
      }
    ])
    expect(packed.find((a) => a.id === 'rt')?.lane).toBe(0)
    expect(packed.find((a) => a.id === 're')?.lane).toBe(1)
  })

  it('never misclassifies normal collaboration across different owner rounds as retry', () => {
    const t0 = 1_700_000_000_000
    const graph = buildGroupTimelineGraph([
      makeMessage({
        id: 'm-round1-owner',
        sequence: 1,
        createdAt: t0,
        turns: [
          makeTurn({
            operationId: 'op-r1-lead',
            botId: 'lead',
            botName: 'Lead',
            mailed: ['dev']
          })
        ]
      }),
      makeMessage({
        id: 'm-round1-dev-fail',
        sequence: 2,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 2_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [
          makeTurn({
            operationId: 'op-r1-dev',
            botId: 'dev',
            botName: 'Dev',
            reply: undefined,
            error: 'network error'
          })
        ]
      }),
      makeMessage({
        id: 'm-round2-owner',
        sequence: 3,
        createdAt: t0 + 60_000,
        turns: [
          makeTurn({
            operationId: 'op-r2-lead',
            botId: 'lead',
            botName: 'Lead',
            mailed: ['dev']
          })
        ]
      }),
      makeMessage({
        id: 'm-round2-dev-ok',
        sequence: 4,
        author: { kind: 'bot', id: 'dev', name: 'Dev' },
        createdAt: t0 + 65_000,
        requester: { id: 'lead', name: 'Lead' },
        turns: [
          makeTurn({
            operationId: 'op-r2-dev',
            botId: 'dev',
            botName: 'Dev',
            reply: 'Fresh round answer'
          })
        ]
      })
    ])

    expect(graph.arcs.find((a) => a.toNodeId === 'turn:m-round2-dev-ok:op-r2-dev')).toMatchObject({
      kind: 'roundtrip',
      tone: 'ok',
      progress: 'complete'
    })
  })
})
