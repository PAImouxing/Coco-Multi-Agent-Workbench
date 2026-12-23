// @vitest-environment happy-dom
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleGeminiImageRequest } from './gemini-image-protocol'
import {
  GeminiWebBridgeEngine,
  type GeminiWebEngineEvent,
  type GeminiWebEngineTransport,
  type GeminiWebWindowControl
} from './web-engine'
import { selectWebModel } from './web-engine-controls'
import { GeminiWebStateStore } from './web-store'
import type { GeminiWebEnvelope } from './ws-protocol'

type RuntimeEvent = { type: string; payload: Record<string, unknown> }
type ContentBridge = {
  handleContentCommand: (msg: Record<string, unknown>) => Promise<Record<string, unknown>>
}
type ContentModule = {
  createContentBridge: (options?: Record<string, unknown>) => ContentBridge
}
type TabStreamRouter = {
  bindSessionTab: (sessionId: string, tabId: number) => void
  beginStream: (params: { tabId: number; sessionId: string; requestId: string }) => void
  endStream: (requestId?: string) => void
  shouldForwardEvent: (
    eventType: string,
    payload: Record<string, unknown>,
    senderTabId?: number
  ) => boolean
}
type BackgroundTab = { id: number; active?: boolean; url?: string }
type BackgroundModule = {
  createTabStreamRouter: () => TabStreamRouter
  handleTabCommand: (
    msg: Record<string, unknown>,
    sendReply?: (type: string, payload: Record<string, unknown>, requestId?: string) => boolean
  ) => Promise<void>
}
type RequestHandler = (
  type: string,
  payload: Record<string, unknown>
) => Promise<Record<string, unknown>> | Record<string, unknown>

const PNG_SAMPLE = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
])
const WEBP_SAMPLE = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x12, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
  0x06, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06
])

const require = createRequire(import.meta.url)
const extDir = resolve(process.cwd(), 'resources/gemini-web/extension')
const domPath = resolve(extDir, 'content-dom.js')
const attachmentsPath = resolve(extDir, 'content-attachments.js')
const cardsPath = resolve(extDir, 'content-cards.js')
const contentPath = resolve(extDir, 'content.js')
const backgroundPath = resolve(extDir, 'background.js')
const createdDirs: string[] = []

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-web-matrix-'))
  createdDirs.push(dir)
  return dir
}

function expectErrorCode(
  res: { ok: boolean; error?: { code: string } },
  expectedCode: string
): void {
  expect(res.ok).toBe(false)
  expect(res.error?.code).toBe(expectedCode)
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

const makeInteractiveCard = (cardId: string, sessionId: string): Record<string, unknown> => ({
  cardId,
  sessionId,
  kind: 'single_approval',
  title: `Approval ${cardId}`,
  actions: [{ actionId: 'confirm', label: 'Confirm' }],
  hasCustomInput: false
})

function loadContentModule(): ContentModule {
  require(domPath)
  require(attachmentsPath)
  require(cardsPath)
  delete require.cache[contentPath]
  const mod: ContentModule = require(contentPath)
  return mod
}

function loadBackgroundModule(): BackgroundModule {
  delete require.cache[backgroundPath]
  const mod: BackgroundModule = require(backgroundPath)
  return mod
}

function setupPromptDom(onSendClick?: () => void): void {
  document.body.innerHTML = `
    <div contenteditable="true" role="textbox"></div>
    <button data-test-id="send-button" aria-label="Send">Send</button>
    <div data-test-id="model-list">
      <button data-model-id="2.5-flash" aria-selected="true">Gemini 2.5 Flash</button>
      <button data-model-id="2.5-pro" aria-selected="false">Gemini 2.5 Pro</button>
    </div>
    <div data-test-id="mode-switcher">
      <button data-mode="chat" aria-selected="true">Chat</button>
      <button data-mode="task" aria-selected="false">Task</button>
    </div>
    <button data-test-id="deep-research-toggle" aria-pressed="false">Deep Research</button>
  `
  const sendBtn = document.querySelector<HTMLButtonElement>('[data-test-id="send-button"]')
  if (sendBtn && onSendClick) {
    sendBtn.addEventListener('click', onSendClick)
  }
}

function setupStreamingDom(initial?: { html?: string; thought?: string }): {
  stopBtn: HTMLButtonElement | null
  responseBody: HTMLDivElement | null
} {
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
    if (initial?.thought) {
      const thoughtEl = document.createElement('div')
      thoughtEl.setAttribute('data-test-id', 'thought-summary')
      thoughtEl.textContent = initial.thought
      responseEl.appendChild(thoughtEl)
    }
    dom.responseBody = document.createElement('div')
    dom.responseBody.className = 'markdown'
    if (initial?.html) {
      dom.responseBody.innerHTML = initial.html
    }
    responseEl.appendChild(dom.responseBody)
    document.body.appendChild(responseEl)
  })
  return dom
}

function wireSelectableControls(): void {
  for (const selector of ['button[data-model-id]', 'button[data-mode]']) {
    const buttons = Array.from(document.querySelectorAll(selector))
    for (const btn of buttons) {
      btn.addEventListener('click', () => {
        for (const item of buttons) {
          item.setAttribute('aria-selected', item === btn ? 'true' : 'false')
        }
      })
    }
  }
}

