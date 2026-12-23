// @vitest-environment happy-dom
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GeminiWebBridgeEngine } from './web-engine'
import {
  inspectWebHealth,
  listWebControls,
  selectWebModel,
  setWebMode,
  toggleWebDeepResearch
} from './web-engine-controls'
import {
  DEFAULT_HEALTH_CACHE_TTL_MS,
  DEFAULT_STALL_THRESHOLD_MS,
  inspectWebHealthWithCache
} from './web-health-probe'
import { checkWebPageRecovery } from './web-multimodal'
import { GeminiWebStateStore } from './web-store'
import type { GeminiWebEngineTransport, GeminiWebWindowControl } from './web-engine-types'
import type { GeminiWebEnvelope } from './ws-protocol'

const tempDirs: string[] = []

type ContentBridgeLike = {
  handleContentCommand: (msg: Record<string, unknown>) => Promise<Record<string, unknown>>
}

type ContentModuleLike = {
  createContentBridge: (options: Record<string, unknown>) => ContentBridgeLike
}

function makeTestDomRect(): DOMRect {
  return {
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 120,
    bottom: 36,
    width: 120,
    height: 36,
    toJSON: () => ({})
  }
}

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'coco-web-health-'))
  tempDirs.push(dir)
  return dir
}

function createEnvelope(type: string, payload: Record<string, unknown>): GeminiWebEnvelope {
  return {
    requestId: `req-${type}`,
    sessionId: 's-health',
    seq: 1,
    type,
    payload
  }
}

function createMockTransport(
  handler: (
    type: string,
    payload?: Record<string, unknown>
  ) => Record<string, unknown> | Promise<Record<string, unknown>>
): {
  transport: GeminiWebEngineTransport
  setConnected: (connected: boolean) => void
  emitEvent: (type: string, payload: Record<string, unknown>) => void
  sendSpy: ReturnType<typeof vi.fn>
} {
  let connected = true
  const listeners = new Set<(env: GeminiWebEnvelope) => void>()
  const sendSpy = vi.fn(async (type: string, payload?: Record<string, unknown>) => {
    const response = await handler(type, payload)
    return createEnvelope(`${type}_RESULT`, response)
  })
  return {
    transport: {
      isConnected: () => connected,
      sendRequest: (type, payload, _timeoutMs) => sendSpy(type, payload),
      subscribeEvent: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
    },
    setConnected: (value: boolean) => {
      connected = value
    },
    emitEvent: (type, payload) => {
      const env = createEnvelope(type, payload)
      for (const listener of listeners) {
        listener(env)
      }
    },
    sendSpy
  }
}

function createMockWindowHelper(): {
  windowHelper: GeminiWebWindowControl
  hideSpy: ReturnType<typeof vi.fn>
} {
  const hideSpy = vi.fn(async () => true)
  return {
    windowHelper: {
      show: vi.fn(async () => true),
      hide: hideSpy
    },
    hideSpy
  }
}

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

