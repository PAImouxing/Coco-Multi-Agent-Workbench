import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getStructuredAgentTimingSamples,
  getStructuredAgentTimingSummary,
  markStructuredAgentPromptDispatched,
  recordStructuredAgentConnectDone,
  recordStructuredAgentCreateDispatched,
  recordStructuredAgentFirstPaint,
  recordStructuredAgentFirstTextDelta,
  recordStructuredAgentHandshakeDone,
  recordStructuredAgentPrepareDone,
  recordStructuredAgentSendClicked,
  recordStructuredAgentTabOpened,
  recordStructuredAgentTurnCompleted,
  resetStructuredAgentTimingDiagnostics,
  sanitizeTimingCorrelationId
} from './structured-agent-timing-diagnostics'
import { recordRendererBreadcrumbFromRenderer } from '../../../ipc/crash-reporting/crash-reporting-renderer-breadcrumbs'

const ALLOWED_SAMPLE_KEYS = new Set([
  'timestamp',
  'agent',
  'sessionId',
  'correlationId',
  'stage',
  'path',
  'prepareMs',
  'connectMs',
  'initializeMs',
  'sessionOpenMs',
  'handshakeTotalMs',
  'sinceClickMs',
  'sinceDispatchMs',
  'sinceConnectMs',
  'paintDelayMs',
  'totalMs',
  'resumed',
  'cancelled'
])

