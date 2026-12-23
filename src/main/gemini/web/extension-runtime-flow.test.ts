// @vitest-environment happy-dom
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

type OnMessageListener = (
  msg: Record<string, unknown>,
  sender: Record<string, unknown>,
  sendResponse: (resp: Record<string, unknown>) => void
) => boolean

const require = createRequire(import.meta.url)
const domPath = resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js')
const contentPath = resolve(process.cwd(), 'resources/gemini-web/extension/content.js')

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

function mockAllElementsVisible(): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(makeVisibleRect)
}

function setupControlsDom(options: { mutateOnClick: boolean }): void {
  document.body.innerHTML = `
    <div contenteditable="true" role="textbox"></div>
    <button data-test-id="send-button" aria-label="Send">Send</button>
    <div data-test-id="model-list">
      <button data-model-id="2.5-flash" aria-selected="true">Gemini 2.5 Flash</button>
      <button data-model-id="2.5-pro" aria-selected="false">Gemini 2.5 Pro</button>
    </div>
    <div data-test-id="thinking-list">
      <button data-thinking-level="standard" aria-selected="true">Standard</button>
      <button data-thinking-level="high" aria-selected="false">High</button>
    </div>
    <div data-test-id="mode-switcher">
      <button data-mode="chat" aria-selected="true">Chat</button>
      <button data-mode="task" aria-selected="false">Task</button>
    </div>
    <button data-test-id="deep-research-toggle" aria-pressed="false">Deep Research</button>
  `
  if (!options.mutateOnClick) {
    return
  }
  for (const btn of Array.from(document.querySelectorAll('[data-model-id]'))) {
    btn.addEventListener('click', () => {
      for (const item of Array.from(document.querySelectorAll('[data-model-id]'))) {
        item.setAttribute('aria-selected', item === btn ? 'true' : 'false')
      }
    })
  }
  for (const btn of Array.from(document.querySelectorAll('[data-thinking-level]'))) {
    btn.addEventListener('click', () => {
      for (const item of Array.from(document.querySelectorAll('[data-thinking-level]'))) {
        item.setAttribute('aria-selected', item === btn ? 'true' : 'false')
      }
    })
  }
  for (const btn of Array.from(document.querySelectorAll('[data-mode]'))) {
    btn.addEventListener('click', () => {
      for (const item of Array.from(document.querySelectorAll('[data-mode]'))) {
        item.setAttribute('aria-selected', item === btn ? 'true' : 'false')
      }
    })
  }
  const drBtn = document.querySelector('[data-test-id="deep-research-toggle"]')
  drBtn?.addEventListener('click', () => {
    const pressed = drBtn.getAttribute('aria-pressed') === 'true'
    drBtn.setAttribute('aria-pressed', pressed ? 'false' : 'true')
  })
}

let capturedEvents: RuntimeEvent[] = []
let registeredListener: OnMessageListener | null = null
let contentMod: ContentModule

beforeEach(() => {
  vi.useFakeTimers()
  capturedEvents = []
  registeredListener = null
  document.body.innerHTML = ''
  document.title = 'Gemini'
  mockAllElementsVisible()

  require(domPath)
  Reflect.set(globalThis, 'chrome', {
    runtime: {
      sendMessage: vi.fn((msg: RuntimeEvent) => {
        capturedEvents.push(msg)
        return Promise.resolve({ ok: true })
      }),
      onMessage: {
        addListener: vi.fn((listener: OnMessageListener) => {
          registeredListener = listener
        })
      }
    }
  })
  delete require.cache[contentPath]
  const loaded: ContentModule = require(contentPath)
  contentMod = loaded
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(globalThis, 'chrome')
})