function createRealBridge(
  contentMod: ContentModule,
  url: string,
  extra?: Record<string, unknown>
): ContentBridge {
  return contentMod.createContentBridge({
    document,
    getUrl: () => url,
    domApi: require(domPath),
    attachmentsApi: require(attachmentsPath),
    cardsApi: require(cardsPath),
    sendMessage: () => undefined,
    ...extra
  })
}

function createMockTransport(handler: RequestHandler): {
  transport: GeminiWebEngineTransport
  emitEvent: (type: string, payload: Record<string, unknown>) => void
  setConnected: (next: boolean) => void
  sentCalls: { type: string; payload: Record<string, unknown>; timeoutMs?: number }[]
  sendPromptCount: () => number
  closeSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
} {
  let connected = true
  let seq = 0
  const listeners = new Set<(env: GeminiWebEnvelope) => void>()
  const sentCalls: { type: string; payload: Record<string, unknown>; timeoutMs?: number }[] = []
  const closeSpy = vi.fn<() => Promise<void>>(async () => {
    connected = false
  })

  const transport: GeminiWebEngineTransport = {
    isConnected: () => connected,
    close: closeSpy,
    subscribeEvent: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    sendRequest: async (type, payload = {}, timeoutMs) => {
      sentCalls.push({ type, payload, timeoutMs })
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
    sendPromptCount: () => sentCalls.filter((c) => c.type === 'SEND_PROMPT').length,
    closeSpy,
    setConnected: (next) => {
      connected = next
    },
    emitEvent: (type, payload) => {
      const env: GeminiWebEnvelope = {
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

function createMockWindowHelper(): {
  windowHelper: GeminiWebWindowControl
  showSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
  hideSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
} {
  const showSpy = vi.fn<() => Promise<void>>(async () => undefined)
  const hideSpy = vi.fn<() => Promise<void>>(async () => undefined)
  return { windowHelper: { show: showSpy, hide: hideSpy }, showSpy, hideSpy }
}

async function createConsentedEngine(opts: {
  transport: GeminiWebEngineTransport
  now: () => number
  store?: GeminiWebStateStore
  windowHelper?: GeminiWebWindowControl
  userDataDir?: string
}): Promise<{ engine: GeminiWebBridgeEngine; dir: string }> {
  const dir = opts.userDataDir ?? (await makeTempDir())
  const engine = new GeminiWebBridgeEngine({
    userDataDir: dir,
    store: opts.store,
    now: opts.now,
    transport: opts.transport,
    windowHelper: opts.windowHelper
  })
  await engine.acceptConsent()
  return { engine, dir }
}

const bgSendMsg = (
  requestId: string,
  sessionId: string,
  bizRequestId: string,
  text: string
): Record<string, unknown> => ({
  type: 'SEND_PROMPT',
  requestId,
  sessionId,
  payload: { sessionId, requestId: bizRequestId, text }
})

describe('GW-C Gemini Web Bridge 9-item offline regression matrix', () => {
  let capturedEvents: RuntimeEvent[] = []
  let contentMod: ContentModule

  beforeEach(() => {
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
        onMessage: { addListener: vi.fn() }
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

  it('1. 首字 >30s：首字延迟 35s（默认 45s 窗口内）收到首段正文并完整完成，不误判超时', async () => {
    vi.useFakeTimers()
    const dom = setupStreamingDom()
    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/matrix-first-token'
    })
    const sendPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-matrix-ft-35s',
      sessionId: 'sess-matrix-ft',
      payload: { text: 'Deep reasoning first-token >30s test' }
    })

    // 35s (>30s) falls inside default 45s first-token window: must not time out.
    await vi.advanceTimersByTimeAsync(35_000)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)

    if (dom.responseBody) {
      dom.responseBody.innerHTML = '<p>第 35 秒到达首段正文并完整结束</p>'
    }
    await vi.advanceTimersByTimeAsync(120)
    dom.stopBtn?.remove()
    await vi.advanceTimersByTimeAsync(400)

    expect(await sendPromise).toMatchObject({ ok: true, text: '第 35 秒到达首段正文并完整结束' })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)
  })

  it('2. 持续输出 90s：周期增量刷新 35s 空闲计时，逐段校验 STREAM_DELTA 并完整收尾无误超时', async () => {
    vi.useFakeTimers()
    const dom = setupStreamingDom()
    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/matrix-stream-90s'
    })
    const runPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-matrix-90s',
      sessionId: 'sess-matrix-90s',
      payload: { text: 'Stream continuously for 90 seconds' }
    })

    // Emit deltas at 10s, 30s, 50s, 70s, 90s (20s interval < 35s idle timeout, total 90s < 180s).
    let accumulated = ''
    let prevLen = 0
    await vi.advanceTimersByTimeAsync(10_000)
    for (let i = 1; i <= 5; i += 1) {
      accumulated += `段${i} `
      if (dom.responseBody) {
        dom.responseBody.innerHTML = `<p>${accumulated.trim()}</p>`
      }
      await vi.advanceTimersByTimeAsync(i < 5 ? 20_000 : 120)

      const deltas = capturedEvents.filter((ev) => ev.type === 'STREAM_DELTA')
      expect(deltas).toHaveLength(i)
      expect(deltas.every((ev) => ev.payload.requestId === 'req-matrix-90s')).toBe(true)
      const combined = deltas.map((ev) => String(ev.payload.delta ?? '')).join('')
      expect(combined).toBe(accumulated.trim())
      expect(combined.length).toBeGreaterThan(prevLen)
      prevLen = combined.length
    }

    dom.stopBtn?.remove()
    await vi.advanceTimersByTimeAsync(400)

    expect(await runPromise).toMatchObject({ ok: true, text: '段1 段2 段3 段4 段5' })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(false)
  })

  it('3. 停顿断流：输出部分正文后停顿超 35s 触发空闲超时，保留已收正文、标未完成并冻结会话阻止自动重发', async () => {
    vi.useFakeTimers()
    setupStreamingDom({ html: '<p>已输出的前半段正文内容</p>', thought: '阶段性推理摘要' })
    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/matrix-idle-stall'
    })
    const contentPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-matrix-stall',
      sessionId: 'sess-matrix-stall',
      payload: { text: 'Stall mid-stream', idleTimeoutMs: 35_000, totalTimeoutMs: 120_000 }
    })

    await vi.advanceTimersByTimeAsync(35_250)
    const contentRes = await contentPromise
    expect(contentRes).toMatchObject({
      ok: false,
      incomplete: true,
      finishReason: 'idle_timeout',
      errorCode: 'stream_idle_timeout',
      text: '已输出的前半段正文内容',
      thoughtSummary: '阶段性推理摘要'
    })
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_INCOMPLETE')).toBe(true)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_DONE')).toBe(false)

    vi.useRealTimers()
    let clock = 2_000_000
    const engineEvents: GeminiWebEngineEvent[] = []
    const mock = createMockTransport((type, payload) => {
      if (type === 'SEND_PROMPT') {
        mock.emitEvent('STREAM_DELTA', {
          requestId: payload.requestId,
          sessionId: payload.sessionId,
          delta: '已输出的前半段正文内容',
          thoughtSummary: '阶段性推理摘要',
          tabId: 1
        })
        mock.emitEvent('STREAM_INCOMPLETE', {
          requestId: payload.requestId,
          sessionId: payload.sessionId,
          finishReason: 'idle_timeout',
          errorCode: 'stream_idle_timeout',
          incomplete: true,
          text: '已输出的前半段正文内容',
          thoughtSummary: '阶段性推理摘要',
          tabId: 1
        })
        return contentRes
      }
      return { ok: true }
    })

    const { engine } = await createConsentedEngine({ transport: mock.transport, now: () => clock })
    engine.subscribe((ev) => engineEvents.push(ev))

    const first = await engine.sendMessage({
      sessionId: 'sess-matrix-stall',
      text: 'Stall mid-stream'
    })
    expect(first.ok).toBe(false)
    if (!first.ok) {
      expect(first.error.code).toBe('stream_idle_timeout')
      expect(first.incomplete).toBe(true)
      expect(first.finishReason).toBe('idle_timeout')
      expect(first.partialText).toBe('已输出的前半段正文内容')
      expect(first.thoughtSummary).toBe('阶段性推理摘要')
    }
    expect(engineEvents.some((ev) => ev.type === 'stream_incomplete')).toBe(true)
    expect(engineEvents.some((ev) => ev.type === 'stream_done')).toBe(false)

    clock += 5_000
    expectErrorCode(
      await engine.sendMessage({ sessionId: 'sess-matrix-stall', text: 'Auto resend blocked' }),
      'unknown_send_result'
    )
    expect(mock.sendPromptCount()).toBe(1)
  })

  it('4. Stop：真实 content.js 点击停止并自然结算释放单飞锁；绑定标签页失联时由 background 回传并返回 confirmedStopped=false 中文提示', async () => {
    let sendCount = 0
    const stopClickSpy = vi.fn()
    let sendStarted!: () => void
    const sendStartedReady = new Promise<void>((resolveReady) => {
      sendStarted = resolveReady
    })

    setupPromptDom(() => {
      sendCount += 1
      const stopBtn = document.createElement('button')
      stopBtn.setAttribute('data-test-id', 'stop-button')
      stopBtn.addEventListener('click', () => {
        stopClickSpy()
        stopBtn.remove()
      })
      document.body.appendChild(stopBtn)
      const responseEl = document.createElement('model-response')
      const body = document.createElement('div')
      body.className = 'markdown'
      body.innerHTML = sendCount === 1 ? '<p>生成中正文</p>' : '<p>锁释放后新会话回复</p>'
      responseEl.appendChild(body)
      document.body.appendChild(responseEl)
      if (sendCount === 1) {
        sendStarted()
      } else {
        setTimeout(() => stopBtn.remove(), 30)
      }
    })

    let currentUrl = 'https://gemini.google.com/app'
    const bridge = contentMod.createContentBridge({
      getUrl: () => currentUrl,
      throttleMs: 20,
      stableWindowMs: 40
    })
    let clock = 3_000_000
    // Route both SEND_PROMPT and STOP_GENERATION to the same real content.js bridge.
    const mock = createMockTransport((type, payload) => {
      if (type === 'NEW_CONVERSATION') {
        currentUrl = 'https://gemini.google.com/app'
      }
      return bridge.handleContentCommand({
        type,
        requestId: typeof payload.requestId === 'string' ? payload.requestId : undefined,
        sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : undefined,
        payload
      })
    })
    const { engine } = await createConsentedEngine({ transport: mock.transport, now: () => clock })

    const inFlightPromise = engine.sendMessage({
      sessionId: 'sess-stop-active',
      text: 'Generate long answer'
    })
    await sendStartedReady

    expectErrorCode(
      await engine.sendMessage({ sessionId: 'sess-stop-other', text: 'Concurrent blocked' }),
      'single_flight_busy'
    )

    expect(await engine.stopGeneration('sess-stop-active')).toEqual({
      ok: true,
      confirmedStopped: true
    })
    expect(stopClickSpy).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[data-test-id="stop-button"]')).toBeNull()

    expect(await inFlightPromise).toMatchObject({ ok: true, text: '生成中正文' })
    const statusAfterStop = await engine.getStatus()
    expect(statusAfterStop.inFlight).toBe(false)
    expect(statusAfterStop.state.activeWal).toBeNull()

    clock += 3_000
    currentUrl = 'https://gemini.google.com/app'
    expect(
      await engine.sendMessage({ sessionId: 'sess-stop-other', text: 'Post-stop follow-up' })
    ).toMatchObject({ ok: true, text: '锁释放后新会话回复' })

    // Bound tab lost -> assert real background.js emits STOP_GENERATION_RESULT(no_target_tab) without prefilled fallback.
    const bgMod = loadBackgroundModule()
    let openTabs: BackgroundTab[] = [
      { id: 11, active: true, url: 'https://gemini.google.com/app/lost-tab' }
    ]
    Reflect.set(globalThis, 'chrome', {
      tabs: {
        query: vi.fn(async () => openTabs),
        sendMessage: vi.fn(async () => ({ ok: true, text: 'ok' }))
      }
    })
    await bgMod.handleTabCommand(bgSendMsg('ws-bind-11', 'sess-lost', 'biz-bind-11', 'Bind tab 11'))
    openTabs = []

    const bgReplyBox: { reply: { type: string; payload: Record<string, unknown> } | null } = {
      reply: null
    }
    const lostMock = createMockTransport(async (type, payload) => {
      await bgMod.handleTabCommand(
        { type, requestId: 'ws-stop-lost', sessionId: String(payload.sessionId), payload },
        (replyType, replyPayload) => {
          bgReplyBox.reply = { type: replyType, payload: replyPayload }
          return true
        }
      )
      if (!bgReplyBox.reply) {
        throw new Error('background.js did not send STOP_GENERATION_RESULT')
      }
      return bgReplyBox.reply.payload
    })
    const lostEngine = new GeminiWebBridgeEngine({
      userDataDir: await makeTempDir(),
      now: () => clock,
      transport: lostMock.transport
    })
    const lostStop = await lostEngine.stopGeneration('sess-lost')
    expect(bgReplyBox.reply).toEqual({
      type: 'STOP_GENERATION_RESULT',
      payload: { ok: false, errorCode: 'no_target_tab', confirmedStopped: false }
    })
    expect(lostStop.ok).toBe(false)
    if (!lostStop.ok) {
      expect(lostStop.confirmedStopped).toBe(false)
      expect(lostStop.error.code).toBe('stop_unconfirmed')
      expect(lostStop.error.message).toContain('未能确认停止生成')
      expect(lostStop.error.actionHint).toContain('隔离窗口')
    }
  })

  it('5. 迟到事件：空闲期与新回合活跃期到达的旧 requestId 全 4 类事件在双层被丢弃且不污染新回合', async () => {
    const bgMod = loadBackgroundModule()
    const router = bgMod.createTabStreamRouter()
    router.beginStream({ tabId: 10, sessionId: 'sess-late', requestId: 'req-old-1' })
    router.endStream('req-old-1')

    const makeStaleBatch = (tag: string): [string, Record<string, unknown>][] => [
      ['STREAM_DELTA', { sessionId: 'sess-late', requestId: 'req-old-1', delta: `stale-${tag}` }],
      ['STREAM_DONE', { sessionId: 'sess-late', requestId: 'req-old-1', text: `stale-${tag}` }],
      [
        'INTERACTIVE_CARDS',
        {
          sessionId: 'sess-late',
          requestId: 'req-old-1',
          cards: [makeInteractiveCard(`card-old-${tag}`, 'sess-late')]
        }
      ],
      ['SAFETY_WALL', { sessionId: 'sess-late', requestId: 'req-old-1', code: 'browser_rejected' }]
    ]

    for (const [evType, evPayload] of makeStaleBatch('bg-idle')) {
      expect(router.shouldForwardEvent(evType, evPayload, 10)).toBe(false)
    }
    router.beginStream({ tabId: 10, sessionId: 'sess-late', requestId: 'req-new-2' })
    for (const [evType, evPayload] of makeStaleBatch('bg-active')) {
      expect(router.shouldForwardEvent(evType, evPayload, 10)).toBe(false)
    }
    expect(
      router.shouldForwardEvent(
        'STREAM_DELTA',
        { sessionId: 'sess-late', requestId: 'req-new-2', delta: 'fresh' },
        10
      )
    ).toBe(true)
    expect(
      router.shouldForwardEvent(
        'INTERACTIVE_CARDS',
        {
          sessionId: 'sess-late',
          requestId: 'req-new-2',
          cards: [makeInteractiveCard('card-new-bg', 'sess-late')]
        },
        10
      )
    ).toBe(true)

    let clock = 4_000_000
    const engineEvents: GeminiWebEngineEvent[] = []
    const mock = createMockTransport((type, payload) => {
      if (type === 'SEND_PROMPT' && payload.requestId === 'req-old-1') {
        mock.emitEvent('STREAM_DONE', {
          sessionId: payload.sessionId,
          requestId: 'req-old-1',
          text: '第一回合回复',
          tabId: 10
        })
        return { ok: true, text: '第一回合回复' }
      }
      if (type === 'SEND_PROMPT' && payload.requestId === 'req-new-2') {
        for (const [evType, evPayload] of makeStaleBatch('active')) {
          mock.emitEvent(evType, { ...evPayload, tabId: 10 })
        }
        mock.emitEvent('STREAM_DELTA', {
          sessionId: payload.sessionId,
          requestId: 'req-new-2',
          delta: '第二回合干净回复',
          tabId: 10
        })
        mock.emitEvent('INTERACTIVE_CARDS', {
          sessionId: payload.sessionId,
          requestId: 'req-new-2',
          cards: [makeInteractiveCard('card-new-2', 'sess-late')],
          tabId: 10
        })
        mock.emitEvent('STREAM_DONE', {
          sessionId: payload.sessionId,
          requestId: 'req-new-2',
          text: '第二回合干净回复',
          tabId: 10
        })
        return { ok: true, text: '第二回合干净回复' }
      }
      return { ok: true }
    })
    const { engine } = await createConsentedEngine({ transport: mock.transport, now: () => clock })
    engine.subscribe((ev) => engineEvents.push(ev))

    expect(
      (
        await engine.sendMessage({
          sessionId: 'sess-late',
          requestId: 'req-old-1',
          text: 'Turn 1'
        })
      ).ok
    ).toBe(true)

    // Idle phase between turn 1 and turn 2: inject all 4 stale req-old-1 events.
    for (const [evType, evPayload] of makeStaleBatch('idle')) {
      mock.emitEvent(evType, { ...evPayload, tabId: 10 })
    }
    await Promise.resolve()
    expect(engineEvents.filter((ev) => ev.type === 'stream_done')).toHaveLength(1)
    expect(engineEvents.some((ev) => ev.type === 'interactive_cards')).toBe(false)
    expect(engineEvents.some((ev) => ev.type === 'safety_wall')).toBe(false)
    expect(mock.closeSpy).not.toHaveBeenCalled()
    expect((await engine.getStatus()).circuitTripped).toBe(false)

    clock += 3_000
    expect(
      await engine.sendMessage({ sessionId: 'sess-late', requestId: 'req-new-2', text: 'Turn 2' })
    ).toMatchObject({ ok: true, text: '第二回合干净回复' })

    const doneEvents = engineEvents.filter((ev) => ev.type === 'stream_done')
    expect(
      doneEvents.map((ev) => (ev.type === 'stream_done' ? [ev.requestId, ev.fullText] : []))
    ).toEqual([
      ['req-old-1', '第一回合回复'],
      ['req-new-2', '第二回合干净回复']
    ])
    const deltaEvents = engineEvents.filter((ev) => ev.type === 'stream_delta')
    expect(deltaEvents).toHaveLength(1)
    if (deltaEvents[0]?.type === 'stream_delta') {
      expect(deltaEvents[0].requestId).toBe('req-new-2')
      expect(deltaEvents[0].delta).toBe('第二回合干净回复')
    }
    const cardEvents = engineEvents.filter((ev) => ev.type === 'interactive_cards')
    expect(cardEvents).toHaveLength(1)
    if (cardEvents[0]?.type === 'interactive_cards') {
      expect(cardEvents[0].requestId).toBe('req-new-2')
      expect(cardEvents[0].cards.map((c) => c.cardId)).toEqual(['card-new-2'])
    }
    expect(engineEvents.some((ev) => ev.type === 'safety_wall')).toBe(false)
    expect(mock.closeSpy).not.toHaveBeenCalled()
    expect((await engine.getStatus()).circuitTripped).toBe(false)
  })

  it('6. 多标签页：会话 A(tab 1) 与会话 B(tab 2) 严格隔离，tab 1 异常关闭后严禁回退串话到 tab 2', async () => {
    const bgMod = loadBackgroundModule()
    let openTabs: BackgroundTab[] = [
      { id: 1, active: true, url: 'https://gemini.google.com/app/session-a' },
      { id: 2, active: false, url: 'https://gemini.google.com/app/session-b' }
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
          return { ok: true, text: `reply-from-tab-${tabId}` }
        })
      }
    })

    await bgMod.handleTabCommand(bgSendMsg('ws-a-1', 'sess-a', 'biz-a-1', 'Prompt A'), captureReply)
    await bgMod.handleTabCommand(bgSendMsg('ws-b-1', 'sess-b', 'biz-b-1', 'Prompt B'), captureReply)
    expect(sentTabMessages.map((m) => m.tabId)).toEqual([1, 2])

    const router = bgMod.createTabStreamRouter()
    router.bindSessionTab('sess-a', 1)
    router.bindSessionTab('sess-b', 2)
    router.beginStream({ tabId: 1, sessionId: 'sess-a', requestId: 'biz-a-1' })
    expect(
      router.shouldForwardEvent(
        'STREAM_DELTA',
        { sessionId: 'sess-a', requestId: 'biz-a-1', delta: 'from tab 2' },
        2
      )
    ).toBe(false)
    expect(
      router.shouldForwardEvent(
        'STREAM_DELTA',
        { sessionId: 'sess-a', requestId: 'biz-a-1', delta: 'from tab 1' },
        1
      )
    ).toBe(true)

    openTabs = [{ id: 2, active: true, url: 'https://gemini.google.com/app/session-b' }]
    sentTabMessages.length = 0
    replies.length = 0

    await bgMod.handleTabCommand(
      bgSendMsg('ws-a-2', 'sess-a', 'biz-a-2', 'Followup A'),
      captureReply
    )
    await bgMod.handleTabCommand(
      {
        type: 'STOP_GENERATION',
        requestId: 'ws-a-stop',
        sessionId: 'sess-a',
        payload: { sessionId: 'sess-a' }
      },
      captureReply
    )
    expect(sentTabMessages).toHaveLength(0)
    expect(replies).toEqual([
      {
        type: 'SEND_PROMPT_RESULT',
        requestId: 'ws-a-2',
        payload: { ok: false, errorCode: 'no_target_tab' }
      },
      {
        type: 'STOP_GENERATION_RESULT',
        requestId: 'ws-a-stop',
        payload: { ok: false, errorCode: 'no_target_tab', confirmedStopped: false }
      }
    ])

    await bgMod.handleTabCommand(
      bgSendMsg('ws-b-2', 'sess-b', 'biz-b-2', 'Followup B'),
      captureReply
    )
    expect(sentTabMessages.map((m) => m.tabId)).toEqual([2])
  })

  it('7. 模型失配：真实 content.js 探测到模型/模式与期望失配时返回结构化中文原因，禁止静默降级，且恢复校验拒绝解除熔断与自动藏窗', async () => {
    setupPromptDom()
    wireSelectableControls()
    const bridge = createRealBridge(
      contentMod,
      'https://gemini.google.com/app/matrix-model-mismatch',
      { controlReadbackDelayMs: 0 }
    )

    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    const win = createMockWindowHelper()
    const mock = createMockTransport(async (type, payload) =>
      type === 'CHECK_RECOVERY'
        ? { ok: true, status: 'ready' }
        : bridge.handleContentCommand({ type, payload })
    )
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      store,
      transport: mock.transport,
      windowHelper: win.windowHelper,
      now: () => 5_000_000
    })
    await engine.acceptConsent()

    const healthMismatch = await engine.runHealthCheck({
      forceRefresh: true,
      expectedModel: '2.5-pro',
      expectedMode: 'task'
    })
    expect(healthMismatch.ok).toBe(true)
    if (healthMismatch.ok) {
      expect(healthMismatch.verified).toBe(false)
      expect(healthMismatch.modelMatched).toBe(false)
      expect(healthMismatch.modeMatched).toBe(false)
      expect(healthMismatch.mismatchReason).toContain('当前模型')
      expect(healthMismatch.mismatchReason).toContain('不一致')
      expect(healthMismatch.mismatchReason).toContain('当前模式')
    }

    const readbackMock = createMockTransport(() => ({
      ok: true,
      selectedModel: 'Gemini 2.5 Flash',
      selectedModelId: '2.5-flash'
    }))
    const failedSwitch = await selectWebModel(readbackMock.transport, { model: '2.5-pro' })
    expect(failedSwitch.ok).toBe(false)
    if (!failedSwitch.ok) {
      expect(failedSwitch.error.code).toBe('model_switch_failed')
      expect(failedSwitch.error.message).toContain('回读状态与目标不一致')
    }

    expect((await engine.selectModel({ model: '2.5-pro' })).ok).toBe(true)
    expect((await engine.setMode('task')).ok).toBe(true)
    await store.tripCircuit('captcha', '需人工验证', 5_000_500)

    document.querySelector<HTMLButtonElement>('button[data-model-id="2.5-flash"]')?.click()
    const recoveryMismatch = await engine.checkRecoveryAndAutoHide()
    expect(recoveryMismatch.ok).toBe(false)
    if (!recoveryMismatch.ok) {
      expect(recoveryMismatch.error.code).toBe('model_mismatch')
      expect(recoveryMismatch.error.message).toContain('不一致')
    }
    expect((await store.load()).circuit.tripped).toBe(true)
    expect(win.hideSpy).not.toHaveBeenCalled()
  })

  it('8. 恢复不重发：传输层断连异常与 WAL 冷启动恢复均冻结未完成会话绝不自动重发，仅页面就绪且控件匹配时解除熔断并藏回', async () => {
    const dir = await makeTempDir()
    const store = new GeminiWebStateStore({ userDataDir: dir })
    let clock = 6_000_000
    let recoveryPayload: Record<string, unknown> = {
      status: 'blocked',
      wallCode: 'captcha',
      detail: 'captcha visible'
    }
    let inspectPayload: Record<string, unknown> = {
      ok: true,
      pageReady: false,
      models: [{ id: '2.5-pro', label: 'Gemini 2.5 Pro' }],
      modes: ['chat', 'task'],
      currentModel: 'Gemini 2.5 Pro',
      currentMode: 'chat'
    }

    const mock = createMockTransport((type, payload) => {
      if (type === 'SELECT_MODEL') {
        return { ok: true, selectedModel: 'Gemini 2.5 Pro', selectedModelId: '2.5-pro' }
      }
      if (type === 'SEND_PROMPT') {
        if (payload.sessionId === 'sess-frozen') {
          mock.emitEvent('STREAM_DELTA', {
            sessionId: payload.sessionId,
            requestId: payload.requestId,
            delta: '断连前部分回复',
            tabId: 1
          })
          // Real transport disconnect: flip connected=false and reject Promise into web-stream catch path.
          mock.setConnected(false)
          return Promise.reject(new Error('ws disconnected mid-turn'))
        }
        return { ok: true, text: '新会话正常发送成功' }
      }
      if (type === 'CHECK_RECOVERY') {
        return recoveryPayload
      }
      if (type === 'PAGE_INSPECT') {
        return inspectPayload
      }
      return { ok: true }
    })
    const win = createMockWindowHelper()
    const { engine } = await createConsentedEngine({
      userDataDir: dir,
      store,
      now: () => clock,
      transport: mock.transport,
      windowHelper: win.windowHelper
    })
    expect((await engine.selectModel({ model: '2.5-pro' })).ok).toBe(true)

    const incomplete = await engine.sendMessage({
      sessionId: 'sess-frozen',
      text: 'Do not auto resend me'
    })
    expect(incomplete.ok).toBe(false)
    if (!incomplete.ok) {
      expect(incomplete.error.code).toBe('unknown_send_result')
      expect(incomplete.partialText).toBe('断连前部分回复')
    }
    expect((await store.load()).unknownSendSessions['sess-frozen']).toBeDefined()
    expect(mock.sendPromptCount()).toBe(1)

    mock.setConnected(true)
    mock.emitEvent('SAFETY_WALL', { code: 'captcha', detail: 'verify human' })
    await vi.waitFor(async () => {
      expect((await engine.getStatus()).circuitTripped).toBe(true)
    })

    expect(await engine.checkRecoveryAndAutoHide()).toMatchObject({
      ok: true,
      status: 'blocked',
      autoHidden: false
    })
    recoveryPayload = { status: 'ready' }
    expect(await engine.checkRecoveryAndAutoHide()).toMatchObject({
      ok: true,
      status: 'blocked',
      autoHidden: false
    })
    expect((await engine.getStatus()).circuitTripped).toBe(true)
    expect(win.hideSpy).not.toHaveBeenCalled()

    inspectPayload = { ...inspectPayload, pageReady: true }
    expect(await engine.checkRecoveryAndAutoHide()).toEqual({
      ok: true,
      status: 'ready',
      autoHidden: true
    })
    expect((await engine.getStatus()).circuitTripped).toBe(false)
    expect(win.hideSpy).toHaveBeenCalledTimes(1)
    expect(mock.sendPromptCount()).toBe(1)

    clock += 5_000
    expectErrorCode(
      await engine.sendMessage({ sessionId: 'sess-frozen', text: 'Should stay frozen' }),
      'unknown_send_result'
    )
    expect(mock.sendPromptCount()).toBe(1)
    expect(
      (await engine.sendMessage({ sessionId: 'sess-clean', text: 'Fresh after recovery' })).ok
    ).toBe(true)

    // Cold-start WAL recovery: unfinished dispatched WAL on disk auto-freezes session on new engine instance.
    const coldDir = await makeTempDir()
    const seedStore = new GeminiWebStateStore({ userDataDir: coldDir, now: () => clock })
    await seedStore.acceptConsent()
    await seedStore.beginWal({
      requestId: 'req-wal-cold',
      sessionId: 'sess-wal-cold',
      textDigest: 'digest-cold'
    })
    await seedStore.advanceWal('dispatched')

    const coldMock = createMockTransport((type) =>
      type === 'SEND_PROMPT' ? { ok: true, text: '冷启动后新会话成功' } : { ok: true }
    )
    const coldEngine = new GeminiWebBridgeEngine({
      userDataDir: coldDir,
      now: () => clock + 5_000,
      transport: coldMock.transport
    })
    const coldStatus = await coldEngine.getStatus()
    expect(coldStatus.state.activeWal).toBeNull()
    expect(coldStatus.state.unknownSendSessions['sess-wal-cold']?.reason).toBe(
      'recovered_dispatched_wal'
    )
    expect(coldMock.sendPromptCount()).toBe(0)

    expectErrorCode(
      await coldEngine.sendMessage({ sessionId: 'sess-wal-cold', text: 'Blocked by cold WAL' }),
      'unknown_send_result'
    )
    expect(coldMock.sendPromptCount()).toBe(0)
    expect(
      (await coldEngine.sendMessage({ sessionId: 'sess-wal-fresh', text: 'New session works' })).ok
    ).toBe(true)
    expect(coldMock.sendPromptCount()).toBe(1)
  })

  it('9. 图文结果：真实 content-attachments 分块上传与就绪门控后发送，同轮图文经魔数校验落盘为 coco-gemini-image:// 且单图失败不阻断正文', async () => {
    setupPromptDom()
    const editor = document.querySelector<HTMLElement>('[role="textbox"]')
    const sendBtn = document.querySelector<HTMLButtonElement>('[data-test-id="send-button"]')
    const progressEl = document.createElement('div')
    progressEl.setAttribute('role', 'progressbar')
    progressEl.textContent = 'Uploading...'

    editor?.addEventListener('paste', () => {
      const chip = document.createElement('div')
      chip.className = 'attachment-chip'
      chip.textContent = 'matrix-upload.png'
      document.body.appendChild(chip)
      document.body.appendChild(progressEl)
      if (sendBtn) {
        sendBtn.disabled = true
      }
    })

    const bridge = createRealBridge(contentMod, 'https://gemini.google.com/app')

    const dir = await makeTempDir()
    const filePath = join(dir, 'matrix-upload.png')
    const fileBytes = Buffer.alloc(512 * 1024 * 2 + 64 * 1024, 0x42)
    fileBytes.set(PNG_SAMPLE, 0)
    await writeFile(filePath, fileBytes)

    const pngRemote = 'https://lh3.googleusercontent.com/rd-gg-dl/matrix-ok-png'
    const webpRemote = 'https://lh3.googleusercontent.com/rd-gg-dl/matrix-ok-webp'
    const badMagicRemote = 'https://lh3.googleusercontent.com/rd-gg-dl/matrix-bad-magic'
    const failedRemote = 'https://lh3.googleusercontent.com/rd-gg-dl/matrix-http-403'

    const receivedChunkLengths: number[] = []
    let sendPromptCountWhileNotReady = -1
    const mock = createMockTransport(async (type, payload) => {
      if (type === 'UPLOAD_CHUNK') {
        receivedChunkLengths.push(Buffer.from(String(payload.dataBase64), 'base64').byteLength)
        return bridge.handleContentCommand({ type, payload })
      }
      if (type === 'UPLOAD_COMMIT') {
        return bridge.handleContentCommand({ type, payload })
      }
      if (type === 'WAIT_ATTACHMENTS_READY') {
        expect(payload.expectedCount).toBe(1)
        let settled = false
        const readyPromise = bridge.handleContentCommand({ type, payload }).then((r) => {
          settled = true
          return r
        })
        await new Promise((resolveWait) => setTimeout(resolveWait, 80))
        expect(settled).toBe(false)
        sendPromptCountWhileNotReady = mock.sendPromptCount()
        progressEl.remove()
        if (sendBtn) {
          sendBtn.disabled = false
        }
        return readyPromise
      }
      if (type === 'SEND_PROMPT') {
        mock.emitEvent('STREAM_DELTA', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          delta: '附件分析完成，并附带生成图。'
        })
        mock.emitEvent('STREAM_DONE', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          text: '附件分析完成，并附带生成图。',
          generatedImageUrls: [pngRemote, badMagicRemote, failedRemote]
        })
        return {
          ok: true,
          text: '附件分析完成，并附带生成图。',
          generatedImageUrls: [webpRemote]
        }
      }
      if (type === 'FETCH_GENERATED_IMAGE') {
        if (payload.url === pngRemote) {
          return { ok: true, dataBase64: Buffer.from(PNG_SAMPLE).toString('base64') }
        }
        if (payload.url === webpRemote) {
          return { ok: true, dataBase64: Buffer.from(WEBP_SAMPLE).toString('base64') }
        }
        if (payload.url === badMagicRemote) {
          return {
            ok: true,
            dataBase64: Buffer.from('<html>not-a-valid-image</html>', 'utf8').toString('base64')
          }
        }
        return { ok: false, errorCode: 'image_fetch_failed', detail: 'HTTP 403' }
      }
      return { ok: true }
    })

    const { engine } = await createConsentedEngine({
      userDataDir: dir,
      now: () => 7_000_000,
      transport: mock.transport
    })
    const res = await engine.sendMessage({
      sessionId: 'sess-matrix-multimodal',
      text: '分析附件并生成配图',
      attachments: [filePath]
    })
    expect(res.ok).toBe(true)
    if (!res.ok) {
      return
    }
    expect(sendPromptCountWhileNotReady).toBe(0)
    expect(mock.sendPromptCount()).toBe(1)
    expect(res.text).toBe('附件分析完成，并附带生成图。')
    expect(receivedChunkLengths).toEqual([512 * 1024, 512 * 1024, 64 * 1024])
    expect(mock.sentCalls.map((c) => c.type).slice(0, 6)).toEqual([
      'UPLOAD_CHUNK',
      'UPLOAD_CHUNK',
      'UPLOAD_CHUNK',
      'UPLOAD_COMMIT',
      'WAIT_ATTACHMENTS_READY',
      'SEND_PROMPT'
    ])

    const images = res.generatedImages ?? []
    expect(images).toHaveLength(2)
    expect(images.every((img) => img.url.startsWith('coco-gemini-image://'))).toBe(true)
    expect(images.every((img) => !img.url.includes('googleusercontent.com'))).toBe(true)
    expect(images.map((img) => img.mimeType).sort()).toEqual(['image/png', 'image/webp'])

    const attachmentStore = engine.getAttachmentStore()
    for (const img of images) {
      const response = await handleGeminiImageRequest(new Request(img.url), attachmentStore)
      expect(response.status).toBe(200)
      expect(response.headers.get('Content-Type')).toBe(img.mimeType)
      const body = new Uint8Array(await response.arrayBuffer())
      expect(body.byteLength).toBe(img.sizeBytes)
    }
  })
})