describe('structured-agent timing diagnostics', () => {
  beforeEach(() => {
    resetStructuredAgentTimingDiagnostics()
  })

  afterEach(() => {
    resetStructuredAgentTimingDiagnostics()
    vi.restoreAllMocks()
  })

  it('records full lifecycle once per turn, resets on next turn, and keeps scalar-only whitelisted fields', () => {
    recordStructuredAgentPrepareDone({
      agent: 'gemini',
      sessionId: 'sess-1',
      prepareMs: 42,
      now: 1000
    })
    recordStructuredAgentConnectDone({
      agent: 'gemini',
      sessionId: 'sess-1',
      path: 'standby_hit',
      connectMs: 18,
      now: 1018
    })
    recordStructuredAgentHandshakeDone({
      agent: 'gemini',
      sessionId: 'sess-1',
      initializeMs: 12,
      sessionOpenMs: 65,
      handshakeTotalMs: 82,
      resumed: false,
      now: 1100
    })
    markStructuredAgentPromptDispatched({
      agent: 'gemini',
      sessionId: 'sess-1',
      now: 1200
    })

    // First text delta records once per turn; subsequent deltas in the same turn return false.
    expect(
      recordStructuredAgentFirstTextDelta({
        agent: 'gemini',
        sessionId: 'sess-1',
        now: 1450
      })
    ).toBe(true)
    expect(
      recordStructuredAgentFirstTextDelta({
        agent: 'gemini',
        sessionId: 'sess-1',
        now: 1490
      })
    ).toBe(false)

    recordStructuredAgentTurnCompleted({
      agent: 'gemini',
      sessionId: 'sess-1',
      cancelled: false,
      now: 2000
    })

    // Next turn on the same session resets first-delta tracking automatically.
    markStructuredAgentPromptDispatched({
      agent: 'gemini',
      sessionId: 'sess-1',
      now: 3000
    })
    expect(
      recordStructuredAgentFirstTextDelta({
        agent: 'gemini',
        sessionId: 'sess-1',
        now: 3110
      })
    ).toBe(true)
    expect(
      recordStructuredAgentFirstTextDelta({
        agent: 'gemini',
        sessionId: 'sess-1',
        now: 3150
      })
    ).toBe(false)
    recordStructuredAgentTurnCompleted({
      agent: 'gemini',
      sessionId: 'sess-1',
      cancelled: true,
      now: 3500
    })

    const samples = getStructuredAgentTimingSamples()
    expect(samples.map((s) => s.stage)).toEqual([
      'prepare_done',
      'connect_done',
      'handshake_done',
      'prompt_dispatched',
      'first_text_delta',
      'turn_completed',
      'prompt_dispatched',
      'first_text_delta',
      'turn_completed'
    ])

    const handshake = samples.find((s) => s.stage === 'handshake_done')
    expect(handshake).toMatchObject({
      agent: 'gemini',
      sessionId: 'sess-1',
      path: 'standby_hit',
      connectMs: 18,
      initializeMs: 12,
      sessionOpenMs: 65,
      handshakeTotalMs: 82,
      sinceConnectMs: 82,
      resumed: false
    })

    const firstDeltas = samples.filter((s) => s.stage === 'first_text_delta')
    expect(firstDeltas).toHaveLength(2)
    expect(firstDeltas[0]?.sinceDispatchMs).toBe(250)
    expect(firstDeltas[0]?.sinceConnectMs).toBe(432)
    expect(firstDeltas[1]?.sinceDispatchMs).toBe(110)
    expect(firstDeltas[1]?.sinceConnectMs).toBe(2092)

    const completed = samples.filter((s) => s.stage === 'turn_completed')
    expect(completed).toHaveLength(2)
    expect(completed[0]).toMatchObject({ totalMs: 800, cancelled: false })
    expect(completed[1]).toMatchObject({ totalMs: 500, cancelled: true })

    // Lie-detector: every sample key must be in the scalar whitelist and never hold objects or sensitive fields.
    for (const sample of samples) {
      for (const [key, value] of Object.entries(sample)) {
        expect(ALLOWED_SAMPLE_KEYS.has(key)).toBe(true)
        expect(['string', 'number', 'boolean']).toContain(typeof value)
      }
    }
  })

  it('filters samples and summary by agent and computes P50/P95 and byPath accurately', () => {
    // Empty summary returns nulls and zeroed path counters.
    expect(getStructuredAgentTimingSummary()).toEqual({
      count: 0,
      clickToPrepareMsP50: null,
      clickToPrepareMsP95: null,
      prepareMsP50: null,
      prepareMsP95: null,
      connectMsP50: null,
      connectMsP95: null,
      handshakeMsP50: null,
      handshakeMsP95: null,
      firstDeltaMsP50: null,
      firstDeltaMsP95: null,
      firstPaintMsP50: null,
      firstPaintMsP95: null,
      clickToFirstPaintMsP50: null,
      clickToFirstPaintMsP95: null,
      byPath: {
        relay_reattach: 0,
        relay_spawn: 0,
        standby_hit: 0,
        direct_spawn: 0
      }
    })

    // Agent A: gemini (2 sessions)
    recordStructuredAgentPrepareDone({ agent: 'gemini', sessionId: 'g-1', prepareMs: 20, now: 100 })
    recordStructuredAgentConnectDone({
      agent: 'gemini',
      sessionId: 'g-1',
      path: 'standby_hit',
      connectMs: 10,
      now: 110
    })
    recordStructuredAgentHandshakeDone({
      agent: 'gemini',
      sessionId: 'g-1',
      initializeMs: 5,
      sessionOpenMs: 25,
      handshakeTotalMs: 40,
      resumed: false,
      now: 150
    })
    markStructuredAgentPromptDispatched({ agent: 'gemini', sessionId: 'g-1', now: 200 })
    recordStructuredAgentFirstTextDelta({ agent: 'gemini', sessionId: 'g-1', now: 300 })

    recordStructuredAgentPrepareDone({ agent: 'gemini', sessionId: 'g-2', prepareMs: 80, now: 400 })
    recordStructuredAgentConnectDone({
      agent: 'gemini',
      sessionId: 'g-2',
      path: 'direct_spawn',
      connectMs: 300,
      now: 700
    })
    recordStructuredAgentHandshakeDone({
      agent: 'gemini',
      sessionId: 'g-2',
      initializeMs: 30,
      sessionOpenMs: 120,
      handshakeTotalMs: 180,
      resumed: true,
      now: 880
    })
    markStructuredAgentPromptDispatched({ agent: 'gemini', sessionId: 'g-2', now: 900 })
    recordStructuredAgentFirstTextDelta({ agent: 'gemini', sessionId: 'g-2', now: 1300 })

    // Agent B: opencode (1 session)
    recordStructuredAgentPrepareDone({
      agent: 'opencode',
      sessionId: 'o-1',
      prepareMs: 500,
      now: 1000
    })
    recordStructuredAgentConnectDone({
      agent: 'opencode',
      sessionId: 'o-1',
      path: 'relay_reattach',
      connectMs: 900,
      now: 1900
    })
    recordStructuredAgentHandshakeDone({
      agent: 'opencode',
      sessionId: 'o-1',
      initializeMs: 100,
      sessionOpenMs: 400,
      handshakeTotalMs: 600,
      resumed: true,
      now: 2500
    })
    markStructuredAgentPromptDispatched({ agent: 'opencode', sessionId: 'o-1', now: 2600 })
    recordStructuredAgentFirstTextDelta({ agent: 'opencode', sessionId: 'o-1', now: 3500 })

    const geminiSamples = getStructuredAgentTimingSamples('gemini')
    expect(geminiSamples).toHaveLength(10)
    expect(geminiSamples.every((s) => s.agent === 'gemini')).toBe(true)

    const geminiSummary = getStructuredAgentTimingSummary('gemini')
    expect(geminiSummary).toEqual({
      count: 10,
      clickToPrepareMsP50: null,
      clickToPrepareMsP95: null,
      prepareMsP50: 20,
      prepareMsP95: 80,
      connectMsP50: 10,
      connectMsP95: 300,
      handshakeMsP50: 40,
      handshakeMsP95: 180,
      firstDeltaMsP50: 100,
      firstDeltaMsP95: 400,
      firstPaintMsP50: null,
      firstPaintMsP95: null,
      clickToFirstPaintMsP50: null,
      clickToFirstPaintMsP95: null,
      byPath: {
        relay_reattach: 0,
        relay_spawn: 0,
        standby_hit: 1,
        direct_spawn: 1
      }
    })

    const allSummary = getStructuredAgentTimingSummary()
    expect(allSummary.count).toBe(15)
    expect(allSummary.prepareMsP50).toBe(80)
    expect(allSummary.prepareMsP95).toBe(500)
    expect(allSummary.connectMsP50).toBe(300)
    expect(allSummary.connectMsP95).toBe(900)
    expect(allSummary.handshakeMsP50).toBe(180)
    expect(allSummary.handshakeMsP95).toBe(600)
    expect(allSummary.firstDeltaMsP50).toBe(400)
    expect(allSummary.firstDeltaMsP95).toBe(900)
    expect(allSummary.byPath).toEqual({
      relay_reattach: 1,
      relay_spawn: 0,
      standby_hit: 1,
      direct_spawn: 1
    })
  })

  it('caps ring buffer at 200 samples and bounds tracked sessions without leaking', () => {
    for (let i = 0; i < 260; i += 1) {
      recordStructuredAgentPrepareDone({
        agent: 'opencode',
        sessionId: `sess-${i}`,
        prepareMs: i + 1,
        now: 1000 + i
      })
    }

    const samples = getStructuredAgentTimingSamples()
    expect(samples).toHaveLength(200)
    expect(samples[0]?.sessionId).toBe('sess-60')
    expect(samples[199]?.sessionId).toBe('sess-259')

    // Track >200 distinct sessions through prompt dispatch + first delta without throwing.
    resetStructuredAgentTimingDiagnostics()
    for (let i = 0; i < 230; i += 1) {
      markStructuredAgentPromptDispatched({
        agent: 'gemini',
        sessionId: `tracked-${i}`,
        now: 5000 + i
      })
    }
    expect(
      recordStructuredAgentFirstTextDelta({
        agent: 'gemini',
        sessionId: 'tracked-229',
        now: 5500
      })
    ).toBe(true)
    const latestDelta = getStructuredAgentTimingSamples('gemini').find(
      (s) => s.stage === 'first_text_delta'
    )
    expect(latestDelta?.sinceDispatchMs).toBe(271)
  })

  it('sanitizes negative, NaN, and non-finite durations to 0', () => {
    recordStructuredAgentPrepareDone({
      agent: 'claude',
      sessionId: 'bad-1',
      prepareMs: -42,
      now: 1000
    })
    recordStructuredAgentConnectDone({
      agent: 'claude',
      sessionId: 'bad-1',
      path: 'relay_spawn',
      connectMs: Number.NaN,
      now: 1000
    })
    recordStructuredAgentHandshakeDone({
      agent: 'claude',
      sessionId: 'bad-1',
      initializeMs: Number.POSITIVE_INFINITY,
      sessionOpenMs: Number.NEGATIVE_INFINITY,
      handshakeTotalMs: -1,
      resumed: false,
      now: 900
    })
    markStructuredAgentPromptDispatched({
      agent: 'claude',
      sessionId: 'bad-1',
      now: 2000
    })
    // Clock skew (now < dispatchedAt) clamps to 0.
    expect(
      recordStructuredAgentFirstTextDelta({
        agent: 'claude',
        sessionId: 'bad-1',
        now: 1500
      })
    ).toBe(true)
    recordStructuredAgentTurnCompleted({
      agent: 'claude',
      sessionId: 'bad-1',
      now: 1400
    })

    const samples = getStructuredAgentTimingSamples('claude')
    expect(samples[0]?.prepareMs).toBe(0)
    expect(samples[1]?.connectMs).toBe(0)
    expect(samples[2]?.initializeMs).toBe(0)
    expect(samples[2]?.sessionOpenMs).toBe(0)
    expect(samples[2]?.handshakeTotalMs).toBe(0)
    expect(samples[2]?.sinceConnectMs).toBe(0)
    expect(samples[4]?.sinceDispatchMs).toBe(0)
    expect(samples[5]?.totalMs).toBe(0)
  })

  it('emits sanitized debug console output only when COCO_AGENT_TIMING_DEBUG=1', () => {
    const previous = process.env.COCO_AGENT_TIMING_DEBUG
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      delete process.env.COCO_AGENT_TIMING_DEBUG
      recordStructuredAgentPrepareDone({ agent: 'gemini', prepareMs: 10, now: 100 })
      expect(infoSpy).not.toHaveBeenCalled()

      process.env.COCO_AGENT_TIMING_DEBUG = '1'
      recordStructuredAgentPrepareDone({ agent: 'gemini', prepareMs: 15, now: 200 })
      expect(infoSpy).toHaveBeenCalledTimes(1)
      expect(infoSpy).toHaveBeenCalledWith(
        '[structured-agent-timing]',
        JSON.stringify({ timestamp: 200, agent: 'gemini', stage: 'prepare_done', prepareMs: 15 })
      )
    } finally {
      if (previous === undefined) {
        delete process.env.COCO_AGENT_TIMING_DEBUG
      } else {
        process.env.COCO_AGENT_TIMING_DEBUG = previous
      }
    }
  })

  it('#10 回归：点击起点→准备→建连→握手→发包→首字→渲染首绘→结束全链路脱敏串联，且首绘同轮去重', () => {
    // Unsanitized raw IDs containing paths/secrets are hashed into opaque tokens.
    const rawCorrelation = 'C:\\Users\\alice\\secret-token-xyz'
    const sanitized = sanitizeTimingCorrelationId(rawCorrelation)
    expect(sanitized).toMatch(/^t-[a-f0-9]{12}$/)
    expect(sanitized).not.toContain('alice')
    expect(sanitized).not.toContain('secret')

    // 1. User clicks Send before sessionId exists (first chat launch) via renderer breadcrumb bridge.
    recordRendererBreadcrumbFromRenderer({
      name: 'structured_agent_timing_send_clicked',
      data: { agent: 'antigravity', correlationId: rawCorrelation, at: 1000, prompt: 'SHOULD_DROP' }
    })

    // 2. Main process creates session and executes prepare -> connect(after spawned) -> handshake -> dispatch -> first_text_delta.
    recordStructuredAgentPrepareDone({
      agent: 'antigravity',
      sessionId: 'sess-e2e',
      prepareMs: 30,
      now: 1040
    })
    recordStructuredAgentConnectDone({
      agent: 'antigravity',
      sessionId: 'sess-e2e',
      path: 'standby_hit',
      connectMs: 12,
      now: 1052
    })
    recordStructuredAgentHandshakeDone({
      agent: 'antigravity',
      sessionId: 'sess-e2e',
      initializeMs: 8,
      sessionOpenMs: 22,
      handshakeTotalMs: 30,
      resumed: false,
      now: 1082
    })
    markStructuredAgentPromptDispatched({
      agent: 'antigravity',
      sessionId: 'sess-e2e',
      now: 1100
    })
    expect(
      recordStructuredAgentFirstTextDelta({
        agent: 'antigravity',
        sessionId: 'sess-e2e',
        now: 1260
      })
    ).toBe(true)

    // 3. Renderer reports actual first_paint frame via breadcrumb bridge (second call in same turn is deduped).
    recordRendererBreadcrumbFromRenderer({
      name: 'structured_agent_timing_first_paint',
      data: { sessionId: 'sess-e2e', at: 1276, text: 'SHOULD_NEVER_STORE' }
    })
    expect(
      recordStructuredAgentFirstPaint({
        sessionId: 'sess-e2e',
        now: 1290
      })
    ).toBe(false)

    recordStructuredAgentTurnCompleted({
      agent: 'antigravity',
      sessionId: 'sess-e2e',
      cancelled: false,
      now: 1600
    })

    const chain = getStructuredAgentTimingSamples('antigravity')
    expect(chain.map((s) => s.stage)).toEqual([
      'send_clicked',
      'prepare_done',
      'connect_done',
      'handshake_done',
      'prompt_dispatched',
      'first_text_delta',
      'first_paint',
      'turn_completed'
    ])
    // All stages share the exact same sanitized correlationId and zero sensitive fields leak.
    for (const sample of chain) {
      expect(sample.correlationId).toBe(sanitized)
      for (const [key, value] of Object.entries(sample)) {
        expect(ALLOWED_SAMPLE_KEYS.has(key)).toBe(true)
        expect(['string', 'number', 'boolean']).toContain(typeof value)
        expect(String(value)).not.toContain('SHOULD_DROP')
        expect(String(value)).not.toContain('SHOULD_NEVER_STORE')
      }
    }

    const firstPaint = chain.find((s) => s.stage === 'first_paint')
    expect(firstPaint).toMatchObject({
      agent: 'antigravity',
      sessionId: 'sess-e2e',
      correlationId: sanitized,
      path: 'standby_hit',
      sinceClickMs: 276,
      sinceDispatchMs: 176,
      paintDelayMs: 16
    })

    const summary = getStructuredAgentTimingSummary('antigravity')
    expect(summary.firstPaintMsP50).toBe(176)
    expect(summary.clickToFirstPaintMsP50).toBe(276)

    // Explicit direct click with existing sessionId starts a fresh correlation token.
    const nextToken = recordStructuredAgentSendClicked({
      agent: 'antigravity',
      sessionId: 'sess-e2e',
      now: 2000
    })
    expect(nextToken).toMatch(/^t-[a-f0-9]{12}$/)
    expect(nextToken).not.toBe(sanitized)
  })

  it('records Claude staged timing chain (connect_done -> prompt_dispatched -> first_text_delta -> turn_completed) (#13)', () => {
    recordStructuredAgentConnectDone({
      agent: 'claude',
      sessionId: 'claude-sess-1',
      path: 'direct_spawn',
      connectMs: 64,
      now: 1000
    })
    markStructuredAgentPromptDispatched({
      agent: 'claude',
      sessionId: 'claude-sess-1',
      now: 1050
    })
    expect(
      recordStructuredAgentFirstTextDelta({
        agent: 'claude',
        sessionId: 'claude-sess-1',
        now: 1210
      })
    ).toBe(true)
    recordStructuredAgentTurnCompleted({
      agent: 'claude',
      sessionId: 'claude-sess-1',
      cancelled: false,
      now: 1550
    })

    const claudeSamples = getStructuredAgentTimingSamples('claude')
    expect(claudeSamples.map((s) => s.stage)).toEqual([
      'connect_done',
      'prompt_dispatched',
      'first_text_delta',
      'turn_completed'
    ])
    expect(claudeSamples[0]).toMatchObject({ path: 'direct_spawn', connectMs: 64 })
    expect(claudeSamples[2]).toMatchObject({ sinceDispatchMs: 160, sinceConnectMs: 210 })
    expect(claudeSamples[3]).toMatchObject({ totalMs: 500, cancelled: false })

    const summary = getStructuredAgentTimingSummary('claude')
    expect(summary.connectMsP50).toBe(64)
    expect(summary.firstDeltaMsP50).toBe(160)
    expect(summary.byPath.direct_spawn).toBe(1)
  })

  it('tracks tab_opened and create_dispatched before prepare_done without consuming pendingClick and summarizes clickToPrepareMs', () => {
    const rawCorrelation = 'secret-prompt-and-path/C:/Users/demo'
    const sanitized = sanitizeTimingCorrelationId(rawCorrelation)
    expect(sanitized).toMatch(/^t-[a-f0-9]{12}$/)

    recordRendererBreadcrumbFromRenderer({
      name: 'structured_agent_timing_send_clicked',
      data: { agent: 'gemini', correlationId: rawCorrelation, at: 1000, prompt: 'SHOULD_DROP' }
    })
    recordRendererBreadcrumbFromRenderer({
      name: 'structured_agent_timing_tab_opened',
      data: { agent: 'gemini', at: 1025, path: 'C:/SECRET_PATH' }
    })
    recordRendererBreadcrumbFromRenderer({
      name: 'structured_agent_timing_create_dispatched',
      data: { agent: 'gemini', at: 1040, prompt: 'SHOULD_DROP_2' }
    })
    // Missing agent should be silently ignored without creating a sample.
    recordRendererBreadcrumbFromRenderer({
      name: 'structured_agent_timing_tab_opened',
      data: { at: 1045 }
    })
    // Now backend assigns sessionId and claims the still-pending click at prepare_done.
    recordStructuredAgentPrepareDone({
      agent: 'gemini',
      sessionId: 'sess-new-1',
      prepareMs: 90,
      now: 1120
    })
    recordStructuredAgentFirstPaint({
      agent: 'gemini',
      sessionId: 'sess-new-1',
      now: 1400
    })

    // Second click->prepare sample for P50/P95 verification.
    recordStructuredAgentSendClicked({ agent: 'gemini', now: 2000 })
    recordStructuredAgentTabOpened({ agent: 'gemini', now: 2010 })
    recordStructuredAgentCreateDispatched({ agent: 'gemini', now: 2020 })
    recordStructuredAgentPrepareDone({
      agent: 'gemini',
      sessionId: 'sess-new-2',
      prepareMs: 200,
      now: 2300
    })

    const geminiSamples = getStructuredAgentTimingSamples('gemini')
    expect(geminiSamples.map((s) => s.stage)).toEqual([
      'send_clicked',
      'tab_opened',
      'create_dispatched',
      'prepare_done',
      'first_paint',
      'send_clicked',
      'tab_opened',
      'create_dispatched',
      'prepare_done'
    ])

    const firstChain = geminiSamples.slice(0, 5)
    for (const sample of firstChain) {
      expect(sample.correlationId).toBe(sanitized)
      for (const [key, value] of Object.entries(sample)) {
        expect(ALLOWED_SAMPLE_KEYS.has(key)).toBe(true)
        expect(String(value)).not.toContain('SHOULD_DROP')
        expect(String(value)).not.toContain('SECRET_PATH')
      }
    }
    expect(firstChain[1]).toMatchObject({ stage: 'tab_opened', sinceClickMs: 25 })
    expect(firstChain[2]).toMatchObject({ stage: 'create_dispatched', sinceClickMs: 40 })
    expect(firstChain[3]).toMatchObject({
      stage: 'prepare_done',
      sessionId: 'sess-new-1',
      prepareMs: 90,
      sinceClickMs: 120
    })

    const summary = getStructuredAgentTimingSummary('gemini')
    expect(summary.clickToPrepareMsP50).toBe(120)
    expect(summary.clickToPrepareMsP95).toBe(300)
  })
})
