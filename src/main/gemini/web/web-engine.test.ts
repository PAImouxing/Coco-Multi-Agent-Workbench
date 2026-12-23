import { ChildProcess } from 'node:child_process'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Window } from 'happy-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GeminiWebBridgeEngine,
  type GeminiWebEngineEvent,
  type GeminiWebEngineTransport,
  type GeminiWebWindowControl
} from './web-engine'
import { ALL_GEMINI_WEB_ERROR_CODES, mapGeminiWebError, redactErrorDetail } from './web-errors'
import {
  GEMINI_WEB_CONSENT_VERSION,
  GEMINI_WEB_COOLDOWN_MS,
  GeminiWebStateStore
} from './web-store'
import { WindowHelperProcess, type WindowHostResponseEvent } from './window-helper'
import { GeminiWebWsServer } from './ws-server'
import type { GeminiWebEnvelope } from './ws-protocol'

type BgModule = {
  handleTabCommand: (
    msg: Record<string, unknown>,
    sendReply: (type: string, payload: Record<string, unknown>, requestId?: string) => boolean
  ) => Promise<void>
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function restoreChrome(hasPrev: boolean, prev: unknown): void {
  if (hasPrev) {
    Reflect.set(globalThis, 'chrome', prev)
  } else {
    Reflect.deleteProperty(globalThis, 'chrome')
  }
}

function createMockWsServer(
  isAuthenticated: () => boolean,
  sendRequest: (type: string) => Promise<GeminiWebEnvelope>
): GeminiWebWsServer {
  const server = new GeminiWebWsServer()
  vi.spyOn(server, 'getStats').mockImplementation(() => ({
    port: 0,
    authenticated: isAuthenticated(),
    sessionId: '00000000-0000-0000-0000-000000000001',
    extensionOrigin: 'chrome-extension://test',
    lastHeartbeatAt: null,
    heartbeatCount: 0,
    lastActivityAt: null
  }))
  vi.spyOn(server, 'sendRequest').mockImplementation((type) => sendRequest(type))
  vi.spyOn(server, 'close').mockResolvedValue(undefined)
  return server
}

function createMockWindowHelper(options?: {
  show?: () => Promise<{ ok: boolean; error?: string }>
  hide?: () => Promise<{ ok: boolean; error?: string }>
}): WindowHelperProcess {
  const helper = new WindowHelperProcess(new ChildProcess())
  vi.spyOn(helper, 'show').mockImplementation(async (): Promise<WindowHostResponseEvent> => {
    const result = options?.show ? await options.show() : { ok: true }
    return { type: 'response', id: 'mock-show', ...result }
  })
  vi.spyOn(helper, 'hide').mockImplementation(async (): Promise<WindowHostResponseEvent> => {
    const result = options?.hide ? await options.hide() : { ok: true }
    return { type: 'response', id: 'mock-hide', ...result }
  })
  return helper
}

type RequestHandler = (
  type: string,
  payload: Record<string, unknown>
) => Promise<Record<string, unknown>> | Record<string, unknown>

const createdDirs: string[] = []

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-web-engine-'))
  createdDirs.push(dir)
  return dir
}