describe('extension-runtime-flow', () => {
  it('preserves P0 PROBE_PING synchronous response via chrome.runtime.onMessage', () => {
    expect(registeredListener).toBeTypeOf('function')
    const sendResponse = vi.fn()
    const keepChannelOpen = registeredListener?.(
      { type: 'PROBE_PING', echo: 'ping-1' },
      {},
      sendResponse
    )
    expect(keepChannelOpen).toBe(false)
    expect(sendResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        title: 'Gemini',
        echo: 'ping-1'
      })
    )
  })

  it('streams throttled ~80ms DELTA, REPLACE, thoughtSummary, sources, and DONE on SEND_PROMPT', async () => {
    document.body.innerHTML = `
      <div contenteditable="true" role="textbox"></div>
      <button data-test-id="send-button" aria-label="Send">Send</button>
    `
    const editor = requireElement(document, '[contenteditable="true"]', HTMLElement)
    const sendBtn = requireElement(document, '[data-test-id="send-button"]', HTMLButtonElement)
    const domRefs: {
      responseBody: HTMLElement | null
      stopBtn: HTMLButtonElement | null
    } = {
      responseBody: null,
      stopBtn: null
    }

    sendBtn.addEventListener('click', () => {
      const btn = document.createElement('button')
      btn.setAttribute('aria-label', 'Stop generating')
      btn.textContent = 'Stop'
      document.body.append(btn)
      domRefs.stopBtn = btn

      const container = document.createElement('model-response')
      container.innerHTML = `
        <div class="thought-content"><p>Inspecting sources</p></div>
        <div class="model-response-text"><p>Hello</p></div>
        <div class="search-sources"><a href="https://example.com/doc" title="Example Doc">Doc</a></div>
      `
      domRefs.responseBody = requireElement(container, '.model-response-text', HTMLElement)
      document.body.append(container)
    })

    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app/conv-42',
      throttleMs: 80,
      stableWindowMs: 120
    })

    const sendPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-1',
      sessionId: 'sess-1',
      payload: { text: 'Explain Vite' }
    })

    expect(editor.textContent).toBe('Explain Vite')
    // Two rapid mutations within <80ms should coalesce into a single STREAM_DELTA.
    await vi.advanceTimersByTimeAsync(20)
    if (domRefs.responseBody) {
      domRefs.responseBody.innerHTML = '<p>Hello world</p>'
    }
    await vi.advanceTimersByTimeAsync(20)
    if (domRefs.responseBody) {
      domRefs.responseBody.innerHTML = '<p>Hello world!</p>'
    }
    await vi.advanceTimersByTimeAsync(50)

    const firstDeltas = capturedEvents.filter((ev) => ev.type === 'STREAM_DELTA')
    expect(firstDeltas).toHaveLength(1)
    expect(firstDeltas[0].payload).toMatchObject({
      requestId: 'req-1',
      sessionId: 'sess-1',
      delta: 'Hello world!',
      thoughtSummary: 'Inspecting sources',
      sources: [{ title: 'Example Doc', url: 'https://example.com/doc' }]
    })

    // Rewrite response text -> STREAM_REPLACE, then remove stop button -> STREAM_DONE.
    if (domRefs.responseBody) {
      domRefs.responseBody.innerHTML = '<p>Revised final answer</p>'
    }
    await vi.advanceTimersByTimeAsync(90)
    expect(capturedEvents.some((ev) => ev.type === 'STREAM_REPLACE')).toBe(true)

    domRefs.stopBtn?.remove()
    await vi.advanceTimersByTimeAsync(250)

    const result = await sendPromise
    expect(result).toEqual({
      ok: true,
      text: 'Revised final answer',
      thoughtSummary: 'Inspecting sources',
      sources: [{ title: 'Example Doc', url: 'https://example.com/doc' }],
      webUrl: 'https://gemini.google.com/app/conv-42',
      conversationId: 'conv-42'
    })
    expect(capturedEvents.at(-1)).toEqual({
      type: 'STREAM_DONE',
      payload: expect.objectContaining({
        requestId: 'req-1',
        sessionId: 'sess-1',
        text: 'Revised final answer',
        conversationId: 'conv-42'
      })
    })
  })

  it('verifies STOP_GENERATION both when stop button disappears and when it persists', async () => {
    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app',
      stopPollIntervalMs: 30,
      stopVerifyTimeoutMs: 120
    })

    document.body.innerHTML = '<button aria-label="Stop response">Stop</button>'
    const removable = requireElement(document, 'button', HTMLButtonElement)
    removable.addEventListener('click', () => {
      setTimeout(() => removable.remove(), 40)
    })
    const okPromise = bridge.handleContentCommand({ type: 'STOP_GENERATION' })
    await vi.advanceTimersByTimeAsync(100)
    expect(await okPromise).toEqual({ ok: true, confirmedStopped: true })

    document.body.innerHTML = '<button aria-label="Stop response">Stop</button>'
    const stuckPromise = bridge.handleContentCommand({ type: 'STOP_GENERATION' })
    await vi.advanceTimersByTimeAsync(200)
    expect(await stuckPromise).toEqual({ ok: true, confirmedStopped: false })
  })

  it('reads controls and enforces honest readback on SELECT_MODEL, TOGGLE_DEEP_RESEARCH, and SET_MODE', async () => {
    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app',
      controlReadbackDelayMs: 10
    })

    setupControlsDom({ mutateOnClick: true })
    const listed = await bridge.handleContentCommand({ type: 'LIST_CONTROLS' })
    expect(listed).toMatchObject({
      ok: true,
      currentModel: 'Gemini 2.5 Flash',
      currentThinkingLevel: 'Standard',
      currentMode: 'chat',
      deepResearchAvailable: true,
      deepResearchEnabled: false
    })

    const selPromise = bridge.handleContentCommand({
      type: 'SELECT_MODEL',
      payload: { model: 'Gemini 2.5 Pro', thinkingLevel: 'High' }
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(await selPromise).toMatchObject({
      ok: true,
      selectedModel: 'Gemini 2.5 Pro',
      selectedThinkingLevel: 'High'
    })

    const drPromise = bridge.handleContentCommand({
      type: 'TOGGLE_DEEP_RESEARCH',
      payload: { enabled: true }
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(await drPromise).toEqual({ ok: true, enabled: true, deepResearchEnabled: true })

    const modePromise = bridge.handleContentCommand({ type: 'SET_MODE', payload: { mode: 'task' } })
    await vi.advanceTimersByTimeAsync(50)
    expect(await modePromise).toEqual({ ok: true, mode: 'task', currentMode: 'task' })

    // When DOM ignores clicks, readback must fail honestly rather than faking success.
    setupControlsDom({ mutateOnClick: false })
    const failModel = bridge.handleContentCommand({
      type: 'SELECT_MODEL',
      payload: { model: 'Gemini 2.5 Pro' }
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(await failModel).toMatchObject({ ok: false, errorCode: 'model_switch_failed' })

    const failDr = bridge.handleContentCommand({
      type: 'TOGGLE_DEEP_RESEARCH',
      payload: { enabled: true }
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(await failDr).toMatchObject({ ok: false, errorCode: 'deep_research_toggle_failed' })

    const failMode = bridge.handleContentCommand({ type: 'SET_MODE', payload: { mode: 'task' } })
    await vi.advanceTimersByTimeAsync(50)
    expect(await failMode).toMatchObject({ ok: false, errorCode: 'mode_switch_failed' })
  })

  it('returns safetyWall immediately on PAGE_INSPECT and aborts mid-stream SEND_PROMPT with SAFETY_WALL', async () => {
    document.body.innerHTML =
      '<div class="g-recaptcha" data-sitekey="abc">Verify you are human</div>'
    const bridge = contentMod.createContentBridge({
      getUrl: () => 'https://gemini.google.com/app',
      throttleMs: 80,
      stableWindowMs: 120
    })

    expect(await bridge.handleContentCommand({ type: 'PAGE_INSPECT' })).toEqual({
      ok: false,
      safetyWall: 'captcha'
    })

    document.body.innerHTML = `
      <div contenteditable="true" role="textbox"></div>
      <button data-test-id="send-button">Send</button>
    `
    const sendPromise = bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-wall',
      sessionId: 'sess-wall',
      payload: { text: 'Hello' }
    })
    const banner = document.createElement('div')
    banner.textContent = 'Too many requests, please try again later.'
    document.body.append(banner)

    await vi.advanceTimersByTimeAsync(100)
    expect(await sendPromise).toEqual({ ok: false, safetyWall: 'rate_limited' })
    expect(capturedEvents).toContainEqual({
      type: 'SAFETY_WALL',
      payload: {
        code: 'rate_limited',
        safetyWall: 'rate_limited',
        requestId: 'req-wall',
        sessionId: 'sess-wall'
      }
    })
  })
})