describe('web-health-probe', () => {
  it('识别 connected / generating / stalled / error 四态并在非生成态清除停滞计时', async () => {
    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    let nowMs = 100_000
    let inspectPayload: Record<string, unknown> = { ok: true, pageReady: true, isGenerating: false }
    const mock = createMockTransport(() => inspectPayload)

    // 1. connected
    const c1 = await inspectWebHealth(mock.transport, store, () => nowMs)
    expect(c1.ok).toBe(true)
    if (c1.ok) {
      expect(c1.connectionState).toBe('connected')
      expect(c1.verified).toBe(true)
      expect(c1.fromCache).toBe(false)
    }

    // 2. generating (recent output)
    inspectPayload = { ok: true, pageReady: true, isGenerating: true, lastOutputAt: nowMs - 5_000 }
    const g1 = await inspectWebHealth(mock.transport, store, () => nowMs, { forceRefresh: true })
    expect(g1.ok).toBe(true)
    if (g1.ok) {
      expect(g1.connectionState).toBe('generating')
      expect(g1.verified).toBe(true)
    }

    // 3. stalled via payload.stalled === true
    inspectPayload = { ok: true, pageReady: true, isGenerating: true, stalled: true }
    const s1 = await inspectWebHealth(mock.transport, store, () => nowMs, { forceRefresh: true })
    expect(s1.ok).toBe(true)
    if (s1.ok) {
      expect(s1.connectionState).toBe('stalled')
      expect(s1.verified).toBe(false)
      expect(s1.mismatchReason).toContain('停滞')
    }

    // 4. stalled via lastOutputAt exceeding threshold
    inspectPayload = {
      ok: true,
      pageReady: true,
      isGenerating: true,
      lastOutputAt: nowMs - DEFAULT_STALL_THRESHOLD_MS
    }
    const s2 = await inspectWebHealth(mock.transport, store, () => nowMs, { forceRefresh: true })
    expect(s2.ok).toBe(true)
    if (s2.ok) {
      expect(s2.connectionState).toBe('stalled')
      expect(s2.verified).toBe(false)
    }

    // 5. stalled via continuous generating state with no progress
    inspectPayload = { ok: true, pageReady: true, isGenerating: true }
    const gStart = await inspectWebHealth(mock.transport, store, () => nowMs, {
      forceRefresh: true
    })
    expect(gStart.ok).toBe(true)
    if (gStart.ok) {
      expect(gStart.connectionState).toBe('generating')
    }
    nowMs += DEFAULT_STALL_THRESHOLD_MS
    const s3 = await inspectWebHealth(mock.transport, store, () => nowMs, { forceRefresh: true })
    expect(s3.ok).toBe(true)
    if (s3.ok) {
      expect(s3.connectionState).toBe('stalled')
      expect(s3.verified).toBe(false)
    }

    // 6. non-generating clears stall timer
    inspectPayload = { ok: true, pageReady: true, isGenerating: false }
    const reset = await inspectWebHealth(mock.transport, store, () => nowMs, { forceRefresh: true })
    expect(reset.ok).toBe(true)
    if (reset.ok) {
      expect(reset.connectionState).toBe('connected')
    }
    inspectPayload = { ok: true, pageReady: true, isGenerating: true }
    const gAfterReset = await inspectWebHealth(mock.transport, store, () => nowMs, {
      forceRefresh: true
    })
    expect(gAfterReset.ok).toBe(true)
    if (gAfterReset.ok) {
      expect(gAfterReset.connectionState).toBe('generating')
    }

    // 7. error when pageReady === false
    inspectPayload = { ok: true, pageReady: false }
    const errState = await inspectWebHealth(mock.transport, store, () => nowMs, {
      forceRefresh: true
    })
    expect(errState.ok).toBe(true)
    if (errState.ok) {
      expect(errState.connectionState).toBe('error')
      expect(errState.verified).toBe(false)
      expect(errState.mismatchReason).toContain('未就绪')
    }
  })

  it('未知列表不冒充可用，模型与模式失配返回中文原因且不静默降级', async () => {
    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    const nowMs = 200_000
    let inspectPayload: Record<string, unknown> = { ok: true, pageReady: true }
    const mock = createMockTransport(() => inspectPayload)

    // Empty / missing modes & models without expected still report unavailable
    const noExpected = await inspectWebHealth(mock.transport, store, () => nowMs)
    expect(noExpected.ok).toBe(true)
    if (noExpected.ok) {
      expect(noExpected.models).toEqual([])
      expect(noExpected.modes).toEqual([])
      expect(noExpected.modelAvailable).toBe(false)
      expect(noExpected.modeAvailable).toBe(false)
      expect(noExpected.verified).toBe(true)
    }

    // Empty / missing modes & models never fabricate defaults
    const unknown = await inspectWebHealth(mock.transport, store, () => nowMs, {
      expectedModel: 'gemini-2.5-pro',
      expectedMode: 'task'
    })
    expect(unknown.ok).toBe(true)
    if (unknown.ok) {
      expect(unknown.modes).toEqual([])
      expect(unknown.models).toEqual([])
      expect(unknown.modelAvailable).toBe(false)
      expect(unknown.modelMatched).toBe(false)
      expect(unknown.modeAvailable).toBe(false)
      expect(unknown.modeMatched).toBe(false)
      expect(unknown.verified).toBe(false)
      expect(unknown.mismatchReason).toContain('未获取到可用模型列表')
      expect(unknown.mismatchReason).toContain('未获取到可用模式列表')
    }

    // Available but mismatched current model/mode
    inspectPayload = {
      ok: true,
      pageReady: true,
      models: [
        { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
        { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' }
      ],
      modes: ['chat', 'task', 'unknown_mode'],
      currentModel: 'Gemini 2.5 Flash',
      currentMode: 'chat'
    }
    const mismatch = await inspectWebHealth(mock.transport, store, () => nowMs, {
      forceRefresh: true,
      expectedModel: 'gemini 2.5 pro',
      expectedMode: 'task'
    })
    expect(mismatch.ok).toBe(true)
    if (mismatch.ok) {
      expect(mismatch.modes).toEqual(['chat', 'task'])
      expect(mismatch.modelAvailable).toBe(true)
      expect(mismatch.modelMatched).toBe(false)
      expect(mismatch.modeAvailable).toBe(true)
      expect(mismatch.modeMatched).toBe(false)
      expect(mismatch.verified).toBe(false)
      expect(mismatch.mismatchReason).toContain('不一致')
    }

    // Matching by label (case-insensitive) and mode
    inspectPayload = {
      ...inspectPayload,
      currentModel: 'gemini-2.5-pro',
      currentMode: 'task'
    }
    const matched = await inspectWebHealth(mock.transport, store, () => nowMs, {
      forceRefresh: true,
      expectedModel: 'GEMINI 2.5 PRO',
      expectedMode: 'task'
    })
    expect(matched.ok).toBe(true)
    if (matched.ok) {
      expect(matched.modelAvailable).toBe(true)
      expect(matched.modelMatched).toBe(true)
      expect(matched.modeAvailable).toBe(true)
      expect(matched.modeMatched).toBe(true)
      expect(matched.verified).toBe(true)
      expect(matched.mismatchReason).toBeUndefined()
    }
  })

  it('TTL 缓存复用、过期重探、强制刷新、失败熔断不缓存、控制切换失效及 sendMessage 不重复探测', async () => {
    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    let nowMs = 300_000
    let inspectPayload: Record<string, unknown> = {
      ok: true,
      pageReady: true,
      models: [{ id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' }],
      modes: ['chat', 'task'],
      currentModel: 'gemini-2.5-pro',
      currentMode: 'chat'
    }
    const mock = createMockTransport((type) => {
      if (type === 'PAGE_INSPECT') {
        return inspectPayload
      }
      if (type === 'SELECT_MODEL') {
        return { ok: true, selectedModel: 'gemini-2.5-pro' }
      }
      if (type === 'SET_MODE') {
        return { ok: true, mode: 'task' }
      }
      if (type === 'TOGGLE_DEEP_RESEARCH') {
        return { ok: true, enabled: true }
      }
      if (type === 'SEND_PROMPT') {
        return { ok: true, text: '回复内容' }
      }
      return { ok: true }
    })

    // First probe hits transport
    const r1 = await inspectWebHealth(mock.transport, store, () => nowMs, {
      expectedModel: 'gemini-2.5-pro'
    })
    expect(r1.ok && !r1.fromCache && r1.verified).toBe(true)
    expect(mock.sendSpy).toHaveBeenCalledTimes(1)

    // Within TTL: fromCache=true and re-evaluates different expectedMode without new PAGE_INSPECT
    nowMs += DEFAULT_HEALTH_CACHE_TTL_MS - 1
    const r2 = await inspectWebHealth(mock.transport, store, () => nowMs, {
      expectedMode: 'task'
    })
    expect(r2.ok && r2.fromCache && !r2.verified && r2.modeMatched === false).toBe(true)
    expect(mock.sendSpy).toHaveBeenCalledTimes(1)

    // TTL expired -> re-probe
    nowMs += 1
    const r3 = await inspectWebHealth(mock.transport, store, () => nowMs)
    expect(r3.ok && !r3.fromCache).toBe(true)
    expect(mock.sendSpy).toHaveBeenCalledTimes(2)

    // Control actions invalidate cache
    await selectWebModel(mock.transport, { model: 'gemini-2.5-pro' })
    const afterModel = await inspectWebHealth(mock.transport, store, () => nowMs)
    expect(afterModel.ok && !afterModel.fromCache).toBe(true)

    await setWebMode(mock.transport, 'task')
    const afterMode = await inspectWebHealth(mock.transport, store, () => nowMs)
    expect(afterMode.ok && !afterMode.fromCache).toBe(true)

    await toggleWebDeepResearch(mock.transport, true)
    const afterDr = await inspectWebHealth(mock.transport, store, () => nowMs)
    expect(afterDr.ok && !afterDr.fromCache).toBe(true)

    // Safety wall trips circuit and is never cached
    inspectPayload = { ok: false, errorCode: 'captcha', detail: 'reCAPTCHA' }
    const wall = await inspectWebHealth(mock.transport, store, () => nowMs, {
      forceRefresh: true
    })
    expect(wall.ok).toBe(false)
    expect((await store.load()).circuit.tripped).toBe(true)

    // Next call must re-probe instead of returning stale cache
    inspectPayload = { ok: true, pageReady: true }
    const resetOk = await inspectWebHealth(mock.transport, store, () => nowMs, {
      resetCircuitOnHealthy: true
    })
    expect(resetOk.ok && !resetOk.fromCache).toBe(true)
    expect((await store.load()).circuit.tripped).toBe(false)

    // Engine sendMessage does not trigger PAGE_INSPECT
    const engineDir = await makeTempDir()
    const engine = new GeminiWebBridgeEngine({
      userDataDir: engineDir,
      now: () => nowMs,
      transport: mock.transport
    })
    await engine.acceptConsent()
    const inspectCountBeforeSend = mock.sendSpy.mock.calls.filter(
      (call) => call[0] === 'PAGE_INSPECT'
    ).length
    const sent = await engine.sendMessage({ sessionId: 's1', text: 'hello' })
    expect(sent.ok).toBe(true)
    const inspectCountAfterSend = mock.sendSpy.mock.calls.filter(
      (call) => call[0] === 'PAGE_INSPECT'
    ).length
    expect(inspectCountAfterSend).toBe(inspectCountBeforeSend)

    // Disconnected returns ws_disconnected and clears cache
    mock.setConnected(false)
    const disc = await inspectWebHealth(mock.transport, store, () => nowMs)
    expect(disc.ok).toBe(false)
    if (!disc.ok) {
      expect(disc.error.code).toBe('ws_disconnected')
    }
  })

  it('checkWebPageRecovery 在 ready 后强制 PAGE_INSPECT 核验并拦截全部异常/失配分支', async () => {
    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    const nowMs = 500_000
    await store.tripCircuit('captcha', 'manual verify needed', nowMs)

    let recoveryPayload: Record<string, unknown> = { status: 'ready' }
    let inspectPayload: Record<string, unknown> = { ok: true, pageReady: true }
    const disconnectSpy = vi.fn(async () => undefined)
    const mock = createMockTransport((type) => {
      if (type === 'CHECK_RECOVERY') {
        return recoveryPayload
      }
      if (type === 'PAGE_INSPECT') {
        return inspectPayload
      }
      return { ok: true }
    })
    const { windowHelper, hideSpy } = createMockWindowHelper()

    const runRecovery = (extra?: { expectedModel?: string; expectedMode?: 'chat' | 'task' }) =>
      checkWebPageRecovery({
        transport: mock.transport,
        store,
        windowHelper,
        disconnect: disconnectSpy,
        now: () => nowMs,
        timeoutMs: 1_000,
        ...extra
      })

    // 1. ready but PAGE_INSPECT returns browser_rejected -> disconnect
    inspectPayload = { ok: false, errorCode: 'browser_rejected', detail: 'rejected' }
    const rReject = await runRecovery()
    expect(rReject.ok).toBe(false)
    if (!rReject.ok) {
      expect(rReject.status).toBe('browser_rejected')
      expect(rReject.disconnected).toBe(true)
    }
    expect(disconnectSpy).toHaveBeenCalledTimes(1)
    expect(hideSpy).not.toHaveBeenCalled()

    // 2. ready but PAGE_INSPECT hits captcha -> keep circuit tripped and window open
    inspectPayload = { ok: false, errorCode: 'captcha', detail: 'still captcha' }
    const rWall = await runRecovery()
    expect(rWall.ok).toBe(false)
    if (!rWall.ok) {
      expect(rWall.status).toBe('error')
      expect(rWall.error.code).toBe('captcha')
    }
    expect((await store.load()).circuit.tripped).toBe(true)
    expect(hideSpy).not.toHaveBeenCalled()

    // 3. ready but PAGE_INSPECT reports pageReady: false -> blocked
    inspectPayload = { ok: true, pageReady: false }
    const rNotReady = await runRecovery()
    expect(rNotReady).toMatchObject({ ok: true, status: 'blocked', autoHidden: false })
    expect((await store.load()).circuit.tripped).toBe(true)
    expect(hideSpy).not.toHaveBeenCalled()

    // 4. ready but expectedMode mismatch -> mode_mismatch
    inspectPayload = {
      ok: true,
      pageReady: true,
      modes: ['chat', 'task'],
      currentMode: 'chat',
      models: [{ id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' }],
      currentModel: 'gemini-2.5-pro'
    }
    const rModeMismatch = await runRecovery({ expectedMode: 'task' })
    expect(rModeMismatch.ok).toBe(false)
    if (!rModeMismatch.ok) {
      expect(rModeMismatch.error.code).toBe('mode_mismatch')
    }
    expect((await store.load()).circuit.tripped).toBe(true)
    expect(hideSpy).not.toHaveBeenCalled()

    // 5. ready but expectedModel mismatch -> model_mismatch
    const rModelMismatch = await runRecovery({ expectedModel: 'gemini-2.5-flash' })
    expect(rModelMismatch.ok).toBe(false)
    if (!rModelMismatch.ok) {
      expect(rModelMismatch.error.code).toBe('model_mismatch')
    }
    expect((await store.load()).circuit.tripped).toBe(true)
    expect(hideSpy).not.toHaveBeenCalled()

    // 6. All checks pass -> reset circuit & hide window
    const rOk = await runRecovery({ expectedMode: 'chat', expectedModel: 'gemini-2.5-pro' })
    expect(rOk).toEqual({ ok: true, status: 'ready', autoHidden: true })
    expect((await store.load()).circuit.tripped).toBe(false)
    expect(hideSpy).toHaveBeenCalledTimes(1)

    // 7. CHECK_RECOVERY non-ready invalidates cache
    recoveryPayload = { status: 'blocked', detail: 'captcha' }
    const inspectBefore = mock.sendSpy.mock.calls.filter((c) => c[0] === 'PAGE_INSPECT').length
    const rBlocked = await runRecovery()
    expect(rBlocked).toMatchObject({ ok: true, status: 'blocked', autoHidden: false })
    const afterBlockedInspect = await inspectWebHealth(mock.transport, store, () => nowMs)
    expect(afterBlockedInspect.ok && !afterBlockedInspect.fromCache).toBe(true)
    expect(mock.sendSpy.mock.calls.filter((c) => c[0] === 'PAGE_INSPECT').length).toBe(
      inspectBefore + 1
    )
  })

  it('P1-1: 真实引擎记录期望模型/模式/Deep Research，无参 checkRecoveryAndAutoHide 失配不解熔断不藏窗，全匹配才恢复', async () => {
    const dir = await makeTempDir()
    const nowMs = 600_000
    let inspectPayload: Record<string, unknown> = {
      ok: true,
      pageReady: true,
      models: [
        { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
        { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' }
      ],
      modes: ['chat', 'task'],
      currentModel: 'gemini-2.5-flash',
      currentMode: 'task',
      deepResearchAvailable: true,
      deepResearchEnabled: true
    }
    const mock = createMockTransport((type, payload) => {
      if (type === 'SELECT_MODEL') {
        return { ok: true, selectedModel: payload?.model ?? 'gemini-2.5-pro' }
      }
      if (type === 'SET_MODE') {
        return { ok: true, mode: payload?.mode ?? 'task' }
      }
      if (type === 'TOGGLE_DEEP_RESEARCH') {
        return { ok: true, enabled: payload?.enabled ?? true }
      }
      if (type === 'CHECK_RECOVERY') {
        return { status: 'ready' }
      }
      if (type === 'PAGE_INSPECT') {
        return inspectPayload
      }
      return { ok: true }
    })
    const { windowHelper, hideSpy } = createMockWindowHelper()
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => nowMs,
      transport: mock.transport,
      windowHelper
    })
    await engine.acceptConsent()

    expect((await engine.selectModel({ model: 'gemini-2.5-pro' })).ok).toBe(true)
    expect((await engine.setMode('task')).ok).toBe(true)
    expect((await engine.toggleDeepResearch(true)).ok).toBe(true)

    mock.emitEvent('SAFETY_WALL', { code: 'captcha', detail: 'need verify' })
    await vi.waitFor(async () => {
      expect((await engine.getStatus()).circuitTripped).toBe(true)
    })

    // 1. Model mismatch -> keep circuit tripped & window open
    const rModel = await engine.checkRecoveryAndAutoHide()
    expect(rModel.ok).toBe(false)
    if (!rModel.ok) {
      expect(rModel.error.code).toBe('model_mismatch')
    }
    expect((await engine.getStatus()).circuitTripped).toBe(true)
    expect(hideSpy).not.toHaveBeenCalled()

    // 2. Mode mismatch -> keep circuit tripped & window open
    inspectPayload = { ...inspectPayload, currentModel: 'gemini-2.5-pro', currentMode: 'chat' }
    const rMode = await engine.checkRecoveryAndAutoHide()
    expect(rMode.ok).toBe(false)
    if (!rMode.ok) {
      expect(rMode.error.code).toBe('mode_mismatch')
    }
    expect((await engine.getStatus()).circuitTripped).toBe(true)
    expect(hideSpy).not.toHaveBeenCalled()

    // 3. Deep Research unavailable or disabled -> keep circuit tripped & window open
    inspectPayload = {
      ...inspectPayload,
      currentMode: 'task',
      deepResearchAvailable: false,
      deepResearchEnabled: true
    }
    const rDrUnavailable = await engine.checkRecoveryAndAutoHide()
    expect(rDrUnavailable.ok).toBe(false)
    if (!rDrUnavailable.ok) {
      expect(rDrUnavailable.error.code).toBe('mode_mismatch')
    }
    expect((await engine.getStatus()).circuitTripped).toBe(true)
    expect(hideSpy).not.toHaveBeenCalled()

    inspectPayload = {
      ...inspectPayload,
      deepResearchAvailable: true,
      deepResearchEnabled: false
    }
    const rDrOff = await engine.checkRecoveryAndAutoHide()
    expect(rDrOff.ok).toBe(false)
    if (!rDrOff.ok) {
      expect(rDrOff.error.code).toBe('mode_mismatch')
    }
    expect((await engine.getStatus()).circuitTripped).toBe(true)
    expect(hideSpy).not.toHaveBeenCalled()

    // 4. All three match -> reset circuit and auto-hide window
    inspectPayload = { ...inspectPayload, deepResearchEnabled: true }
    const rOk = await engine.checkRecoveryAndAutoHide()
    expect(rOk).toEqual({ ok: true, status: 'ready', autoHidden: true })
    expect((await engine.getStatus()).circuitTripped).toBe(false)
    expect(hideSpy).toHaveBeenCalledTimes(1)
  })

  it('P1-2: runHealthCheck(resetCircuitOnHealthy) 在 pageReady 为真但模式失配时绝不解除熔断', async () => {
    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    const nowMs = 700_000
    await store.acceptConsent(nowMs)
    await store.tripCircuit('captcha', 'manual verify needed', nowMs)

    let currentMode: 'chat' | 'task' = 'chat'
    const mock = createMockTransport((type) => {
      if (type === 'PAGE_INSPECT') {
        return {
          ok: true,
          pageReady: true,
          modes: ['chat', 'task'],
          currentMode
        }
      }
      return { ok: true }
    })
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      store,
      now: () => nowMs,
      transport: mock.transport
    })

    const mismatch = await engine.runHealthCheck({
      resetCircuitOnHealthy: true,
      expectedMode: 'task'
    })
    expect(mismatch.ok).toBe(true)
    if (mismatch.ok) {
      expect(mismatch.pageReady).toBe(true)
      expect(mismatch.verified).toBe(false)
      expect(mismatch.modeMatched).toBe(false)
    }
    expect((await store.load()).circuit.tripped).toBe(true)

    currentMode = 'task'
    const matched = await engine.runHealthCheck({
      resetCircuitOnHealthy: true,
      expectedMode: 'task'
    })
    expect(matched.ok).toBe(true)
    if (matched.ok) {
      expect(matched.verified).toBe(true)
    }
    expect((await store.load()).circuit.tripped).toBe(false)
  })

  it('P1-3: 真实 content.js 长回复持续输出 50s 保持 generating，停止输出 36s 后准确判 stalled', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000_000)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(makeTestDomRect)
    const req = createRequire(import.meta.url)
    const domApi = req(path.resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js'))
    const attachmentsApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-attachments.js')
    )
    const cardsApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-cards.js')
    )
    const contentMod: ContentModuleLike = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content.js')
    )

    document.body.innerHTML = `
      <div contenteditable="true" role="textbox"></div>
      <button data-test-id="send-button" aria-label="Send">Send</button>
      <button data-test-id="stop-button" aria-label="Stop generating">Stop</button>
      <div id="chat-root"></div>
    `
    const bridge = contentMod.createContentBridge({
      document,
      getUrl: () => 'https://gemini.google.com/app/test-long-stream',
      domApi,
      attachmentsApi,
      cardsApi,
      throttleMs: 20,
      idleTimeoutMs: 120_000,
      totalTimeoutMs: 300_000,
      sendMessage: () => undefined
    })

    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    const mock = createMockTransport((type) => bridge.handleContentCommand({ type }))

    const sendPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      payload: { requestId: 'req-long', sessionId: 's-long', text: '写一篇长文' }
    })

    const responseEl = document.createElement('model-response')
    const contentEl = document.createElement('div')
    contentEl.className = 'markdown'
    responseEl.appendChild(contentEl)
    document.getElementById('chat-root')?.appendChild(responseEl)

    // Append text every 10s for 50s total (> 35s stall threshold): must stay generating.
    for (let step = 1; step <= 5; step += 1) {
      contentEl.textContent = `${contentEl.textContent ?? ''}第${step}段持续输出内容。`
      await vi.advanceTimersByTimeAsync(10_000)
      const health = await inspectWebHealthWithCache(mock.transport, store, () => Date.now(), {
        forceRefresh: true
      })
      expect(health.ok).toBe(true)
      if (health.ok) {
        expect(health.isGenerating).toBe(true)
        expect(health.connectionState).toBe('generating')
        expect(health.verified).toBe(true)
      }
    }

    // Stop appending for 36s (> 35s default threshold): must become stalled.
    await vi.advanceTimersByTimeAsync(36_000)
    const stalledHealth = await inspectWebHealthWithCache(mock.transport, store, () => Date.now(), {
      forceRefresh: true
    })
    expect(stalledHealth.ok).toBe(true)
    if (stalledHealth.ok) {
      expect(stalledHealth.connectionState).toBe('stalled')
      expect(stalledHealth.verified).toBe(false)
    }

    document.querySelector('[data-test-id="stop-button"]')?.remove()
    await vi.advanceTimersByTimeAsync(1_000)
    await sendPromise
  })

  it('P1-4: 无模式控件 DOM 经真实 content.js 与 listWebControls/inspectWebHealthWithCache 如实返回空模式列表', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(makeTestDomRect)
    const req = createRequire(import.meta.url)
    const domApi = req(path.resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js'))
    const attachmentsApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-attachments.js')
    )
    const cardsApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-cards.js')
    )
    const contentMod: ContentModuleLike = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content.js')
    )

    document.body.innerHTML = `
      <div contenteditable="true" role="textbox"></div>
      <div data-test-id="model-list">
        <button data-model-id="2.5-pro" aria-selected="true">Gemini 2.5 Pro</button>
      </div>
    `
    const bridge = contentMod.createContentBridge({
      document,
      getUrl: () => 'https://gemini.google.com/app',
      domApi,
      attachmentsApi,
      cardsApi,
      sendMessage: () => undefined
    })

    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    const mock = createMockTransport((type) => bridge.handleContentCommand({ type }))

    const listed = await listWebControls(mock.transport)
    expect(listed.ok).toBe(true)
    if (listed.ok) {
      expect(listed.data.modes).toEqual([])
    }

    const health = await inspectWebHealthWithCache(mock.transport, store, () => 800_000, {
      forceRefresh: true,
      expectedMode: 'chat'
    })
    expect(health.ok).toBe(true)
    if (health.ok) {
      expect(health.modes).toEqual([])
      expect(health.modeAvailable).toBe(false)
      expect(health.modeMatched).toBe(false)
      expect(health.verified).toBe(false)
    }
  })

  it('P1-1: 恢复校验在 pageReady=true 但处于 stalled 时返回 blocked、不解除熔断且不自动藏窗', async () => {
    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    await store.acceptConsent(90_000)
    await store.tripCircuit('captcha', '需人工验证', 100_000)

    const mock = createMockTransport((type) => {
      if (type === 'CHECK_RECOVERY') {
        return { ok: true, status: 'ready' }
      }
      if (type === 'PAGE_INSPECT') {
        return {
          ok: true,
          pageReady: true,
          isGenerating: true,
          lastOutputAt: 100_000,
          outputLength: 42,
          progressToken: 'stalled-tok',
          models: [{ id: '2.5-pro', label: 'Gemini 2.5 Pro', selected: true }],
          modes: ['chat'],
          currentModel: 'Gemini 2.5 Pro',
          currentMode: 'chat'
        }
      }
      return { ok: true }
    })
    const win = createMockWindowHelper()
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      store,
      transport: mock.transport,
      windowHelper: win.windowHelper,
      now: () => 140_000
    })

    const recovery = await engine.checkRecoveryAndAutoHide()
    expect(recovery.ok).toBe(true)
    if (recovery.ok) {
      expect(recovery.status).toBe('blocked')
      expect(recovery.autoHidden).toBe(false)
      expect(recovery.detail).toContain('停滞')
    }
    expect(win.hideSpy).not.toHaveBeenCalled()
    expect((await store.load()).circuit.tripped).toBe(true)
  })

  it('P1-1: 无 lastOutputAt 时连续 35s 进度不变，恢复复检保留 genState 仍判 stalled 且不解熔断不藏窗', async () => {
    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    await store.acceptConsent(0)
    let currentNow = 0

    const mock = createMockTransport((type) => {
      if (type === 'CHECK_RECOVERY') {
        return { ok: true, status: 'ready' }
      }
      if (type === 'PAGE_INSPECT') {
        return {
          ok: true,
          pageReady: true,
          isGenerating: true,
          outputLength: 42,
          progressToken: 'stalled-no-ts',
          models: [{ id: '2.5-pro', label: 'Gemini 2.5 Pro', selected: true }],
          modes: ['chat'],
          currentModel: 'Gemini 2.5 Pro',
          currentMode: 'chat'
        }
      }
      return { ok: true }
    })
    const win = createMockWindowHelper()
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      store,
      transport: mock.transport,
      windowHelper: win.windowHelper,
      now: () => currentNow
    })

    const first = await engine.runHealthCheck({ forceRefresh: true })
    expect(first.ok).toBe(true)
    if (first.ok) {
      expect(first.connectionState).toBe('generating')
      expect(first.verified).toBe(true)
    }

    currentNow = 35_000
    const second = await engine.runHealthCheck({ forceRefresh: true })
    expect(second.ok).toBe(true)
    if (second.ok) {
      expect(second.connectionState).toBe('stalled')
      expect(second.verified).toBe(false)
    }

    await store.tripCircuit('captcha', '需人工验证', currentNow)
    const recovery = await engine.checkRecoveryAndAutoHide()
    expect(recovery.ok).toBe(true)
    if (recovery.ok) {
      expect(recovery.status).toBe('blocked')
      expect(recovery.autoHidden).toBe(false)
      expect(recovery.detail).toContain('停滞')
    }
    expect(win.hideSpy).not.toHaveBeenCalled()
    expect((await store.load()).circuit.tripped).toBe(true)
  })

  it('P1-2: 按模型 ID 经真实 content.js 切换成功后记录 desiredControls 并在恢复校验保持一致，失配时仍失败', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(makeTestDomRect)
    const req = createRequire(import.meta.url)
    const domApi = req(path.resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js'))
    const attachmentsApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-attachments.js')
    )
    const cardsApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-cards.js')
    )
    const contentMod: ContentModuleLike = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content.js')
    )

    document.body.innerHTML = `
      <div contenteditable="true" role="textbox"></div>
      <div data-test-id="model-list">
        <button data-model-id="2.5-flash" aria-selected="true">Gemini 2.5 Flash</button>
        <button data-model-id="2.5-pro" aria-selected="false">Gemini 2.5 Pro</button>
      </div>
    `
    const buttons = Array.from(document.querySelectorAll('button[data-model-id]'))
    for (const btn of buttons) {
      btn.addEventListener('click', () => {
        for (const item of buttons) {
          item.setAttribute('aria-selected', item === btn ? 'true' : 'false')
        }
      })
    }

    const bridge = contentMod.createContentBridge({
      document,
      getUrl: () => 'https://gemini.google.com/app',
      domApi,
      attachmentsApi,
      cardsApi,
      controlReadbackDelayMs: 0,
      sendMessage: () => undefined
    })

    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })

    let simulateModelDrift = false
    const mock = createMockTransport(async (type, payload) => {
      if (type === 'CHECK_RECOVERY') {
        return { ok: true, status: 'ready' }
      }
      if (type === 'PAGE_INSPECT' && simulateModelDrift) {
        return {
          ok: true,
          pageReady: true,
          isGenerating: false,
          models: [
            { id: '2.5-flash', label: 'Gemini 2.5 Flash', selected: true },
            { id: '2.5-pro', label: 'Gemini 2.5 Pro', selected: false }
          ],
          modes: ['chat'],
          currentModel: 'Gemini 2.5 Flash',
          currentMode: 'chat'
        }
      }
      return await bridge.handleContentCommand({ type, payload })
    })
    const win = createMockWindowHelper()
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      store,
      transport: mock.transport,
      windowHelper: win.windowHelper,
      now: () => 505_000
    })
    await engine.acceptConsent()

    const switched = await engine.selectModel({ model: '2.5-pro' })
    expect(switched.ok).toBe(true)
    if (switched.ok) {
      expect(switched.data.model).toBe('Gemini 2.5 Pro')
    }

    await store.tripCircuit('captcha', '需人工验证', 500_000)

    // Verify desiredControls recorded 'Gemini 2.5 Pro': drifting back to Flash must fail recovery.
    simulateModelDrift = true
    const drifted = await engine.checkRecoveryAndAutoHide()
    expect(drifted.ok).toBe(false)
    if (!drifted.ok) {
      expect(drifted.error.code).toBe('model_mismatch')
    }
    expect((await store.load()).circuit.tripped).toBe(true)

    // When page actually matches Gemini 2.5 Pro, recovery succeeds and resets circuit.
    simulateModelDrift = false
    const recovered = await engine.checkRecoveryAndAutoHide()
    expect(recovered.ok).toBe(true)
    if (recovered.ok) {
      expect(recovered.status).toBe('ready')
      expect(recovered.autoHidden).toBe(true)
    }
    expect((await store.load()).circuit.tripped).toBe(false)

    // Genuine readback mismatch must still return model_switch_failed.
    const mismatchMock = createMockTransport(() => ({
      ok: true,
      selectedModel: 'Gemini 2.5 Flash',
      selectedModelId: '2.5-flash'
    }))
    const failed = await selectWebModel(mismatchMock.transport, { model: '2.5-pro' })
    expect(failed.ok).toBe(false)
    if (!failed.ok) {
      expect(failed.error.code).toBe('model_switch_failed')
    }
  })
})