function createMockTransport(handler: RequestHandler): {
  transport: GeminiWebEngineTransport
  emitEvent: (type: string, payload: Record<string, unknown>) => void
  sentCalls: { type: string; payload: Record<string, unknown> }[]
  setConnected: (connected: boolean) => void
} {
  let connected = true
  let seq = 0
  const listeners = new Set<(env: GeminiWebEnvelope) => void>()
  const sentCalls: { type: string; payload: Record<string, unknown> }[] = []

  const transport: GeminiWebEngineTransport = {
    isConnected: () => connected,
    subscribeEvent: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    sendRequest: async (type, payload = {}) => {
      sentCalls.push({ type, payload })
      if (!connected) {
        throw new Error('Gemini Web extension is not connected')
      }
      const resPayload = await handler(type, payload)
      return {
        requestId: typeof payload.requestId === 'string' ? payload.requestId : `req-${++seq}`,
        sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : 'ws-sess',
        seq: ++seq,
        type: `${type}_RESULT`,
        payload: resPayload
      }
    }
  }

  return {
    transport,
    sentCalls,
    setConnected: (next) => {
      connected = next
    },
    emitEvent: (type, payload) => {
      const env: GeminiWebEnvelope = {
        requestId: typeof payload.requestId === 'string' ? payload.requestId : 'evt-req',
        sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : 's1',
        seq: ++seq,
        type,
        payload
      }
      for (const listener of listeners) {
        listener(env)
      }
    }
  }
}

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('GeminiWebBridgeEngine', () => {
  it('拦截未签署 web-v1 同意书并在签署后放行、撤销后再次拦截', async () => {
    const dir = await makeTempDir()
    let clock = 1_000_000
    const mock = createMockTransport(() => ({ ok: true, text: '你好' }))
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => clock,
      transport: mock.transport
    })

    const blocked = await engine.sendMessage({ sessionId: 's1', text: 'hello' })
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) {
      expect(blocked.error.code).toBe('consent_required')
    }

    const accepted = await engine.acceptConsent()
    expect(accepted.consentAccepted).toBe(true)
    expect(accepted.state.consent.version).toBe(GEMINI_WEB_CONSENT_VERSION)

    const ok = await engine.sendMessage({ sessionId: 's1', text: 'hello' })
    expect(ok.ok).toBe(true)

    await engine.revokeConsent()
    clock += GEMINI_WEB_COOLDOWN_MS + 500
    const blockedAgain = await engine.sendMessage({ sessionId: 's1', text: 'again' })
    expect(blockedAgain.ok).toBe(false)
    if (!blockedAgain.ok) {
      expect(blockedAgain.error.code).toBe('consent_required')
    }
    await engine.dispose()
  })

  it('强制全应用单飞锁与 2 秒防连点冷却，且连续 50 轮无 6/15/40 本地次数硬上限', async () => {
    const dir = await makeTempDir()
    let clock = 2_000_000
    const releaseHolder: { fn: (() => void) | null } = { fn: null }
    let holdFirst = true

    const mock = createMockTransport(async (type, payload) => {
      if (type === 'SEND_PROMPT' && holdFirst) {
        holdFirst = false
        await new Promise<void>((resolve) => {
          releaseHolder.fn = resolve
        })
      }
      return { ok: true, text: `reply:${String(payload.text)}` }
    })
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => clock,
      transport: mock.transport
    })
    await engine.acceptConsent()

    const firstPromise = engine.sendMessage({ sessionId: 's1', text: 'round-1' })
    await vi.waitFor(() => {
      expect(releaseHolder.fn).not.toBeNull()
    })

    const concurrent = await engine.sendMessage({ sessionId: 's2', text: 'concurrent' })
    expect(concurrent.ok).toBe(false)
    if (!concurrent.ok) {
      expect(concurrent.error.code).toBe('single_flight_busy')
    }

    releaseHolder.fn?.()
    const firstResult = await firstPromise
    expect(firstResult.ok).toBe(true)

    clock += 1_000
    const tooFast = await engine.sendMessage({ sessionId: 's1', text: 'too-fast' })
    expect(tooFast.ok).toBe(false)
    if (!tooFast.ok) {
      expect(tooFast.error.code).toBe('cooldown_active')
    }

    // 50 consecutive turns with >2s step must all pass with zero 5m/1h/daily cap.
    for (let i = 1; i <= 50; i += 1) {
      clock += GEMINI_WEB_COOLDOWN_MS + 100
      const res = await engine.sendMessage({ sessionId: 's1', text: `turn-${i}` })
      expect(res.ok).toBe(true)
    }
    await engine.dispose()
  })

  it('正确拼接 STREAM_DELTA、使用 STREAM_REPLACE 覆盖防重复并透传 thoughtSummary 与 sources', async () => {
    const dir = await makeTempDir()
    const events: GeminiWebEngineEvent[] = []
    const sources = [
      { title: 'Google AI', url: 'https://ai.google.dev' },
      { title: 'Gemini Docs', url: 'https://gemini.google.com' }
    ]

    const mock = createMockTransport((type, payload) => {
      if (type === 'SEND_PROMPT') {
        mock.emitEvent('STREAM_DELTA', {
          requestId: payload.requestId,
          sessionId: payload.sessionId,
          delta: '第一段',
          thoughtSummary: '正在检索'
        })
        mock.emitEvent('STREAM_DELTA', {
          requestId: payload.requestId,
          sessionId: payload.sessionId,
          delta: '第二段'
        })
        mock.emitEvent('STREAM_REPLACE', {
          requestId: payload.requestId,
          sessionId: payload.sessionId,
          text: '重写后的完整回答',
          thoughtSummary: '已完成核验',
          sources
        })
        mock.emitEvent('STREAM_DONE', {
          requestId: payload.requestId,
          sessionId: payload.sessionId,
          conversationId: 'conv-42',
          webUrl: 'https://gemini.google.com/app/conv-42'
        })
      }
      return {
        ok: true,
        conversationId: 'conv-42',
        webUrl: 'https://gemini.google.com/app/conv-42'
      }
    })

    const engine = new GeminiWebBridgeEngine({ userDataDir: dir, transport: mock.transport })
    await engine.acceptConsent()
    engine.subscribe((e) => events.push(e))

    const res = await engine.sendMessage({ sessionId: 's-stream', text: 'summarize' })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.text).toBe('重写后的完整回答')
      expect(res.thoughtSummary).toBe('已完成核验')
      expect(res.sources).toEqual(sources)
    }

    const deltas = events.filter((e) => e.type === 'stream_delta')
    const replaces = events.filter((e) => e.type === 'stream_replace')
    const dones = events.filter((e) => e.type === 'stream_done')
    expect(deltas).toHaveLength(2)
    expect(replaces).toHaveLength(1)
    expect(dones).toHaveLength(1)
    if (deltas[1]?.type === 'stream_delta') {
      expect(deltas[1].fullText).toBe('第一段第二段')
    }
    if (dones[0]?.type === 'stream_done') {
      expect(dones[0].fullText).toBe('重写后的完整回答')
      expect(dones[0].sources).toEqual(sources)
    }
    await engine.dispose()
  })

  it('WAL 防重发：SEND_PROMPT 中断线冻结会话不自动重发，重启恢复 dispatched WAL 亦冻结会话', async () => {
    const dir = await makeTempDir()
    let clock = 3_000_000
    const mock = createMockTransport((type) => {
      if (type === 'SEND_PROMPT') {
        throw new Error('WS request SEND_PROMPT timed out after 30000ms')
      }
      return { ok: true }
    })
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => clock,
      transport: mock.transport
    })
    await engine.acceptConsent()

    const first = await engine.sendMessage({ sessionId: 's-wal', text: 'do not duplicate' })
    expect(first.ok).toBe(false)
    if (!first.ok) {
      expect(first.error.code).toBe('unknown_send_result')
      expect(first.error.message).toContain('不会自动重发')
    }

    const status = await engine.getStatus()
    expect(status.state.unknownSendSessions['s-wal']).toBeDefined()

    clock += GEMINI_WEB_COOLDOWN_MS + 500
    const beforeCalls = mock.sentCalls.length
    const retry = await engine.sendMessage({ sessionId: 's-wal', text: 'retry' })
    expect(retry.ok).toBe(false)
    if (!retry.ok) {
      expect(retry.error.code).toBe('unknown_send_result')
    }
    expect(mock.sentCalls.length).toBe(beforeCalls)

    // Verify startup crash recovery of an unfinished dispatched WAL.
    const crashDir = await makeTempDir()
    await mkdir(join(crashDir, 'gemini-web'), { recursive: true })
    await writeFile(
      join(crashDir, 'gemini-web', 'state.json'),
      JSON.stringify({
        schemaVersion: 1,
        consent: { accepted: true, version: GEMINI_WEB_CONSENT_VERSION },
        lastSendAt: 1000,
        activeWal: {
          requestId: 'req-crash',
          sessionId: 's-crash',
          textDigest: 'abcdef1234567890',
          stage: 'dispatched',
          createdAt: 1000,
          updatedAt: 1000
        },
        unknownSendSessions: {},
        circuit: { tripped: false },
        sessions: {}
      }),
      'utf8'
    )
    const recoveredStore = new GeminiWebStateStore({ userDataDir: crashDir, now: () => 5000 })
    const recovered = await recoveredStore.load()
    expect(recovered.activeWal).toBeNull()
    expect(recovered.unknownSendSessions['s-crash']?.reason).toBe('recovered_dispatched_wal')
    await engine.dispose()
  })

  it('真 Stop 区分确认停止与未确认停止，并支持按需呼出/藏回隔离窗口', async () => {
    const dir = await makeTempDir()
    let confirmStop = true
    const show = vi.fn().mockResolvedValue({ ok: true })
    const hide = vi.fn().mockResolvedValue({ ok: true })
    const windowHelper: GeminiWebWindowControl = { show, hide }

    const mock = createMockTransport((type) => {
      if (type === 'STOP_GENERATION') {
        return { ok: true, confirmedStopped: confirmStop }
      }
      return { ok: true }
    })
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      transport: mock.transport,
      windowHelper
    })
    await engine.acceptConsent()

    const stopped = await engine.stopGeneration('s1')
    expect(stopped).toEqual({ ok: true, confirmedStopped: true })

    confirmStop = false
    const unconfirmed = await engine.stopGeneration('s1')
    expect(unconfirmed.ok).toBe(false)
    if (!unconfirmed.ok) {
      expect(unconfirmed.error.code).toBe('stop_unconfirmed')
      expect(unconfirmed.error.message).toContain('网页任务可能仍在运行')
    }

    expect((await engine.openBrowserWindowForVerification()).ok).toBe(true)
    expect((await engine.hideBrowserWindow()).ok).toBe(true)
    expect(show).toHaveBeenCalledTimes(1)
    expect(hide).toHaveBeenCalledTimes(1)
    await engine.dispose()
  })

  it('控制面 listControls/selectModel/toggleDeepResearch/setMode 回读一致通过、不一致报错', async () => {
    const dir = await makeTempDir()
    let mismatch = false
    const mock = createMockTransport((type, payload) => {
      if (type === 'LIST_CONTROLS') {
        return {
          models: [{ id: 'gemini-2.5-pro', label: '2.5 Pro', selected: true }],
          thinkingLevels: [{ id: 'deep', label: 'Deep' }],
          modes: ['chat', 'task'],
          deepResearchAvailable: true,
          currentModel: 'gemini-2.5-pro',
          currentMode: 'chat',
          deepResearchEnabled: false
        }
      }
      if (type === 'SELECT_MODEL') {
        return {
          ok: true,
          selectedModel: mismatch ? 'gemini-2.5-flash' : payload.model,
          selectedThinkingLevel: mismatch ? 'fast' : payload.thinkingLevel
        }
      }
      if (type === 'TOGGLE_DEEP_RESEARCH') {
        return { ok: true, enabled: mismatch ? !payload.enabled : payload.enabled }
      }
      if (type === 'SET_MODE') {
        return { ok: true, mode: mismatch ? 'chat' : payload.mode }
      }
      return { ok: true }
    })
    const engine = new GeminiWebBridgeEngine({ userDataDir: dir, transport: mock.transport })
    await engine.acceptConsent()

    const controls = await engine.listControls()
    expect(controls.ok).toBe(true)
    if (controls.ok) {
      expect(controls.data.models[0]?.id).toBe('gemini-2.5-pro')
      expect(controls.data.deepResearchAvailable).toBe(true)
    }

    expect((await engine.selectModel({ model: 'gemini-2.5-pro', thinkingLevel: 'deep' })).ok).toBe(
      true
    )
    expect((await engine.toggleDeepResearch(true)).ok).toBe(true)
    expect((await engine.setMode('task')).ok).toBe(true)

    mismatch = true
    const badModel = await engine.selectModel({ model: 'gemini-2.5-pro', thinkingLevel: 'deep' })
    expect(badModel.ok).toBe(false)
    if (!badModel.ok) {
      expect(badModel.error.code).toBe('model_switch_failed')
    }
    const badDr = await engine.toggleDeepResearch(true)
    expect(badDr.ok).toBe(false)
    if (!badDr.ok) {
      expect(badDr.error.code).toBe('deep_research_toggle_failed')
    }
    const badMode = await engine.setMode('task')
    expect(badMode.ok).toBe(false)
    if (!badMode.ok) {
      expect(badMode.error.code).toBe('mode_switch_failed')
    }
    await engine.dispose()
  })

  it('安全墙触发熔断，且全部错误码具备中文文案并彻底脱敏令牌与 Cookie', async () => {
    const dir = await makeTempDir()
    const walls = ['captcha', 'auth_wall', 'rate_limited'] as const
    for (const wall of walls) {
      const mock = createMockTransport((type) => {
        if (type === 'PAGE_INSPECT') {
          return { ok: false, safetyWall: wall, message: 'wall hit' }
        }
        return { ok: true }
      })
      const engine = new GeminiWebBridgeEngine({ userDataDir: dir, transport: mock.transport })
      await engine.acceptConsent()
      const health = await engine.runHealthCheck()
      expect(health.ok).toBe(false)
      if (!health.ok) {
        expect(health.error.code).toBe(wall)
      }
      const blocked = await engine.sendMessage({ sessionId: 's1', text: 'hi' })
      expect(blocked.ok).toBe(false)
      if (!blocked.ok) {
        expect(blocked.error.code).toBe(wall)
      }
      await engine.dispose()
    }

    for (const code of ALL_GEMINI_WEB_ERROR_CODES) {
      const mapped = mapGeminiWebError(code)
      expect(mapped.message.length).toBeGreaterThan(4)
      expect(mapped.actionHint.length).toBeGreaterThan(4)
      expect(/[\u4e00-\u9fa5]/.test(mapped.message)).toBe(true)
    }

    const rawSecret =
      'Authorization: Bearer secret_token_123456; Cookie: __Secure-1PSID=abc987xyz; token=deadbeef0123456789abcdef0123456789abcdef'
    const redacted = redactErrorDetail(rawSecret)
    expect(redacted).not.toContain('secret_token_123456')
    expect(redacted).not.toContain('abc987xyz')
    expect(redacted).not.toContain('deadbeef0123456789abcdef0123456789abcdef')
  })

  it('覆盖 #3/#4/#5/#6/#8/#9：锚点与模式门禁、控件守卫、并发冷启动单飞、仅切思考等级与窗口助手重连', async () => {
    const dir = await makeTempDir()
    let clock = 8_000_000
    let currentPageMode: 'chat' | 'task' = 'chat'
    const sentPayloads: Record<string, unknown>[] = []
    const mock = createMockTransport((type, payload) => {
      if (type === 'PAGE_INSPECT') {
        return { ok: true, pageReady: true, currentMode: currentPageMode }
      }
      if (type === 'SELECT_MODEL') {
        return {
          ok: true,
          selectedModel: 'Gemini 2.5 Pro',
          selectedThinkingLevel: payload.thinkingLevel
        }
      }
      if (type === 'SEND_PROMPT') {
        sentPayloads.push(payload)
        return {
          ok: true,
          text: `ok:${String(payload.sessionId)}`,
          conversationId: payload.sessionId === 'sA' ? 'conv-A' : 'conv-B',
          webUrl: `https://gemini.google.com/app/${payload.sessionId === 'sA' ? 'conv-A' : 'conv-B'}`
        }
      }
      return { ok: true }
    })

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => clock,
      transport: mock.transport
    })

    // #5: Without consent, controls must fail with consent_required before touching transport.
    const unconsentedCtrl = await engine.listControls()
    expect(unconsentedCtrl.ok).toBe(false)
    if (!unconsentedCtrl.ok) {
      expect(unconsentedCtrl.error.code).toBe('consent_required')
    }
    expect(mock.sentCalls).toHaveLength(0)

    await engine.acceptConsent()

    // #8: Thinking-level-only selection succeeds without model.
    const thinkOnly = await engine.selectModel({ thinkingLevel: 'deep' })
    expect(thinkOnly.ok).toBe(true)
    if (thinkOnly.ok) {
      expect(thinkOnly.data.thinkingLevel).toBe('deep')
    }

    // #3: Session A binds conv-A; new session B gets requireNewConversation + forbidden=['conv-A'];
    // mismatched expectedAnchor is blocked with zero SEND_PROMPT.
    const resA = await engine.sendMessage({ sessionId: 'sA', text: 'hello A' })
    expect(resA.ok).toBe(true)
    clock += GEMINI_WEB_COOLDOWN_MS + 100
    const resB = await engine.sendMessage({ sessionId: 'sB', text: 'hello B' })
    expect(resB.ok).toBe(true)
    expect(sentPayloads[1]?.requireNewConversation).toBe(true)
    expect(sentPayloads[1]?.forbiddenConversationIds).toEqual(['conv-A'])

    clock += GEMINI_WEB_COOLDOWN_MS + 100
    const badAnchor = await engine.sendMessage({
      sessionId: 'sA',
      text: 'mismatch',
      expectedAnchor: { processInstanceId: 'gemini-web', transcriptFingerprint: 'conv-B' }
    })
    expect(badAnchor.ok).toBe(false)
    if (!badAnchor.ok) {
      expect(badAnchor.error.code).toBe('session_anchor_mismatch')
    }
    expect(sentPayloads).toHaveLength(2)

    // #4: expectedMode drift detected by PAGE_INSPECT blocks send with mode_mismatch and zero SEND_PROMPT.
    currentPageMode = 'task'
    const modeDrift = await engine.sendMessage({
      sessionId: 'sA',
      text: 'wrong mode',
      expectedMode: 'chat'
    })
    expect(modeDrift.ok).toBe(false)
    if (!modeDrift.ok) {
      expect(modeDrift.error.code).toBe('mode_mismatch')
    }
    expect(sentPayloads).toHaveLength(2)
    await engine.dispose()

    // #6 & #9: Concurrent cold-start launches once; failed launch clears lock; mid-connect dispose shuts down;
    // windowHelper { ok: false } fails and reconnects managed host.
    const dir2 = await makeTempDir()
    let releaseHost!: () => void
    let hostCalls = 0
    const shutdowns: number[] = []
    let showFailOnce = true
    const hostFactory = vi.fn(async () => {
      hostCalls += 1
      const idx = hostCalls
      if (idx === 1) {
        await new Promise<void>((r) => {
          releaseHost = r
        })
      }
      return {
        ok: true as const,
        browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
        profileDir: dir2,
        extensionRuntimeDir: dir2,
        wsServer: createMockWsServer(
          () => true,
          async (type) => ({
            requestId: 'r1',
            sessionId: 'ws',
            seq: 1,
            type: `${type}_RESULT`,
            payload: { ok: true, pageReady: true, models: [], thinkingLevels: [], modes: ['chat'] }
          })
        ),
        windowHelper: createMockWindowHelper({
          show: async () => {
            if (showFailOnce) {
              showFailOnce = false
              return { ok: false, error: 'window_not_found' }
            }
            return { ok: true }
          },
          hide: async () => ({ ok: false, error: 'window_not_found' })
        }),
        sessionId: `ws-${idx}`,
        extensionOrigin: 'chrome-extension://test',
        shutdown: async () => {
          shutdowns.push(idx)
        }
      }
    })
    const coldEngine = new GeminiWebBridgeEngine({ userDataDir: dir2, hostFactory })
    await coldEngine.acceptConsent()
    const [p1, p2] = [coldEngine.listControls(), coldEngine.listControls()]
    await vi.waitFor(() => {
      expect(hostCalls).toBe(1)
    })
    releaseHost()
    expect((await p1).ok).toBe(true)
    expect((await p2).ok).toBe(true)
    expect(hostFactory).toHaveBeenCalledTimes(1)

    // #9: hide() returning { ok: false } must fail; openBrowserWindowForVerification reconnects on show() failure.
    const hideFail = await coldEngine.hideBrowserWindow()
    expect(hideFail.ok).toBe(false)
    const reopened = await coldEngine.openBrowserWindowForVerification()
    expect(reopened.ok).toBe(true)
    expect(hostFactory).toHaveBeenCalledTimes(2)
    expect(shutdowns).toContain(1)
    await coldEngine.dispose()
  })

  it('缺陷 1：新标签页加载期等待 onUpdated(complete)+PAGE_INSPECT 探活后发送；超时未就绪返 dom_mismatch 且不冻结不绑定', async () => {
    const req = createRequire(import.meta.url)
    const bgPath = resolve(process.cwd(), 'resources/gemini-web/extension/background.js')
    const loadFreshBg = (): BgModule => {
      delete req.cache[req.resolve(bgPath)]
      const mod: BgModule = req(bgPath)
      return mod
    }

    const hasPrevChrome = Object.hasOwn(globalThis, 'chrome')
    const prevChrome: unknown = Reflect.get(globalThis, 'chrome')
    try {
      // (a) Tab 1 bound to A; new session B triggers tabs.create(loading) -> waits complete + PAGE_INSPECT -> sends on tab 2.
      const bgReady = loadFreshBg()
      const tabs: { id: number; active: boolean; url: string; status?: string }[] = [
        { id: 1, active: true, url: 'https://gemini.google.com/app/conv-a', status: 'complete' }
      ]
      const onUpdatedListeners = new Set<(tabId: number, info: { status?: string }) => void>()
      const onRemovedListeners = new Set<(tabId: number) => void>()
      let tab2Ready = false
      let tab2ProbeCount = 0
      const tab2Messages: { type: string; payload: Record<string, unknown> }[] = []

      Reflect.set(globalThis, 'chrome', {
        tabs: {
          query: vi.fn(async () => [...tabs]),
          create: vi.fn(async ({ url }: { url: string }) => {
            const created = { id: 2, active: false, url, status: 'loading' }
            tabs.push(created)
            setTimeout(() => {
              created.status = 'complete'
              for (const fn of onUpdatedListeners) {
                fn(2, { status: 'complete' })
              }
            }, 25)
            return created
          }),
          onUpdated: {
            addListener: (fn: (tabId: number, info: { status?: string }) => void) =>
              onUpdatedListeners.add(fn),
            removeListener: (fn: (tabId: number, info: { status?: string }) => void) =>
              onUpdatedListeners.delete(fn)
          },
          onRemoved: {
            addListener: (fn: (tabId: number) => void) => onRemovedListeners.add(fn),
            removeListener: (fn: (tabId: number) => void) => onRemovedListeners.delete(fn)
          },
          sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
            if (tabId === 2) {
              if (msg.type === 'PAGE_INSPECT') {
                tab2ProbeCount += 1
                if (tab2ProbeCount < 2) {
                  throw new Error('Could not establish connection. Receiving end does not exist.')
                }
                tab2Ready = true
                return { ok: true, pageReady: true }
              }
              if (!tab2Ready) {
                throw new Error('Could not establish connection. Receiving end does not exist.')
              }
              tab2Messages.push({
                type: String(msg.type),
                payload: isPlainRecord(msg.payload) ? msg.payload : {}
              })
              return { ok: true, text: 'Tab 2 ready reply' }
            }
            return { ok: true, text: 'Tab 1 reply' }
          })
        }
      })

      const repliesA: Record<string, unknown>[] = []
      await bgReady.handleTabCommand(
        {
          type: 'SEND_PROMPT',
          requestId: 'ws-a',
          sessionId: 'sess-a',
          payload: { sessionId: 'sess-a', requestId: 'req-a', text: 'hello A' }
        },
        (_t, p) => {
          repliesA.push(p)
          return true
        }
      )
      expect(repliesA[0]).toMatchObject({ ok: true, tabId: 1 })

      const repliesB: Record<string, unknown>[] = []
      await bgReady.handleTabCommand(
        {
          type: 'SEND_PROMPT',
          requestId: 'ws-b',
          sessionId: 'sess-b',
          payload: {
            sessionId: 'sess-b',
            requestId: 'req-b',
            text: 'hello B',
            requireNewConversation: true,
            tabReadyTimeoutMs: 800
          }
        },
        (_t, p) => {
          repliesB.push(p)
          return true
        }
      )
      expect(tab2ProbeCount).toBeGreaterThanOrEqual(2)
      expect(repliesB[0]).toMatchObject({ ok: true, tabId: 2, text: 'Tab 2 ready reply' })
      expect(tab2Messages).toHaveLength(1)

      // (b) Timeout on loading tab -> dom_mismatch (new_tab_not_ready), never unknown_send_result/incomplete, never bound or frozen.
      const bgTimeout = loadFreshBg()
      const timeoutTabs: { id: number; active: boolean; url: string; status?: string }[] = [
        { id: 10, active: true, url: 'https://gemini.google.com/app/conv-old', status: 'complete' }
      ]
      Reflect.set(globalThis, 'chrome', {
        tabs: {
          query: vi.fn(async () => [...timeoutTabs]),
          create: vi.fn(async ({ url }: { url: string }) => {
            const created = { id: 11, active: false, url, status: 'loading' }
            timeoutTabs.push(created)
            return created
          }),
          onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
          onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
          sendMessage: vi.fn(async () => {
            throw new Error('Could not establish connection. Receiving end does not exist.')
          })
        }
      })

      const dir = await makeTempDir()
      const store = new GeminiWebStateStore({ userDataDir: dir })
      await store.acceptConsent()
      const timeoutReplies: Record<string, unknown>[] = []
      const mockTransport = createMockTransport(async (type, payload) => {
        await bgTimeout.handleTabCommand(
          {
            type,
            requestId: 'ws-timeout',
            sessionId: String(payload.sessionId),
            payload: { ...payload, tabReadyTimeoutMs: 120 }
          },
          (_t, p) => {
            timeoutReplies.push(p)
            return true
          }
        )
        return timeoutReplies[0] ?? { ok: false, errorCode: 'dom_mismatch' }
      })
      const engine = new GeminiWebBridgeEngine({
        userDataDir: dir,
        store,
        transport: mockTransport.transport
      })
      const res = await engine.sendMessage({ sessionId: 'sess-new-timeout', text: 'new chat' })
      expect(timeoutReplies[0]).toEqual({
        ok: false,
        errorCode: 'dom_mismatch',
        detail: 'new_tab_not_ready',
        tabId: 11
      })
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.error.code).toBe('dom_mismatch')
        expect(res.incomplete).toBeUndefined()
      }
      expect((await store.load()).unknownSendSessions['sess-new-timeout']).toBeUndefined()
      await engine.dispose()
    } finally {
      restoreChrome(hasPrevChrome, prevChrome)
    }
  })

  it('缺陷 2：无历史绑定且页面停在旧对话时优先开新页；无 tabs.create 回退且无/无效 New Chat 时 content.js 拒绝且 0 点击', async () => {
    const req = createRequire(import.meta.url)
    const bgPath = resolve(process.cwd(), 'resources/gemini-web/extension/background.js')
    const contentPath = resolve(process.cwd(), 'resources/gemini-web/extension/content.js')
    const hasPrevChrome = Object.hasOwn(globalThis, 'chrome')
    const prevChrome: unknown = Reflect.get(globalThis, 'chrome')
    try {
      delete req.cache[req.resolve(bgPath)]
      const bg: BgModule = req(bgPath)
      const tabs = [
        { id: 1, active: true, url: 'https://gemini.google.com/app/old', status: 'complete' }
      ]
      const createSpy = vi.fn(async ({ url }: { url: string }) => {
        const created = { id: 2, active: false, url, status: 'complete' }
        tabs.push(created)
        return created
      })
      const sendSpy = vi.fn(async (tabId: number, msg: Record<string, unknown>) =>
        msg.type === 'PAGE_INSPECT'
          ? { ok: true, pageReady: true }
          : { ok: true, text: `tab-${tabId}` }
      )
      Reflect.set(globalThis, 'chrome', {
        tabs: { query: vi.fn(async () => [...tabs]), create: createSpy, sendMessage: sendSpy }
      })

      const dir = await makeTempDir()
      const mock = createMockTransport(async (type, payload) => {
        let reply: Record<string, unknown> = { ok: false }
        await bg.handleTabCommand(
          { type, requestId: 'ws-new', sessionId: String(payload.sessionId), payload },
          (_t, p) => {
            reply = p
            return true
          }
        )
        return reply
      })
      const engine = new GeminiWebBridgeEngine({ userDataDir: dir, transport: mock.transport })
      await engine.acceptConsent()
      const first = await engine.sendMessage({ sessionId: 'sess-fresh', text: 'start fresh' })
      expect(first.ok).toBe(true)
      expect(createSpy).toHaveBeenCalledTimes(1)
      expect(
        sendSpy.mock.calls.some((call) => call[0] === 2 && call[1]?.type === 'SEND_PROMPT')
      ).toBe(true)
      expect(
        sendSpy.mock.calls.some((call) => call[0] === 1 && call[1]?.type === 'SEND_PROMPT')
      ).toBe(false)
      await engine.dispose()

      // (b) Fallback without tabs.create + real content.js on /app/old with no working New Chat -> session_anchor_mismatch & 0 send clicks.
      const win = new Window({ url: 'https://gemini.google.com/app/old' })
      const doc = win.document
      const editor = doc.createElement('div')
      editor.setAttribute('role', 'textbox')
      editor.setAttribute('contenteditable', 'true')
      const sendBtn = doc.createElement('button')
      sendBtn.setAttribute('data-test-id', 'send-button')
      const sendClickSpy = vi.fn()
      sendBtn.addEventListener('click', sendClickSpy)
      doc.body.appendChild(editor)
      doc.body.appendChild(sendBtn)

      delete req.cache[req.resolve(contentPath)]
      const contentMod: {
        createContentBridge: (opts: Record<string, unknown>) => {
          handleContentCommand: (msg: Record<string, unknown>) => Promise<Record<string, unknown>>
        }
      } = req(contentPath)
      const bridge = contentMod.createContentBridge({
        document: doc,
        window: win,
        getUrl: () => 'https://gemini.google.com/app/old',
        controlReadbackDelayMs: 5
      })
      const rejectedNoBtn = await bridge.handleContentCommand({
        type: 'SEND_PROMPT',
        requestId: 'req-no-btn',
        sessionId: 'sess-old',
        payload: { text: 'should not submit', requireNewConversation: true }
      })
      expect(rejectedNoBtn).toMatchObject({
        ok: false,
        errorCode: 'session_anchor_mismatch',
        detail: 'new_conversation_unconfirmed'
      })
      expect(sendClickSpy).toHaveBeenCalledTimes(0)

      // Add a New Chat button that clicks but does NOT change URL -> still rejected with 0 send clicks.
      const newChatBtn = doc.createElement('button')
      newChatBtn.setAttribute('aria-label', 'New chat')
      Object.defineProperty(newChatBtn, 'getBoundingClientRect', {
        value: () => ({ width: 80, height: 32, top: 0, left: 0, right: 80, bottom: 32 })
      })
      const newChatClickSpy = vi.fn()
      newChatBtn.addEventListener('click', newChatClickSpy)
      doc.body.appendChild(newChatBtn)
      const rejectedUnchangedUrl = await bridge.handleContentCommand({
        type: 'SEND_PROMPT',
        requestId: 'req-unchanged',
        sessionId: 'sess-old',
        payload: { text: 'still blocked', requireNewConversation: true }
      })
      expect(newChatClickSpy).toHaveBeenCalledTimes(1)
      expect(rejectedUnchangedUrl).toMatchObject({
        ok: false,
        errorCode: 'session_anchor_mismatch',
        detail: 'new_conversation_unconfirmed'
      })
      expect(sendClickSpy).toHaveBeenCalledTimes(0)
      await win.close()
    } finally {
      restoreChrome(hasPrevChrome, prevChrome)
    }
  })

  it('缺陷 5：冷启动等待期间撤权或熔断后，排队控制与发送一律拒绝且底层 transport 0 次收到请求', async () => {
    const runScenario = async (mode: 'revoke' | 'circuit'): Promise<void> => {
      const dir = await makeTempDir()
      const store = new GeminiWebStateStore({ userDataDir: dir })
      await store.acceptConsent()
      const sendSpy = vi.fn(async () => ({
        requestId: 'r',
        sessionId: 'ws',
        seq: 1,
        type: 'RESULT',
        payload: { ok: true }
      }))
      let releaseHost!: () => void
      const hostGate = new Promise<void>((resolveGate) => {
        releaseHost = resolveGate
      })
      const engine = new GeminiWebBridgeEngine({
        userDataDir: dir,
        store,
        hostFactory: async () => {
          await hostGate
          return {
            ok: true as const,
            browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
            profileDir: dir,
            extensionRuntimeDir: dir,
            wsServer: createMockWsServer(() => true, sendSpy),
            windowHelper: createMockWindowHelper(),
            sessionId: 'ws-wait',
            extensionOrigin: 'chrome-extension://test',
            shutdown: async () => undefined
          }
        }
      })

      const pSelect = engine.selectModel({ model: 'gemini-2.5-pro' })
      const pMode = engine.setMode('task')
      const pClick = engine.clickInteractiveCard({
        cardId: 'c1',
        sessionId: 's1',
        actionId: 'a1'
      })
      const pSend = engine.startSendMessage({ sessionId: 's1', text: 'hello' })

      await new Promise((resolveTick) => setTimeout(resolveTick, 15))
      await (mode === 'revoke' ? engine.revokeConsent() : store.tripCircuit('captcha', '需验证'))
      releaseHost()

      const [rSelect, rMode, rClick, rSend] = await Promise.all([pSelect, pMode, pClick, pSend])
      for (const r of [rSelect, rMode, rClick]) {
        expect(r.ok).toBe(false)
        if (!r.ok) {
          expect(r.error.code).toBe(mode === 'revoke' ? 'consent_required' : 'circuit_tripped')
        }
      }
      expect(rSend.ok).toBe(false)
      if (!rSend.ok) {
        expect(rSend.error.code).toBe(mode === 'revoke' ? 'consent_required' : 'captcha')
      }
      expect(sendSpy).toHaveBeenCalledTimes(0)
      await engine.dispose()
    }

    await runScenario('revoke')
    await runScenario('circuit')
  })

  it('缺陷 6：失联宿主重建前必先 shutdown 旧宿主、首次启动失败后可重试恢复、冷启动中 dispose 自动清理迟到宿主', async () => {
    // (a) Connected host A disconnects -> reconnect spawns host B after A.shutdown().
    const dirA = await makeTempDir()
    const order: string[] = []
    let connectedA = true
    let launchIdx = 0
    const engineA = new GeminiWebBridgeEngine({
      userDataDir: dirA,
      hostFactory: async () => {
        launchIdx += 1
        const id = launchIdx
        order.push(`launch-${id}`)
        return {
          ok: true as const,
          browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
          profileDir: dirA,
          extensionRuntimeDir: dirA,
          wsServer: createMockWsServer(
            () => (id === 1 ? connectedA : true),
            async (type) => ({
              requestId: 'r',
              sessionId: 'ws',
              seq: 1,
              type: `${type}_RESULT`,
              payload: {
                ok: true,
                pageReady: true,
                models: [],
                thinkingLevels: [],
                modes: ['chat']
              }
            })
          ),
          windowHelper: createMockWindowHelper(),
          sessionId: `ws-${id}`,
          extensionOrigin: 'chrome-extension://test',
          shutdown: async () => {
            order.push(`shutdown-${id}`)
          }
        }
      }
    })
    await engineA.acceptConsent()
    expect((await engineA.listControls()).ok).toBe(true)
    connectedA = false
    expect((await engineA.runHealthCheck()).ok).toBe(true)
    expect(order).toEqual(['launch-1', 'shutdown-1', 'launch-2'])
    await engineA.dispose()

    // (b) First launch throws -> second call recovers cleanly.
    const dirB = await makeTempDir()
    let failFirst = true
    const engineB = new GeminiWebBridgeEngine({
      userDataDir: dirB,
      hostFactory: async () => {
        if (failFirst) {
          failFirst = false
          throw new Error('transient launch failure')
        }
        return {
          ok: true as const,
          browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
          profileDir: dirB,
          extensionRuntimeDir: dirB,
          wsServer: createMockWsServer(
            () => true,
            async (type) => ({
              requestId: 'r',
              sessionId: 'ws',
              seq: 1,
              type: `${type}_RESULT`,
              payload: { ok: true, models: [], thinkingLevels: [], modes: ['chat'] }
            })
          ),
          windowHelper: createMockWindowHelper(),
          sessionId: 'ws-retry',
          extensionOrigin: 'chrome-extension://test',
          shutdown: async () => undefined
        }
      }
    })
    await engineB.acceptConsent()
    expect((await engineB.listControls()).ok).toBe(false)
    expect((await engineB.listControls()).ok).toBe(true)
    await engineB.dispose()

    // (c) dispose() while cold-start host A is pending -> late host A auto-shuts down.
    const dirC = await makeTempDir()
    const lateShutdown = vi.fn(async () => undefined)
    let resolveLate!: () => void
    const lateGate = new Promise<void>((r) => {
      resolveLate = r
    })
    const engineC = new GeminiWebBridgeEngine({
      userDataDir: dirC,
      hostFactory: async () => {
        await lateGate
        return {
          ok: true as const,
          browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
          profileDir: dirC,
          extensionRuntimeDir: dirC,
          wsServer: createMockWsServer(
            () => true,
            async () => ({
              requestId: 'r',
              sessionId: 'ws',
              seq: 1,
              type: 'RESULT',
              payload: { ok: true }
            })
          ),
          windowHelper: createMockWindowHelper(),
          sessionId: 'ws-late',
          extensionOrigin: 'chrome-extension://test',
          shutdown: lateShutdown
        }
      }
    })
    await engineC.acceptConsent()
    const pendingCall = engineC.listControls()
    await new Promise((r) => setTimeout(r, 15))
    await engineC.dispose()
    resolveLate()
    const disposedRes = await pendingCall
    expect(disposedRes.ok).toBe(false)
    expect(lateShutdown).toHaveBeenCalledTimes(1)
  })
})
