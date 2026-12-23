// @vitest-environment happy-dom
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import vm from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GeminiWebBridgeEngine,
  type GeminiWebEngineEvent,
  type GeminiWebEngineTransport
} from './web-engine'
import type { GeminiWebEnvelope } from './ws-protocol'

type RuntimeEvent = {
  type: string
  payload: Record<string, unknown>
}

type ContentBridge = {
  handleContentCommand: (msg: Record<string, unknown>) => Promise<Record<string, unknown>>
}

type ContentModule = {
  handleContentCommand: (
    msg: Record<string, unknown>,
    options?: Record<string, unknown>
  ) => Promise<Record<string, unknown>>
  createContentBridge: (options?: Record<string, unknown>) => ContentBridge
}

type TabStreamRouter = {
  bindSessionTab: (sessionId: string, tabId: number) => void
  getBoundTabId: (sessionId: string) => number | undefined
  getOtherBoundTabIds: (excludeSid: string) => Set<number>
  beginStream: (params: { tabId: number; sessionId: string; requestId: string }) => void
  endStream: (requestId?: string) => void
  shouldForwardEvent: (
    eventType: string,
    payload: Record<string, unknown>,
    senderTabId?: number
  ) => boolean
}

type BackgroundTab = {
  id: number
  active?: boolean
  url?: string
}

type BackgroundModule = {
  createTabStreamRouter: () => TabStreamRouter
  resolveStreamRequestId: (msg: Record<string, unknown>) => string
  resolveTargetTab: (params: {
    geminiTabs: BackgroundTab[]
    preferredTabId?: number
    matchedTab?: BackgroundTab | null
    activeFallbackTab?: BackgroundTab | null
    geminiOnly?: boolean
    otherBoundTabIds?: Set<number>
  }) => BackgroundTab | null
  findTargetTab: (
    urlPattern?: string,
    geminiOnly?: boolean,
    preferredTabId?: number,
    otherBoundTabIds?: Set<number>
  ) => Promise<BackgroundTab | null>
  handleTabCommand: (
    msg: Record<string, unknown>,
    sendReply?: (type: string, payload: Record<string, unknown>, requestId?: string) => boolean
  ) => Promise<void>
  CONTENT_PUSH_EVENTS: Set<string>
}

type RequestHandler = (
  type: string,
  payload: Record<string, unknown>
) => Promise<Record<string, unknown>> | Record<string, unknown>

const require = createRequire(import.meta.url)
const extDir = resolve(process.cwd(), 'resources/gemini-web/extension')
const domPath = resolve(extDir, 'content-dom.js')
const attachmentsPath = resolve(extDir, 'content-attachments.js')
const cardsPath = resolve(extDir, 'content-cards.js')
const contentPath = resolve(extDir, 'content.js')
const backgroundPath = resolve(extDir, 'background.js')

const createdDirs: string[] = []

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-web-reliability-'))
  createdDirs.push(dir)
  return dir
}

function makeVisibleRect(): DOMRect {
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

function createMockTransport(handler: RequestHandler): {
  transport: GeminiWebEngineTransport
  emitEvent: (type: string, payload: Record<string, unknown>) => void
  sentCalls: { type: string; payload: Record<string, unknown>; timeoutMs?: number }[]
} {
  let seq = 0
  const listeners = new Set<(env: GeminiWebEnvelope) => void>()
  const sentCalls: { type: string; payload: Record<string, unknown>; timeoutMs?: number }[] = []

  const transport: GeminiWebEngineTransport = {
    isConnected: () => true,
    subscribeEvent: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    sendRequest: async (type, payload = {}, timeoutMs) => {
      sentCalls.push({ type, payload, timeoutMs })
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
    emitEvent: (type, payload) => {
      const env: GeminiWebEnvelope = {
        // Mirror background.js: outer frame uses fresh requestId while inner payload carries stream requestId.
        requestId: `frame-${++seq}`,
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

function requireElement<T extends Element>(
  root: ParentNode,
  selector: string,
  ctor: abstract new (...args: never[]) => T
): T {
  const el = root.querySelector(selector)
  if (!(el instanceof ctor)) {
    throw new Error(`Expected element matching ${selector}`)
  }
  return el
}

function setupPromptDom(onSendClick?: () => void): {
  editor: HTMLElement
  sendBtn: HTMLButtonElement
} {
  document.body.innerHTML = `
    <div contenteditable="true" role="textbox"></div>
    <button data-test-id="send-button" aria-label="Send">Send</button>
    <div data-test-id="model-list">
      <button data-model-id="2.5-pro" aria-selected="true">Gemini 2.5 Pro</button>
    </div>
    <div data-test-id="mode-switcher">
      <button data-mode="chat" aria-selected="true">Chat</button>
      <button data-mode="task" aria-selected="false">Task</button>
    </div>
    <button data-test-id="deep-research-toggle" aria-pressed="false">Deep Research</button>
  `
  const editor = requireElement(document, '[role="textbox"]', HTMLElement)
  const sendBtn = requireElement(document, '[data-test-id="send-button"]', HTMLButtonElement)
  if (onSendClick) {
    sendBtn.addEventListener('click', onSendClick)
  }
  return { editor, sendBtn }
}

function loadContentModule(): ContentModule {
  require(domPath)
  require(attachmentsPath)
  require(cardsPath)
  delete require.cache[contentPath]
  const mod: ContentModule = require(contentPath)
  return mod
}

describe('GW-A Gemini Web response reliability', () => {
  let capturedEvents: RuntimeEvent[] = []
  let contentMod: ContentModule

  beforeEach(() => {
    vi.useFakeTimers()
    capturedEvents = []
    document.body.innerHTML = ''
    document.title = 'Gemini'
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(makeVisibleRect)
    Reflect.set(globalThis, 'chrome', {
      runtime: {
        sendMessage: vi.fn((msg: RuntimeEvent) => {
          capturedEvents.push(msg)
          return Promise.resolve({ ok: true })
        }),
        onMessage: {
          addListener: vi.fn()
        }
      }
    })
    contentMod = loadContentModule()
  })

  afterEach(async () => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    Reflect.deleteProperty(globalThis, 'chrome')
    for (const dir of createdDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('首字等待 35s 在默认 45s 时限内正常完成，超过 45s 无输出则标未完成且绝不报完成', async () => {
    const dom: { stopBtn: HTMLButtonElement | null; responseBody: HTMLDivElement | null } = {
      stopBtn: null,
      responseBody: null
    }

    setupPromptDom(() => {
      dom.stopBtn = document.createElement('button')
      dom.stopBtn.setAttribute('data-test-id', 'stop-button')
      dom.stopBtn.textContent = 'Stop'
      document.body.appendChild(dom.stopBtn)

      const responseEl = document.createElement('model-response')
      dom.responseBody = document.createElement('div')
      dom.responseBody.className = 'markdown'
      responseEl.appendChild(dom.responseBody)
      document.body.appendChild(responseEl)
    })

    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/conv-first-token'
    })

    const slowFirstTokenPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-slow-35s',
      sessionId: 'sess-ft',
      payload: { text: 'Deep reasoning prompt' }
    })

    // 35s with no tokens yet: still within default 45s first-token window.
    await vi.advanceTimersByTimeAsync(35_000)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)

    if (dom.responseBody) {
      dom.responseBody.innerHTML = '<p>First token arrived at 35s</p>'
    }
    await vi.advanceTimersByTimeAsync(120)
    dom.stopBtn?.remove()
    await vi.advanceTimersByTimeAsync(400)

    const okResult = await slowFirstTokenPromise
    expect(okResult).toMatchObject({
      ok: true,
      text: 'First token arrived at 35s'
    })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)

    // Case 2: Exceeding 45s with zero output triggers stream_first_token_timeout and never STREAM_DONE.
    capturedEvents = []
    setupPromptDom(() => {
      const btn = document.createElement('button')
      btn.setAttribute('data-test-id', 'stop-button')
      document.body.appendChild(btn)
    })

    const timeoutPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-ft-timeout',
      sessionId: 'sess-ft-2',
      payload: { text: 'Stuck before first token' }
    })

    await vi.advanceTimersByTimeAsync(45_100)
    const timeoutRes = await timeoutPromise

    expect(timeoutRes).toMatchObject({
      ok: false,
      incomplete: true,
      finishReason: 'first_token_timeout',
      errorCode: 'stream_first_token_timeout',
      text: ''
    })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(false)
  })

  it('持续输出 90s 期间每 20s 增量刷新 35s 空闲计时，最终完整收尾不误超时', async () => {
    const dom: { stopBtn: HTMLButtonElement | null; responseBody: HTMLDivElement | null } = {
      stopBtn: null,
      responseBody: null
    }

    setupPromptDom(() => {
      dom.stopBtn = document.createElement('button')
      dom.stopBtn.setAttribute('data-test-id', 'stop-button')
      document.body.appendChild(dom.stopBtn)

      const responseEl = document.createElement('model-response')
      dom.responseBody = document.createElement('div')
      dom.responseBody.className = 'markdown'
      responseEl.appendChild(dom.responseBody)
      document.body.appendChild(responseEl)
    })

    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/conv-90s'
    })

    const runPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-90s',
      sessionId: 'sess-90s',
      payload: { text: 'Write a long report' }
    })

    // Emit chunks at 10s, 30s, 50s, 70s, 90s (gaps = 20s < 35s idle timeout, total = 90s < 180s).
    let accumulated = ''
    await vi.advanceTimersByTimeAsync(10_000)
    for (let i = 1; i <= 5; i += 1) {
      accumulated += `Chunk-${i} `
      if (dom.responseBody) {
        dom.responseBody.innerHTML = `<p>${accumulated.trim()}</p>`
      }
      await vi.advanceTimersByTimeAsync(i < 5 ? 20_000 : 120)
    }

    dom.stopBtn?.remove()
    await vi.advanceTimersByTimeAsync(400)

    const result = await runPromise
    expect(result).toMatchObject({
      ok: true,
      text: 'Chunk-1 Chunk-2 Chunk-3 Chunk-4 Chunk-5'
    })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)
  })

  it('中途停顿触发空闲超时时保留部分正文与思考摘要并冻结主进程会话阻止自动重发', async () => {
    let responseBody: HTMLDivElement | null = null
    let thoughtEl: HTMLDivElement | null = null

    setupPromptDom(() => {
      const stopBtn = document.createElement('button')
      stopBtn.setAttribute('data-test-id', 'stop-button')
      document.body.appendChild(stopBtn)

      const responseEl = document.createElement('model-response')
      thoughtEl = document.createElement('div')
      thoughtEl.setAttribute('data-test-id', 'thought-summary')
      thoughtEl.textContent = '正在分析步骤'
      responseBody = document.createElement('div')
      responseBody.className = 'markdown'
      responseBody.innerHTML = '<p>已完成前半段结论</p>'
      responseEl.appendChild(thoughtEl)
      responseEl.appendChild(responseBody)
      document.body.appendChild(responseEl)
    })

    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/conv-idle'
    })

    const contentPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-idle-1',
      sessionId: 'sess-idle',
      payload: { text: 'Explain architecture', idleTimeoutMs: 35_000, totalTimeoutMs: 120_000 }
    })

    await vi.advanceTimersByTimeAsync(150)
    // Stall for > 35s with stop button still visible and no further output.
    await vi.advanceTimersByTimeAsync(35_100)
    const contentRes = await contentPromise

    expect(contentRes).toMatchObject({
      ok: false,
      incomplete: true,
      finishReason: 'idle_timeout',
      errorCode: 'stream_idle_timeout',
      text: '已完成前半段结论',
      thoughtSummary: '正在分析步骤'
    })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(false)

    // Verify main-process GeminiWebBridgeEngine preserves partial result and freezes session (no auto-resend).
    vi.useRealTimers()
    const dir = await makeTempDir()
    let clock = 2_000_000
    const engineEvents: GeminiWebEngineEvent[] = []
    const mock = createMockTransport((type, payload) => {
      if (type === 'SEND_PROMPT') {
        mock.emitEvent('STREAM_DELTA', {
          requestId: payload.requestId,
          sessionId: payload.sessionId,
          delta: '已完成前半段结论',
          thoughtSummary: '正在分析步骤',
          tabId: 42
        })
        mock.emitEvent('STREAM_INCOMPLETE', {
          requestId: payload.requestId,
          sessionId: payload.sessionId,
          finishReason: 'idle_timeout',
          errorCode: 'stream_idle_timeout',
          incomplete: true,
          text: '已完成前半段结论',
          thoughtSummary: '正在分析步骤',
          tabId: 42
        })
        return contentRes
      }
      return { ok: true }
    })

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => clock,
      transport: mock.transport
    })
    engine.subscribe((ev) => engineEvents.push(ev))
    await engine.acceptConsent()

    const first = await engine.sendMessage({ sessionId: 'sess-idle', text: 'Explain architecture' })
    expect(first.ok).toBe(false)
    if (!first.ok) {
      expect(first.error.code).toBe('stream_idle_timeout')
      expect(first.incomplete).toBe(true)
      expect(first.finishReason).toBe('idle_timeout')
      expect(first.partialText).toBe('已完成前半段结论')
      expect(first.thoughtSummary).toBe('正在分析步骤')
    }
    expect(engineEvents.some((ev) => ev.type === 'stream_incomplete')).toBe(true)
    expect(engineEvents.some((ev) => ev.type === 'stream_done')).toBe(false)

    // Subsequent send on the same session must be blocked by unknownSendSessions freeze.
    clock += 5_000
    const resendAttempt = await engine.sendMessage({
      sessionId: 'sess-idle',
      text: 'Retry same prompt'
    })
    expect(resendAttempt.ok).toBe(false)
    if (!resendAttempt.ok) {
      expect(resendAttempt.error.code).toBe('unknown_send_result')
    }
    expect(mock.sentCalls.filter((c) => c.type === 'SEND_PROMPT')).toHaveLength(1)
  })

  it('持续输出触达总时限时保留部分正文与生成图 URL 并标未完成', async () => {
    const dom: { responseEl: HTMLElement | null; responseBody: HTMLDivElement | null } = {
      responseEl: null,
      responseBody: null
    }
    const imgUrl = 'https://lh3.googleusercontent.com/rd-gg-dl/partial-img-1'

    setupPromptDom(() => {
      const stopBtn = document.createElement('button')
      stopBtn.setAttribute('data-test-id', 'stop-button')
      document.body.appendChild(stopBtn)

      dom.responseEl = document.createElement('model-response')
      dom.responseBody = document.createElement('div')
      dom.responseBody.className = 'markdown'
      dom.responseEl.appendChild(dom.responseBody)
      document.body.appendChild(dom.responseEl)
    })

    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/conv-total'
    })

    const runPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-total-1',
      sessionId: 'sess-total',
      payload: {
        text: 'Generate endless stream',
        firstTokenTimeoutMs: 10_000,
        idleTimeoutMs: 15_000,
        totalTimeoutMs: 25_000
      }
    })

    // Keep feeding text and an image every 8s so idle timer never fires, until 25s totalTimeout hits.
    await vi.advanceTimersByTimeAsync(5_000)
    if (dom.responseBody) {
      dom.responseBody.innerHTML = '<p>Part A</p>'
    }
    await vi.advanceTimersByTimeAsync(8_000)
    if (dom.responseBody && dom.responseEl) {
      dom.responseBody.innerHTML = '<p>Part A Part B</p>'
      const img = document.createElement('img')
      img.setAttribute('src', imgUrl)
      dom.responseEl.appendChild(img)
    }
    await vi.advanceTimersByTimeAsync(8_000)
    if (dom.responseBody) {
      dom.responseBody.innerHTML = '<p>Part A Part B Part C</p>'
    }
    await vi.advanceTimersByTimeAsync(5_000)

    const result = await runPromise
    expect(result).toMatchObject({
      ok: false,
      incomplete: true,
      finishReason: 'total_timeout',
      errorCode: 'stream_total_timeout',
      text: 'Part A Part B Part C',
      generatedImageUrls: [imgUrl]
    })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(false)
  })

  it('background 路由器与主进程引擎双重隔离迟到事件、错误会话/请求与多标签页串话', async () => {
    vi.useRealTimers()
    delete require.cache[backgroundPath]
    const bgMod: BackgroundModule = require(backgroundPath)
    expect(bgMod.CONTENT_PUSH_EVENTS.has('STREAM_INCOMPLETE')).toBe(true)

    const router = bgMod.createTabStreamRouter()
    // No active stream: late stream events must be dropped.
    expect(
      router.shouldForwardEvent('STREAM_DELTA', { sessionId: 's1', requestId: 'req-0' }, 10)
    ).toBe(false)
    expect(
      router.shouldForwardEvent('STREAM_DONE', { sessionId: 's1', requestId: 'req-0' }, 10)
    ).toBe(false)
    expect(
      router.shouldForwardEvent('STREAM_INCOMPLETE', { sessionId: 's1', requestId: 'req-0' }, 10)
    ).toBe(false)

    router.beginStream({ tabId: 10, sessionId: 's1', requestId: 'req-1' })
    expect(router.getBoundTabId('s1')).toBe(10)
    // Exact match passes.
    expect(
      router.shouldForwardEvent('STREAM_DELTA', { sessionId: 's1', requestId: 'req-1' }, 10)
    ).toBe(true)
    // Wrong tabId, wrong sessionId, wrong requestId all dropped.
    expect(
      router.shouldForwardEvent('STREAM_DELTA', { sessionId: 's1', requestId: 'req-1' }, 11)
    ).toBe(false)
    expect(
      router.shouldForwardEvent('STREAM_DELTA', { sessionId: 's2', requestId: 'req-1' }, 10)
    ).toBe(false)
    expect(
      router.shouldForwardEvent('STREAM_DELTA', { sessionId: 's1', requestId: 'req-old' }, 10)
    ).toBe(false)
    expect(
      router.shouldForwardEvent('SAFETY_WALL', { sessionId: 's2', requestId: 'req-1' }, 11)
    ).toBe(false)

    // Ending with mismatched requestId does not clear active stream; ending with matching id does.
    router.endStream('req-old')
    expect(
      router.shouldForwardEvent('STREAM_DELTA', { sessionId: 's1', requestId: 'req-1' }, 10)
    ).toBe(true)
    router.endStream('req-1')
    expect(
      router.shouldForwardEvent('STREAM_DONE', { sessionId: 's1', requestId: 'req-1' }, 10)
    ).toBe(false)

    // Regression: outer WS frame msg.requestId differs from business payload.requestId (ws-server generates fresh outer UUID).
    expect(
      bgMod.resolveStreamRequestId({
        requestId: 'ws-outer-frame-uuid',
        payload: { requestId: 'biz-stream-req-1', sessionId: 's1' }
      })
    ).toBe('biz-stream-req-1')
    expect(
      bgMod.resolveStreamRequestId({
        requestId: 'ws-outer-fallback',
        payload: { requestId: '', sessionId: 's1' }
      })
    ).toBe('ws-outer-fallback')
    expect(bgMod.resolveStreamRequestId({ payload: {} })).toBe('')

    const outerMsg = {
      requestId: 'ws-outer-frame-uuid',
      payload: { requestId: 'biz-stream-req-1', sessionId: 's1' }
    }
    const streamReqId = bgMod.resolveStreamRequestId(outerMsg)
    router.beginStream({ tabId: 10, sessionId: 's1', requestId: streamReqId })
    // Event matching payload.requestId must pass; outer frame id or stale id must be dropped.
    expect(
      router.shouldForwardEvent(
        'STREAM_DELTA',
        { sessionId: 's1', requestId: 'biz-stream-req-1' },
        10
      )
    ).toBe(true)
    expect(
      router.shouldForwardEvent(
        'STREAM_DELTA',
        { sessionId: 's1', requestId: 'ws-outer-frame-uuid' },
        10
      )
    ).toBe(false)
    // Ending with outer frame id must NOT clear active stream; ending with resolved payload.requestId must clear it.
    router.endStream(outerMsg.requestId)
    expect(
      router.shouldForwardEvent(
        'STREAM_DELTA',
        { sessionId: 's1', requestId: 'biz-stream-req-1' },
        10
      )
    ).toBe(true)
    router.endStream(streamReqId)
    expect(
      router.shouldForwardEvent(
        'STREAM_DONE',
        { sessionId: 's1', requestId: 'biz-stream-req-1' },
        10
      )
    ).toBe(false)

    // Main-process GeminiWebBridgeEngine isolation test.
    const dir = await makeTempDir()
    const events: GeminiWebEngineEvent[] = []
    const mock = createMockTransport((type, payload) => {
      if (type === 'SEND_PROMPT') {
        // Legitimate delta binds tabId = 100.
        mock.emitEvent('STREAM_DELTA', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          delta: '正确内容',
          tabId: 100
        })
        // Cross-tab noise (tabId = 200) must be ignored.
        mock.emitEvent('STREAM_DELTA', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          delta: '串话-其他标签页',
          tabId: 200
        })
        // Wrong requestId must be ignored.
        mock.emitEvent('STREAM_DELTA', {
          sessionId: payload.sessionId,
          requestId: 'req-stale',
          delta: '串话-旧请求',
          tabId: 100
        })
        // Wrong sessionId must be ignored.
        mock.emitEvent('STREAM_DELTA', {
          sessionId: 'other-session',
          requestId: payload.requestId,
          delta: '串话-其他会话',
          tabId: 100
        })
        // Cross-tab SAFETY_WALL during active stream must be ignored.
        mock.emitEvent('SAFETY_WALL', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          code: 'captcha',
          tabId: 200
        })
        mock.emitEvent('STREAM_DONE', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          text: '正确内容',
          tabId: 100
        })
        return { ok: true, text: '正确内容' }
      }
      return { ok: true }
    })

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      transport: mock.transport
    })
    engine.subscribe((ev) => events.push(ev))
    await engine.acceptConsent()

    const res = await engine.sendMessage({ sessionId: 's-iso', text: 'Hello' })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.text).toBe('正确内容')
    }

    // Late stream events after sendMessage finishes must be ignored.
    mock.emitEvent('STREAM_DELTA', {
      sessionId: 's-iso',
      requestId: 'req-late',
      delta: '幽灵增量',
      tabId: 100
    })
    mock.emitEvent('STREAM_DONE', {
      sessionId: 's-iso',
      requestId: 'req-late',
      text: '幽灵完成',
      tabId: 100
    })

    const streamEvents = events.filter(
      (ev) => ev.type === 'stream_delta' || ev.type === 'stream_done'
    )
    expect(streamEvents).toHaveLength(2)
    expect(events.some((ev) => ev.type === 'safety_wall')).toBe(false)
  })

  it('支持主动停止 STOP_GENERATION、PAGE_INSPECT 只读字段以及新增图片 URL 刷新空闲计时', async () => {
    const imgUrl = 'https://lh3.googleusercontent.com/rd-gg-dl/fresh-gen-1'
    const dom: { responseEl: HTMLElement | null; stopBtn: HTMLButtonElement | null } = {
      responseEl: null,
      stopBtn: null
    }

    setupPromptDom(() => {
      dom.stopBtn = document.createElement('button')
      dom.stopBtn.setAttribute('data-test-id', 'stop-button')
      dom.stopBtn.addEventListener('click', () => {
        dom.stopBtn?.remove()
      })
      document.body.appendChild(dom.stopBtn)

      dom.responseEl = document.createElement('model-response')
      const body = document.createElement('div')
      body.className = 'markdown'
      body.innerHTML = '<p>正在生成图片</p>'
      dom.responseEl.appendChild(body)
      document.body.appendChild(dom.responseEl)
    })

    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/conv-img-stop'
    })

    const inspectBefore = await bridge.handleContentCommand({ type: 'PAGE_INSPECT' })
    expect(inspectBefore).toMatchObject({
      ok: true,
      pageReady: true,
      isGenerating: false,
      deepResearchAvailable: true,
      modes: ['chat', 'task']
    })
    expect(Array.isArray(inspectBefore.models)).toBe(true)

    const sendPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-img-stop',
      sessionId: 'sess-img-stop',
      payload: { text: 'Draw a cat', idleTimeoutMs: 10_000, totalTimeoutMs: 30_000 }
    })

    await vi.advanceTimersByTimeAsync(120)
    const inspectDuring = await bridge.handleContentCommand({ type: 'PAGE_INSPECT' })
    expect(inspectDuring.isGenerating).toBe(true)

    // At 7s (before 10s idle), add only a generated image (no text change) -> resets idle timer!
    await vi.advanceTimersByTimeAsync(7_000)
    if (dom.responseEl) {
      const img = document.createElement('img')
      img.setAttribute('src', imgUrl)
      dom.responseEl.appendChild(img)
    }
    await vi.advanceTimersByTimeAsync(6_000)
    // Total elapsed since text = 13s > 10s, but only 6s since image -> must NOT have timed out.
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)

    // User triggers STOP_GENERATION -> clicks stop button, confirms stopped, and stream finishes with image URL.
    const stopPromise = bridge.handleContentCommand({
      type: 'STOP_GENERATION',
      sessionId: 'sess-img-stop'
    })
    await vi.advanceTimersByTimeAsync(500)

    const stopRes = await stopPromise
    const sendRes = await sendPromise
    expect(stopRes).toMatchObject({ ok: true, confirmedStopped: true })
    expect(sendRes).toMatchObject({
      ok: true,
      text: '正在生成图片',
      generatedImageUrls: [imgUrl]
    })
  })

  it('三个扩展内容脚本在同一个 vm 上下文中依次执行无顶层声明冲突且导出完整', async () => {
    vi.useRealTimers()
    const [attachmentsSrc, cardsSrc, contentSrc] = await Promise.all([
      readFile(attachmentsPath, 'utf8'),
      readFile(cardsPath, 'utf8'),
      readFile(contentPath, 'utf8')
    ])

    const moduleObj: { exports: Record<string, unknown> } = { exports: {} }
    const sandbox: Record<string, unknown> = {
      console,
      URL,
      Set,
      Map,
      Promise,
      setTimeout,
      clearTimeout,
      Uint8Array,
      TextDecoder,
      atob,
      module: moduleObj,
      exports: moduleObj.exports
    }
    sandbox.globalThis = sandbox

    const ctx = vm.createContext(sandbox)
    expect(() => {
      vm.runInContext(attachmentsSrc, ctx, { filename: 'content-attachments.js' })
      vm.runInContext(cardsSrc, ctx, { filename: 'content-cards.js' })
      vm.runInContext(contentSrc, ctx, { filename: 'content.js' })
    }).not.toThrow()

    expect(sandbox.CocoGeminiWebAttachments).toBeDefined()
    expect(sandbox.CocoGeminiWebCards).toBeDefined()
    expect(typeof moduleObj.exports.handleContentCommand).toBe('function')
    expect(typeof moduleObj.exports.createContentBridge).toBe('function')
  })

  it('P1-1: 无停止按钮时不被 250ms 稳定窗口提前报 STREAM_DONE，继续接收后续正文并由空闲超时兜底标未完成', async () => {
    const dom: { responseBody: HTMLDivElement | null } = { responseBody: null }

    setupPromptDom(() => {
      // Intentionally omit stop button (sawStop === false).
      const responseEl = document.createElement('model-response')
      dom.responseBody = document.createElement('div')
      dom.responseBody.className = 'markdown'
      responseEl.appendChild(dom.responseBody)
      document.body.appendChild(responseEl)
    })

    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/conv-no-stop',
      throttleMs: 80,
      stableWindowMs: 250
    })

    const runPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-no-stop',
      sessionId: 'sess-no-stop',
      payload: {
        text: 'Stream without stop button',
        firstTokenTimeoutMs: 2_000,
        idleTimeoutMs: 1_500,
        totalTimeoutMs: 10_000
      }
    })

    // First chunk at 100ms.
    await vi.advanceTimersByTimeAsync(100)
    if (dom.responseBody) {
      dom.responseBody.innerHTML = '<p>首段正文</p>'
    }
    // Wait 550ms (> 250ms stableWindowMs): must NOT settle as STREAM_DONE.
    await vi.advanceTimersByTimeAsync(550)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(false)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)

    // Continuation arrives at 650ms.
    if (dom.responseBody) {
      dom.responseBody.innerHTML = '<p>首段正文 后续正文</p>'
    }
    await vi.advanceTimersByTimeAsync(120)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(false)

    // No further output -> idleTimeout (1500ms) fires and settles STREAM_INCOMPLETE with full partial text.
    await vi.advanceTimersByTimeAsync(1_600)
    const res = await runPromise
    expect(res).toMatchObject({
      ok: false,
      incomplete: true,
      finishReason: 'idle_timeout',
      errorCode: 'stream_idle_timeout',
      text: '首段正文 后续正文'
    })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(false)
  })

  it('P1-2: 绑定标签页关闭后严禁回退串话到其他会话标签页，且 STOP_GENERATION 返回 confirmedStopped: false', async () => {
    vi.useRealTimers()
    delete require.cache[backgroundPath]
    const bgMod: BackgroundModule = require(backgroundPath)

    let openTabs: BackgroundTab[] = [
      { id: 10, active: true, url: 'https://gemini.google.com/app/session-a' },
      { id: 20, active: false, url: 'https://gemini.google.com/app/session-b' }
    ]
    const sentTabMessages: { tabId: number; msg: Record<string, unknown> }[] = []
    const replies: { type: string; payload: Record<string, unknown>; requestId?: string }[] = []
    const captureReply = (
      type: string,
      payload: Record<string, unknown>,
      requestId?: string
    ): boolean => {
      replies.push({ type, payload, requestId })
      return true
    }

    Reflect.set(globalThis, 'chrome', {
      tabs: {
        query: vi.fn(async () => openTabs),
        sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
          sentTabMessages.push({ tabId, msg })
          return { ok: true, text: `reply-from-${tabId}` }
        })
      }
    })

    // Session A binds to tab 10; Session B (unbound) avoids tab 10 and binds to tab 20.
    await bgMod.handleTabCommand(
      {
        type: 'SEND_PROMPT',
        requestId: 'ws-a-1',
        sessionId: 'sess-a',
        payload: { sessionId: 'sess-a', requestId: 'biz-a-1', text: 'Hi A' }
      },
      captureReply
    )
    await bgMod.handleTabCommand(
      {
        type: 'SEND_PROMPT',
        requestId: 'ws-b-1',
        sessionId: 'sess-b',
        payload: { sessionId: 'sess-b', requestId: 'biz-b-1', text: 'Hi B' }
      },
      captureReply
    )
    expect(sentTabMessages.map((m) => m.tabId)).toEqual([10, 20])

    // Tab 10 closes; only Session B's tab 20 remains open.
    openTabs = [{ id: 20, active: true, url: 'https://gemini.google.com/app/session-b' }]
    sentTabMessages.length = 0
    replies.length = 0

    // Session A STOP_GENERATION must NOT route to tab 20 and must report confirmedStopped: false.
    await bgMod.handleTabCommand(
      {
        type: 'STOP_GENERATION',
        requestId: 'ws-a-stop',
        sessionId: 'sess-a',
        payload: { sessionId: 'sess-a' }
      },
      captureReply
    )
    // Session A SEND_PROMPT must also NOT route to tab 20.
    await bgMod.handleTabCommand(
      {
        type: 'SEND_PROMPT',
        requestId: 'ws-a-2',
        sessionId: 'sess-a',
        payload: { sessionId: 'sess-a', requestId: 'biz-a-2', text: 'Followup A' }
      },
      captureReply
    )

    expect(sentTabMessages).toHaveLength(0)
    expect(replies).toEqual([
      {
        type: 'STOP_GENERATION_RESULT',
        requestId: 'ws-a-stop',
        payload: { ok: false, errorCode: 'no_target_tab', confirmedStopped: false }
      },
      {
        type: 'SEND_PROMPT_RESULT',
        requestId: 'ws-a-2',
        payload: { ok: false, errorCode: 'no_target_tab' }
      }
    ])

    // Direct helper check: single-tab sharing for an unbound session still works.
    expect(
      bgMod.resolveTargetTab({
        geminiTabs: [{ id: 20, active: true }],
        otherBoundTabIds: new Set([20]),
        geminiOnly: true
      })
    ).toEqual({ id: 20, active: true })
  })

  it('P1-3: 首字超时与空闲超时边界前到达的有效输出取消超时结算并继续正常完成', async () => {
    const dom: { stopBtn: HTMLButtonElement | null; responseBody: HTMLDivElement | null } = {
      stopBtn: null,
      responseBody: null
    }

    setupPromptDom(() => {
      dom.stopBtn = document.createElement('button')
      dom.stopBtn.setAttribute('data-test-id', 'stop-button')
      document.body.appendChild(dom.stopBtn)

      const responseEl = document.createElement('model-response')
      dom.responseBody = document.createElement('div')
      dom.responseBody.className = 'markdown'
      responseEl.appendChild(dom.responseBody)
      document.body.appendChild(responseEl)
    })

    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/conv-boundary',
      throttleMs: 80,
      stableWindowMs: 250
    })

    const runPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-boundary',
      sessionId: 'sess-boundary',
      payload: {
        text: 'Boundary timing test',
        firstTokenTimeoutMs: 500,
        idleTimeoutMs: 600,
        totalTimeoutMs: 5_000
      }
    })

    // First token lands at 485ms (inside 80ms throttle window right before 500ms firstTokenTimeout).
    await vi.advanceTimersByTimeAsync(485)
    if (dom.responseBody) {
      dom.responseBody.innerHTML = '<p>首字临界到达</p>'
    }
    // Cross 500ms firstTokenTimeout boundary: must cancel timeout and keep streaming.
    await vi.advanceTimersByTimeAsync(30)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)

    // Next token lands 570ms after 500ms (at t=1070ms, right before 1100ms idleTimeout).
    await vi.advanceTimersByTimeAsync(555)
    if (dom.responseBody) {
      dom.responseBody.innerHTML = '<p>首字临界到达 续写临界到达</p>'
    }
    // Cross 1100ms idleTimeout boundary: must cancel idle timeout and finish cleanly when stop disappears.
    await vi.advanceTimersByTimeAsync(50)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)

    dom.stopBtn?.remove()
    await vi.advanceTimersByTimeAsync(400)

    const res = await runPromise
    expect(res).toMatchObject({
      ok: true,
      text: '首字临界到达 续写临界到达'
    })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)
  })

  it('P1-1: 生成期间绑定标签页中断时 background 返回 unknown_send_result 且引擎冻结会话保留部分输出', async () => {
    vi.useRealTimers()
    delete require.cache[backgroundPath]
    const bgMod: BackgroundModule = require(backgroundPath)

    const replies: {
      type: string
      payload: Record<string, unknown>
      requestId?: string
    }[] = []
    const captureReply = (type: string, payload: Record<string, unknown>, requestId?: string) => {
      replies.push({ type, payload, requestId })
      return true
    }

    Reflect.set(globalThis, 'chrome', {
      tabs: {
        query: vi.fn(async () => [
          { id: 10, active: true, url: 'https://gemini.google.com/app/x' }
        ]),
        sendMessage: vi.fn(async () => {
          throw new Error('Could not establish connection. Receiving end does not exist.')
        })
      }
    })

    await bgMod.handleTabCommand(
      {
        type: 'SEND_PROMPT',
        requestId: 'ws-send-disconnect',
        sessionId: 'sess-disconnect',
        payload: { sessionId: 'sess-disconnect', requestId: 'biz-disconnect-1', text: 'Hello' }
      },
      captureReply
    )
    await bgMod.handleTabCommand(
      {
        type: 'PAGE_INSPECT',
        requestId: 'ws-inspect-disconnect',
        sessionId: 'sess-disconnect',
        payload: { sessionId: 'sess-disconnect' }
      },
      captureReply
    )

    expect(replies).toEqual([
      {
        type: 'SEND_PROMPT_RESULT',
        requestId: 'ws-send-disconnect',
        payload: {
          ok: false,
          errorCode: 'unknown_send_result',
          incomplete: true,
          tabId: 10,
          detail: 'Could not establish connection. Receiving end does not exist.'
        }
      },
      {
        type: 'PAGE_INSPECT_RESULT',
        requestId: 'ws-inspect-disconnect',
        payload: {
          ok: false,
          errorCode: 'dom_mismatch',
          detail: 'Could not establish connection. Receiving end does not exist.'
        }
      }
    ])

    // Engine layer: both unknown_send_result+incomplete and upstream dom_mismatch with partial output
    // must preserve partialText, avoid fabricating finishReason='total_timeout', and freeze the session.
    for (const upstreamCode of ['unknown_send_result', 'dom_mismatch'] as const) {
      const dir = await makeTempDir()
      let clock = 1_700_000_000_000
      const mock = createMockTransport((type, payload) => {
        if (type === 'SEND_PROMPT') {
          mock.emitEvent('STREAM_DELTA', {
            sessionId: payload.sessionId,
            requestId: payload.requestId,
            delta: '已生成前半段内容',
            tabId: 10
          })
          return {
            ok: false,
            errorCode: upstreamCode,
            ...(upstreamCode === 'unknown_send_result' ? { incomplete: true } : {}),
            tabId: 10,
            detail: 'tab closed during generation'
          }
        }
        return { ok: true }
      })

      const engine = new GeminiWebBridgeEngine({
        userDataDir: dir,
        now: () => clock,
        transport: mock.transport
      })
      await engine.acceptConsent()

      const res = await engine.sendMessage({
        sessionId: `sess-${upstreamCode}`,
        text: 'Generate long answer'
      })
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.error.code).toBe('unknown_send_result')
        expect(res.incomplete).toBe(true)
        expect(res.finishReason).toBeUndefined()
        expect(res.partialText).toBe('已生成前半段内容')
      }

      const status = await engine.getStatus()
      expect(status.circuitTripped).toBe(false)

      clock += 5_000
      const retry = await engine.sendMessage({
        sessionId: `sess-${upstreamCode}`,
        text: 'Should be blocked'
      })
      expect(retry.ok).toBe(false)
      if (!retry.ok) {
        expect(retry.error.code).toBe('unknown_send_result')
      }
      expect(mock.sentCalls.filter((c) => c.type === 'SEND_PROMPT')).toHaveLength(1)
    }
  })

  it('P1-2: 请求结束后携带旧 requestId 的迟到 INTERACTIVE_CARDS 与 SAFETY_WALL 在双层均被静默丢弃', async () => {
    vi.useRealTimers()
    delete require.cache[backgroundPath]
    const bgMod: BackgroundModule = require(backgroundPath)

    // Background router layer: ended requestId drops late INTERACTIVE_CARDS / SAFETY_WALL,
    // while standalone events without an ended requestId continue to pass.
    const router = bgMod.createTabStreamRouter()
    router.beginStream({ tabId: 10, sessionId: 's1', requestId: 'req-ended-1' })
    router.endStream('req-ended-1')
    expect(
      router.shouldForwardEvent(
        'INTERACTIVE_CARDS',
        { sessionId: 's1', requestId: 'req-ended-1', cards: [] },
        10
      )
    ).toBe(false)
    expect(
      router.shouldForwardEvent(
        'SAFETY_WALL',
        { sessionId: 's1', requestId: 'req-ended-1', code: 'browser_rejected' },
        10
      )
    ).toBe(false)
    expect(router.shouldForwardEvent('SAFETY_WALL', { sessionId: 's1', code: 'captcha' }, 10)).toBe(
      true
    )
    expect(
      router.shouldForwardEvent(
        'INTERACTIVE_CARDS',
        { sessionId: 's1', requestId: 'req-fresh', cards: [] },
        10
      )
    ).toBe(true)

    // Engine layer: late INTERACTIVE_CARDS and SAFETY_WALL (including browser_rejected) for an ended request
    // must not emit events, trip circuit, or disconnect transport.
    const dir = await makeTempDir()
    const closeSpy = vi.fn(async () => undefined)
    const engineEvents: GeminiWebEngineEvent[] = []
    const mock = createMockTransport((type, payload) => {
      if (type === 'SEND_PROMPT') {
        mock.emitEvent('STREAM_DONE', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          text: '正常完成回复',
          tabId: 10
        })
        return { ok: true, text: '正常完成回复' }
      }
      return { ok: true }
    })
    mock.transport.close = closeSpy

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => 1_700_000_000_000,
      transport: mock.transport
    })
    engine.subscribe((ev) => engineEvents.push(ev))
    await engine.acceptConsent()

    const sent = await engine.sendMessage({
      sessionId: 'sess-late-events',
      requestId: 'req-finished-1',
      text: 'Hello'
    })
    expect(sent.ok).toBe(true)

    mock.emitEvent('INTERACTIVE_CARDS', {
      sessionId: 'sess-late-events',
      requestId: 'req-finished-1',
      cards: [
        {
          cardId: 'card-late-1',
          sessionId: 'sess-late-events',
          kind: 'single_approval',
          title: 'Late Card',
          actions: [{ actionId: 'act-1', label: 'Confirm' }],
          hasCustomInput: false
        }
      ]
    })
    mock.emitEvent('SAFETY_WALL', {
      sessionId: 'sess-late-events',
      requestId: 'req-finished-1',
      code: 'browser_rejected',
      detail: 'late stale wall'
    })
    await Promise.resolve()

    expect(engineEvents.some((ev) => ev.type === 'interactive_cards')).toBe(false)
    expect(engineEvents.some((ev) => ev.type === 'safety_wall')).toBe(false)
    expect(closeSpy).not.toHaveBeenCalled()
    expect((await engine.getStatus()).circuitTripped).toBe(false)
  })
})
