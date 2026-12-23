// @vitest-environment happy-dom
import { ChildProcess } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GeminiWebIpcAdapter } from '../../ipc/accounts/gemini-web-ipc-adapter'
import { createRequestEventBuffer } from '../../ipc/accounts/gemini-web-ipc-event-mapper'
import { subscribeWebAdapterEngineEvents } from '../../ipc/accounts/gemini-web-ipc-runtime'
import { GeminiWebUsageService } from './usage-service'
import type { GeminiWebUsageSnapshot } from './usage-service-types'
import { GeminiWebBridgeEngine } from './web-engine'
import type { GeminiWebEngineEvent, GeminiWebEngineTransport } from './web-engine-types'
import { GeminiWebStateStore } from './web-store'
import { WindowHelperProcess } from './window-helper'
import type { GeminiWebEnvelope } from './ws-protocol'
import { GeminiWebWsServer } from './ws-server'

const tempDirs: string[] = []
const req = createRequire(import.meta.url)

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'coco-gemini-web-final-review-'))
  tempDirs.push(dir)
  return dir
}

function makeRect(x = 0, y = 0, width = 300, height = 40): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({ x, y, width, height, top: y, left: x, right: x + width, bottom: y + height })
  }
}

function createMockWsServer(
  isConnected: () => boolean,
  onSend: (type: string, payload?: Record<string, unknown>) => Promise<Record<string, unknown>>
): GeminiWebWsServer {
  const server = new GeminiWebWsServer()
  let seq = 0
  vi.spyOn(server, 'getStats').mockImplementation(() => ({
    port: 0,
    authenticated: isConnected(),
    sessionId: '00000000-0000-0000-0000-000000000001',
    extensionOrigin: 'chrome-extension://test',
    lastHeartbeatAt: null,
    heartbeatCount: 0,
    lastActivityAt: Date.now()
  }))
  vi.spyOn(server, 'sendRequest').mockImplementation(async (type, payload) => ({
    requestId: `mock-req-${++seq}`,
    sessionId: 'mock-ws-session',
    seq,
    type: `${type}_RESULT`,
    payload: await onSend(type, payload)
  }))
  vi.spyOn(server, 'close').mockResolvedValue(undefined)
  return server
}

function createMockWindowHelper(): WindowHelperProcess {
  const helper = new WindowHelperProcess(new ChildProcess())
  vi.spyOn(helper, 'show').mockResolvedValue({ type: 'response', id: 's', ok: true })
  vi.spyOn(helper, 'hide').mockResolvedValue({ type: 'response', id: 'h', ok: true })
  vi.spyOn(helper, 'shutdown').mockResolvedValue(undefined)
  return helper
}

function createMockTransport(
  handler: (
    type: string,
    payload: Record<string, unknown>
  ) => Record<string, unknown> | Promise<Record<string, unknown>>
) {
  const listeners = new Set<(env: GeminiWebEnvelope) => void>()
  const calls: { type: string; payload: Record<string, unknown> }[] = []
  let seq = 0
  const transport: GeminiWebEngineTransport = {
    isConnected: () => true,
    sendRequest: async (type, payload = {}) => {
      calls.push({ type, payload })
      return {
        requestId: `mock-req-${++seq}`,
        sessionId: 'mock-session',
        seq,
        type: `${type}_RESULT`,
        payload: await handler(type, payload)
      }
    },
    subscribeEvent: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
  const emit = (env: GeminiWebEnvelope): void => {
    for (const listener of listeners) {
      listener(env)
    }
  }
  return { transport, calls, emit }
}

type ContentDomApi = {
  detectSafetyWall: (doc: Document | null, url?: string) => string | null
  detectNonSensitiveAccountHint: (doc: Document | null, url?: string) => string | null
  extractNonChatVisibleText: (doc: Document | null) => string
}

type ContentUsageApi = {
  detectRateLimitBanner: (
    doc: Document | null,
    options?: { domApi?: ContentDomApi }
  ) => { bannerText: string; resetText: string | null; resetsAt: number | null } | null
  createRateLimitBannerObserver: (options?: {
    doc?: Document | null
    domApi?: ContentDomApi
    debounceMs?: number
    onBanner?: (event: { type: string; payload: Record<string, unknown> }) => void
  }) => { start: () => () => void; stop: () => void; scan: () => unknown }
}

type BackgroundRouterApi = {
  isUsagePageUrl: (rawUrl?: string) => boolean
  createTabStreamRouter: (options?: { isUsageTab?: (tabId?: number) => boolean }) => {
    beginStream: (input: { sessionId: string; requestId: string; tabId: number }) => void
    endStream: (requestId?: string) => void
    shouldForwardEvent: (
      eventType: string,
      payload?: Record<string, unknown>,
      senderTabId?: number,
      senderTabUrl?: string
    ) => boolean
  }
}

type ContentBridgeApi = {
  createContentBridge: (options: Record<string, unknown>) => {
    handleContentCommand: (msg: Record<string, unknown>) => Promise<Record<string, unknown>>
  }
}

afterEach(async () => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

describe('Codex 终审 F01–F05 跨模块闭环回归', () => {
  it('F01: 首次进入、旧授权版本、撤销后及连接途中撤权，hostFactory 与底层探测 0 次执行；授权后恢复正常', async () => {
    const dir = await makeTempDir()
    // Simulate legacy consent version (non web-v1).
    await writeFile(
      path.join(dir, 'gemini-web-state.json'),
      JSON.stringify({
        version: 1,
        consent: { version: 'wave2b-v1', acceptedAt: 1000, revokedAt: null },
        circuit: { tripped: false, reason: null, message: null, trippedAt: null },
        lastSendAt: null,
        unknownSendBySession: {},
        sessions: {},
        wal: null
      })
    )

    const hostFactory = vi.fn()
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      hostFactory
    })

    const h1 = await engine.runHealthCheck({ forceRefresh: true })
    const o1 = await engine.openBrowserWindowForVerification()
    const r1 = await engine.checkRecoveryAndAutoHide()
    const u1 = await engine.fetchOfficialUsage({ allowLaunch: true })

    expect(h1.ok).toBe(false)
    if (!h1.ok) {
      expect(h1.error.code).toBe('consent_required')
    }
    expect(o1.ok).toBe(false)
    if (!o1.ok) {
      expect(o1.error.code).toBe('consent_required')
    }
    expect(r1.ok).toBe(false)
    if (!r1.ok) {
      expect(r1.error.code).toBe('consent_required')
    }
    expect(u1).toBeNull()
    expect(hostFactory).toHaveBeenCalledTimes(0)

    // Accept web-v1 consent, then revoke mid-connection: in-flight probes & usage must not execute.
    await engine.acceptConsent()
    let hostStarted = false
    let releaseHost: () => void = () => undefined
    const hostGate = new Promise<void>((resolve) => {
      releaseHost = resolve
    })
    const sendSpy = vi.fn(async () => ({ ok: true, pageReady: true, status: 'ok' }))
    const shutdownSpy = vi.fn(async () => undefined)
    const dir2 = await makeTempDir()
    const engine2 = new GeminiWebBridgeEngine({
      userDataDir: dir2,
      hostFactory: async () => {
        hostStarted = true
        await hostGate
        return {
          ok: true as const,
          browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
          profileDir: dir2,
          extensionRuntimeDir: dir2,
          wsServer: createMockWsServer(() => true, sendSpy),
          windowHelper: createMockWindowHelper(),
          sessionId: 'ws-mid-revoke',
          extensionOrigin: 'chrome-extension://test',
          shutdown: shutdownSpy
        }
      }
    })
    await engine2.acceptConsent()

    const pHealth = engine2.runHealthCheck({ forceRefresh: true })
    const pUsage = engine2.fetchOfficialUsage({ allowLaunch: true })
    const pRecovery = engine2.checkRecoveryAndAutoHide()
    await vi.waitFor(() => {
      expect(hostStarted).toBe(true)
    })
    await engine2.revokeConsent()
    releaseHost()

    const [resH, resU, resR] = await Promise.all([pHealth, pUsage, pRecovery])
    expect(resH.ok).toBe(false)
    expect(resU).toBeNull()
    expect(resR.ok).toBe(false)
    expect(sendSpy).toHaveBeenCalledTimes(0)
    expect(shutdownSpy).toHaveBeenCalledTimes(1)

    // Re-accept consent -> normal health check works.
    await engine2.acceptConsent()
    const okHealth = await engine2.runHealthCheck({ forceRefresh: true })
    expect(okHealth.ok).toBe(true)
    expect(sendSpy).toHaveBeenCalledTimes(1)
    await engine.dispose()
    await engine2.dispose()
  })

  it('F02: 普通聊天正文、备用回复结构、用户输入、编辑器及包裹它们的实时区域中的限流/验证码关键词不误熔断，真实可见安全墙照常检出', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => makeRect())
    const domApi: ContentDomApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js')
    )
    const usageApi: ContentUsageApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-usage.js')
    )
    const url = 'https://gemini.google.com/app/conv-1'

    document.body.innerHTML = `
      <main>
        <user-query>Explain HTTP rate limits and What is reCAPTCHA? 验证码和已达到上限怎么办</user-query>
        <model-response>
          <div class="message-content">
            HTTP 429 means too many requests / rate limit. reCAPTCHA checks "verify you are human".
            中文说明：已达到上限、请求过多、人机验证、登录以继续。
          </div>
        </model-response>
        <div class="response-content">reCAPTCHA challenge explanation and verify you are human</div>
        <div class="model-response-text">Explain HTTP rate limits and too many requests</div>
        <div data-message-author-role="model">You have reached your usage limit — sample error text</div>
        <div data-message-author-role="user">Why does reCAPTCHA say too many requests?</div>
        <div role="status">
          <div contenteditable="true">You have reached your usage limit reCAPTCHA 请先登录</div>
        </div>
        <div aria-live="polite">
          <div class="model-response-text">You have reached your usage limit. Try again in 2 hours.</div>
        </div>
      </main>
    `
    expect(domApi.detectSafetyWall(document, url)).toBeNull()
    expect(usageApi.detectRateLimitBanner(document, { domApi })).toBeNull()

    // Normal quota percentage text must not trigger rate_limited.
    document.body.innerHTML = `
      <div role="region">Usage limits: 45% used · Resets at 10:00 PM</div>
      <div contenteditable="true">Ask Gemini</div>
    `
    expect(domApi.detectSafetyWall(document, url)).toBeNull()

    // Real visible rate-limit banner outside chat messages must be detected by both paths.
    document.body.innerHTML = `
      <div role="alert">You have reached your usage limit. Try again in 2 hours.</div>
      <div contenteditable="true">Ask Gemini</div>
    `
    expect(domApi.detectSafetyWall(document, url)).toBe('rate_limited')
    expect(usageApi.detectRateLimitBanner(document, { domApi })?.bannerText).toContain(
      'You have reached your usage limit'
    )

    // Real visible reCAPTCHA widget must be detected.
    document.body.innerHTML = `
      <div class="g-recaptcha" data-sitekey="test-sitekey">reCAPTCHA</div>
      <model-response><div class="message-content">Hello</div></model-response>
    `
    expect(domApi.detectSafetyWall(document, url)).toBe('captcha')
  })

  it('F03: RATE_LIMIT_BANNER 与 detectSafetyWall 一致识别，触发持久化熔断并阻断后续发送与额度探测，重启保持直至人工恢复', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => makeRect())
    const domApi: ContentDomApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js')
    )
    const usageApi: ContentUsageApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-usage.js')
    )

    document.body.innerHTML = `
      <div role="alert">You have reached your usage limit. Try again in 2 hours.</div>
      <div contenteditable="true">Ask Gemini</div>
    `
    const banner = usageApi.detectRateLimitBanner(document, { domApi })
    expect(banner?.bannerText).toContain('You have reached your usage limit')
    expect(domApi.detectSafetyWall(document, 'https://gemini.google.com/app')).toBe('rate_limited')

    const dir = await makeTempDir()
    const nowMs = 500_000
    const mock = createMockTransport((type) => {
      if (type === 'CHECK_RECOVERY') {
        return { ok: true, status: 'ready' }
      }
      if (type === 'PAGE_INSPECT') {
        return {
          ok: true,
          pageReady: true,
          models: [{ id: '2.5-pro', label: 'Gemini 2.5 Pro', selected: true }],
          modes: ['chat']
        }
      }
      return { ok: true, status: 'ok', usedPercent: 25, remainingPercent: 75, items: [] }
    })

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => nowMs,
      transport: mock.transport,
      windowHelper: createMockWindowHelper()
    })
    const events: GeminiWebEngineEvent[] = []
    engine.subscribe((ev) => events.push(ev))
    await engine.acceptConsent()

    // Emit official RATE_LIMIT_BANNER envelope -> must trip & persist rate_limited circuit.
    mock.emit({
      requestId: 'evt-rate-limit-1',
      sessionId: 'mock-session',
      seq: 1,
      type: 'RATE_LIMIT_BANNER',
      payload: {
        bannerText: 'You have reached your usage limit. Try again in 2 hours.',
        resetText: 'in 2 hours',
        resetsAt: nowMs + 7_200_000
      }
    })
    await vi.waitFor(async () => {
      expect((await engine.getStatus()).circuitTripped).toBe(true)
    })
    expect(events.some((e) => e.type === 'rate_limit_banner')).toBe(true)
    expect(events.some((e) => e.type === 'safety_wall' && e.error.code === 'rate_limited')).toBe(
      true
    )

    // Subsequent send and automatic usage probe are blocked.
    const sendBlocked = await engine.sendMessage({ sessionId: 's1', text: 'next' })
    expect(sendBlocked.ok).toBe(false)
    expect(await engine.fetchOfficialUsage({ allowLaunch: false })).toBeNull()
    expect(mock.calls.filter((c) => c.type === 'SEND_PROMPT')).toHaveLength(0)
    expect(mock.calls.filter((c) => c.type === 'FETCH_USAGE')).toHaveLength(0)

    // Restarted store still holds persisted rate_limited circuit.
    const restartedStore = new GeminiWebStateStore({ userDataDir: dir })
    const loaded = await restartedStore.load()
    expect(loaded.circuit.tripped).toBe(true)
    expect(loaded.circuit.reasonCode).toBe('rate_limited')

    // Manual recovery clears circuit.
    const recovered = await engine.checkRecoveryAndAutoHide()
    expect(recovered.ok).toBe(true)
    expect((await engine.getStatus()).circuitTripped).toBe(false)
    await engine.dispose()
  })

  it('F04: 恢复检查遇到安全墙持久化熔断（暂态 editor_not_ready 不熔断）；卡片生成后遇墙扫描与点击均拒绝且 DOM 0 次点击', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => makeRect())
    const domApi: ContentDomApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js')
    )
    const attachmentsApi: Record<string, unknown> = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-attachments.js')
    )
    const cardsApi: Record<string, unknown> = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-cards.js')
    )
    const contentMod: ContentBridgeApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content.js')
    )

    document.body.innerHTML = `
      <div contenteditable="true">Ask Gemini</div>
      <div data-test-id="research-plan-card">
        <h3>Deep Research Plan</h3>
        <button id="start-btn" type="button">Start research</button>
      </div>
    `
    const startBtn = document.getElementById('start-btn')
    expect(startBtn).not.toBeNull()
    const clickSpy = vi.fn()
    startBtn?.addEventListener('click', clickSpy)

    const bridge = contentMod.createContentBridge({
      document,
      getUrl: () => 'https://gemini.google.com/app/c1',
      domApi,
      attachmentsApi,
      cardsApi,
      sendMessage: () => undefined
    })

    const scannedOk = await bridge.handleContentCommand({
      type: 'SCAN_CARDS',
      payload: { sessionId: 's1' }
    })
    expect(scannedOk.ok).toBe(true)
    const cards = Array.isArray(scannedOk.cards) ? scannedOk.cards : []
    expect(cards.length).toBe(1)
    const firstCard = cards[0]
    const cardId = typeof firstCard?.cardId === 'string' ? firstCard.cardId : ''
    const actionId =
      Array.isArray(firstCard?.actions) && typeof firstCard.actions[0]?.actionId === 'string'
        ? firstCard.actions[0].actionId
        : ''

    // Now inject a visible captcha wall after the card was scanned.
    const captchaEl = document.createElement('div')
    captchaEl.textContent = 'Please verify you are human'
    document.body.append(captchaEl)

    const scanBlocked = await bridge.handleContentCommand({
      type: 'SCAN_CARDS',
      payload: { sessionId: 's1' }
    })
    expect(scanBlocked.ok).toBe(false)
    expect(scanBlocked.errorCode).toBe('captcha')

    const clickBlocked = await bridge.handleContentCommand({
      type: 'CLICK_CARD',
      payload: { cardId, sessionId: 's1', actionId }
    })
    expect(clickBlocked.ok).toBe(false)
    expect(clickBlocked.errorCode).toBe('captcha')
    expect(clickSpy).toHaveBeenCalledTimes(0)

    // Verify engine persists circuit breaker on blocked recovery wall & card safety wall,
    // while keeping editor_not_ready non-tripping.
    const dir = await makeTempDir()
    let recoveryWall: string = 'editor_not_ready'
    const mock = createMockTransport((type) => {
      if (type === 'CHECK_RECOVERY') {
        return { ok: true, status: 'blocked', wallCode: recoveryWall, detail: recoveryWall }
      }
      if (type === 'CLICK_CARD') {
        return { ok: false, errorCode: 'auth_wall', safetyWall: 'auth_wall', detail: 'auth_wall' }
      }
      return { ok: true }
    })
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      transport: mock.transport
    })
    await engine.acceptConsent()

    // Non-safety-wall transient blocked does not trip circuit.
    const transientRes = await engine.checkRecoveryAndAutoHide()
    expect(transientRes.ok).toBe(true)
    expect((await engine.getStatus()).circuitTripped).toBe(false)

    // Safety-wall blocked (auth_wall / captcha / rate_limited) persists circuit breaker.
    for (const wall of ['auth_wall', 'captcha', 'rate_limited'] as const) {
      recoveryWall = wall
      const store = new GeminiWebStateStore({ userDataDir: await makeTempDir() })
      await store.acceptConsent(1000)
      const eng = new GeminiWebBridgeEngine({
        userDataDir: dir,
        store,
        transport: mock.transport
      })
      const r = await eng.checkRecoveryAndAutoHide()
      expect(r.ok).toBe(true)
      const st = await store.load()
      expect(st.circuit.tripped).toBe(true)
      expect(st.circuit.reasonCode).toBe(wall)
      await eng.dispose()
    }

    // Card click hitting safety wall persists circuit breaker on engine.
    const cardRes = await engine.clickInteractiveCard({
      cardId: 'c1',
      sessionId: 's1',
      actionId: 'a1'
    })
    expect(cardRes.ok).toBe(false)
    expect((await engine.getStatus()).circuitTripped).toBe(true)
    await engine.dispose()
  })

  it('F05: 生产链路接入账号隔离与在途取消，非敏感哈希不含邮箱原文，无账号标识时在撤权/重授权/恢复边界保守失效', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => makeRect())
    const domApi: ContentDomApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js')
    )
    document.body.innerHTML =
      '<a aria-label="Google Account: Alice (alice@example.com)" href="https://accounts.google.com/SignOutOptions">A</a>'
    const hintA = domApi.detectNonSensitiveAccountHint(
      document,
      'https://gemini.google.com/u/0/app'
    )
    expect(hintA).toMatch(/^acct:[0-9a-f]{16}$/)
    expect(hintA).not.toContain('alice')

    document.body.innerHTML =
      '<a aria-label="Google Account: Bob (bob@example.com)" href="https://accounts.google.com/SignOutOptions">B</a>'
    const hintB = domApi.detectNonSensitiveAccountHint(
      document,
      'https://gemini.google.com/u/1/app'
    )
    expect(hintB).toMatch(/^acct:[0-9a-f]{16}$/)
    expect(hintB).not.toBe(hintA)

    const dir = await makeTempDir()
    let nowMs = 1_000_000
    let activeHint: string | undefined = hintA ?? 'acct:a'
    let usageResponseHint: string | undefined = 'follow'
    let inspectAuthWall = false
    let fetchUsageCalls = 0
    const usageHold: { resolve: (() => void) | null } = { resolve: null }
    let holdNextUsage = false
    let nextUsagePercent = 30

    const wsHook: { emitEvent: ((env: GeminiWebEnvelope) => void) | null } = { emitEvent: null }
    const requestHandler = async (type: string): Promise<Record<string, unknown>> => {
      if (type === 'FETCH_USAGE') {
        fetchUsageCalls += 1
        const snapshotHint = usageResponseHint === 'follow' ? activeHint : usageResponseHint
        const snapshotPercent = nextUsagePercent
        if (holdNextUsage) {
          holdNextUsage = false
          await new Promise<void>((resolve) => {
            usageHold.resolve = resolve
          })
        }
        return {
          ok: true,
          status: 'ok',
          sourcePath: '/usage',
          usedPercent: snapshotPercent,
          remainingPercent: 100 - snapshotPercent,
          items: [],
          ...(snapshotHint ? { accountHint: snapshotHint } : {})
        }
      }
      if (type === 'PAGE_INSPECT') {
        if (inspectAuthWall) {
          return {
            ok: false,
            errorCode: 'auth_wall',
            safetyWall: 'auth_wall',
            detail: 'Sign in to continue'
          }
        }
        return {
          ok: true,
          pageReady: true,
          models: [{ id: '2.5-pro', label: 'Gemini 2.5 Pro', selected: true }],
          modes: ['chat'],
          ...(activeHint ? { accountHint: activeHint } : {})
        }
      }
      if (type === 'CHECK_RECOVERY') {
        return {
          ok: true,
          status: 'ready',
          ...(activeHint ? { accountHint: activeHint } : {})
        }
      }
      return { ok: true }
    }

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => nowMs,
      hostFactory: async (hostOpts) => {
        wsHook.emitEvent = hostOpts.wsServerOptions?.onEvent ?? null
        const server = createMockWsServer(() => true, requestHandler)
        return {
          ok: true as const,
          browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
          profileDir: dir,
          extensionRuntimeDir: dir,
          wsServer: server,
          windowHelper: createMockWindowHelper(),
          sessionId: 'ws-f05',
          extensionOrigin: 'chrome-extension://test',
          shutdown: async () => undefined
        }
      }
    })
    const emittedUsage: (GeminiWebUsageSnapshot | null)[] = []
    const adapter = new GeminiWebIpcAdapter({
      userDataDir: dir,
      engine,
      now: () => nowMs,
      registerImageReader: vi.fn(),
      resetImageReader: vi.fn(),
      onEvent: (ev) => {
        if (ev.type === 'official_usage_changed') {
          emittedUsage.push(ev.snapshot)
        }
      }
    })

    await adapter.acceptConsent()
    // First-time binding from default -> account A succeeds, and immediate second refresh hits 30s cooldown.
    const refreshA = await adapter.refreshOfficialUsage()
    expect(refreshA.ok).toBe(true)
    expect(adapter.getOfficialUsage()?.usedPercent).toBe(30)
    expect(adapter.getOfficialUsage()?.accountKey).toBe(hintA)
    const refreshACooldown = await adapter.refreshOfficialUsage()
    expect(refreshACooldown.ok).toBe(false)
    if (!refreshACooldown.ok) {
      expect(refreshACooldown.reason).toBe('cooldown')
    }
    expect(fetchUsageCalls).toBe(1)

    // Start in-flight usage refresh for A, then switch to account B via health check -> A's response must not overwrite B.
    nowMs += 40_000
    holdNextUsage = true
    nextUsagePercent = 88
    const inFlightA = adapter.refreshOfficialUsage()
    await vi.waitFor(() => {
      expect(usageHold.resolve).not.toBeNull()
    })
    activeHint = hintB ?? 'acct:b'
    await adapter.runHealthCheck({ clearCircuit: false })
    expect(adapter.getOfficialUsage()).toBeNull()
    usageHold.resolve?.()
    const inFlightResult = await inFlightA
    expect(inFlightResult.ok).toBe(false)
    expect(adapter.getOfficialUsage()).toBeNull()

    // While bound to chat account B, a usage page response belonging to A must NOT switch back to A or display A's data.
    usageResponseHint = hintA ?? 'acct:a'
    nextUsagePercent = 77
    const mismatchedRefresh = await adapter.refreshOfficialUsage()
    expect(mismatchedRefresh.ok).toBe(false)
    expect(adapter.getOfficialUsage()).toBeNull()

    // Once usage page returns account B after cooldown, account B syncs normally (12%).
    nowMs += 40_000
    usageResponseHint = 'follow'
    nextUsagePercent = 12
    const refreshB = await adapter.refreshOfficialUsage()
    expect(refreshB.ok).toBe(true)
    expect(adapter.getOfficialUsage()?.accountKey).toBe(hintB)
    expect(adapter.getOfficialUsage()?.usedPercent).toBe(12)

    // Health check hitting auth_wall via PAGE_INSPECT clears cached usage immediately and notifies renderer.
    inspectAuthWall = true
    const authHealth = await adapter.runHealthCheck({ clearCircuit: false })
    expect(authHealth.allPassed).toBe(false)
    expect(adapter.getOfficialUsage()).toBeNull()
    expect(emittedUsage.at(-1)).toBeNull()
    inspectAuthWall = false
    const recoveredHealth = await adapter.runHealthCheck({ clearCircuit: true })
    expect(recoveredHealth.allPassed).toBe(true)

    // Revoke consent clears snapshot immediately (even inside 90s SWR fresh window).
    await adapter.revokeConsent()
    expect(adapter.getOfficialUsage()).toBeNull()
    expect(emittedUsage.at(-1)).toBeNull()

    // Re-accept consent without accountHint -> sync -> rate_limit_banner -> recovery clears stale cache conservatively.
    activeHint = undefined
    await adapter.acceptConsent()
    nextUsagePercent = 55
    await adapter.refreshOfficialUsage()
    expect(adapter.getOfficialUsage()?.usedPercent).toBe(55)

    // Simulate manual recovery after circuit trip when accountHint cannot be extracted.
    wsHook.emitEvent?.({
      requestId: 'evt-rate-limit-2',
      sessionId: 'ws-f05',
      seq: 2,
      type: 'RATE_LIMIT_BANNER',
      payload: { bannerText: 'You have reached your usage limit' }
    })
    await vi.waitFor(async () => {
      expect((await engine.getStatus()).circuitTripped).toBe(true)
    })
    expect(adapter.getOfficialUsage()?.status).toBe('limited')

    await adapter.checkRecovery()
    expect(adapter.getOfficialUsage()).toBeNull()
    await adapter.dispose()
  })

  it('F05 限流隔离：独立额度页与异账号 RATE_LIMIT_BANNER 不切号、不覆盖也不误熔断，当前聊天页真实限流照常熔断', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => makeRect())
    const domApi: ContentDomApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js')
    )
    const usageApi: ContentUsageApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/content-usage.js')
    )
    const bgApi: BackgroundRouterApi = req(
      path.resolve(process.cwd(), 'resources/gemini-web/extension/background.js')
    )

    // 1. Standalone /usage and /u/0/usage pages must not emit RATE_LIMIT_BANNER from observer.
    document.body.innerHTML =
      '<div role="alert">You have reached your usage limit. Try again later.</div>'
    const usagePageEmitted: unknown[] = []
    for (const usageHref of [
      'https://gemini.google.com/usage',
      'https://gemini.google.com/u/0/usage'
    ]) {
      const fakeUsageDoc = new Proxy(document, {
        get(target, prop) {
          if (prop === 'location') {
            return new URL(usageHref)
          }
          if (prop === 'URL') {
            return usageHref
          }
          const value = Reflect.get(target, prop)
          return typeof value === 'function' ? value.bind(target) : value
        }
      })
      const obs = usageApi.createRateLimitBannerObserver({
        doc: fakeUsageDoc,
        domApi,
        debounceMs: 0,
        onBanner: (ev) => usagePageEmitted.push(ev)
      })
      expect(obs.scan()).toBeNull()
      obs.stop()
    }
    expect(usagePageEmitted).toHaveLength(0)

    // 2. Background tab router blocks usage-probe tabs (both /usage and fallback /app) and /usage URLs,
    //    scopes RATE_LIMIT_BANNER during active stream, and still forwards genuine chat-tab banners.
    expect(bgApi.isUsagePageUrl('https://gemini.google.com/usage')).toBe(true)
    expect(bgApi.isUsagePageUrl('https://gemini.google.com/u/1/usage')).toBe(true)
    expect(bgApi.isUsagePageUrl('https://gemini.google.com/app')).toBe(false)

    const router = bgApi.createTabStreamRouter({ isUsageTab: (tabId) => tabId === 901 })
    expect(
      router.shouldForwardEvent(
        'RATE_LIMIT_BANNER',
        { bannerText: 'You have reached your usage limit', accountHint: 'acct:aaaa1111bbbb2222' },
        901,
        'https://gemini.google.com/app'
      )
    ).toBe(false)
    expect(
      router.shouldForwardEvent(
        'SAFETY_WALL',
        { wall: 'auth_wall' },
        901,
        'https://gemini.google.com/usage'
      )
    ).toBe(false)
    expect(
      router.shouldForwardEvent(
        'RATE_LIMIT_BANNER',
        { bannerText: 'You have reached your usage limit', accountHint: 'acct:aaaa1111bbbb2222' },
        202,
        'https://gemini.google.com/u/0/usage'
      )
    ).toBe(false)
    expect(
      router.shouldForwardEvent(
        'RATE_LIMIT_BANNER',
        { bannerText: 'You have reached your usage limit', accountHint: 'acct:bbbb3333cccc4444' },
        101,
        'https://gemini.google.com/app/conv-b'
      )
    ).toBe(true)
    router.beginStream({ sessionId: 's-b', requestId: 'req-b', tabId: 101 })
    expect(
      router.shouldForwardEvent(
        'RATE_LIMIT_BANNER',
        { bannerText: 'You have reached your usage limit' },
        202,
        'https://gemini.google.com/app/conv-other'
      )
    ).toBe(false)
    expect(
      router.shouldForwardEvent(
        'RATE_LIMIT_BANNER',
        { bannerText: 'You have reached your usage limit' },
        101,
        'https://gemini.google.com/app/conv-b'
      )
    ).toBe(true)
    router.endStream('req-b')

    // 3. Direct IPC runtime subscription defense: bound to B with 12% snapshot, an account-A banner must not switch or overwrite B.
    const hintA = 'acct:aaaa1111bbbb2222'
    const hintB = 'acct:bbbb3333cccc4444'
    const runtimeHook: { emit: ((ev: GeminiWebEngineEvent) => void) | null } = { emit: null }
    const usageService = new GeminiWebUsageService({
      accountKey: hintB,
      fetcher: async () => ({
        sourcePath: '/usage',
        status: 'ok',
        usedPercent: 12,
        accountHint: hintB
      })
    })
    await usageService.manualRefresh()
    expect(usageService.getSnapshot()?.accountKey).toBe(hintB)
    expect(usageService.getSnapshot()?.usedPercent).toBe(12)

    const fakeEngine = {
      subscribe: (listener: (ev: GeminiWebEngineEvent) => void) => {
        runtimeHook.emit = listener
        return () => {
          runtimeHook.emit = null
        }
      }
    }
    const unsubRuntime = subscribeWebAdapterEngineEvents({
      engine: fakeEngine,
      usageService,
      eventBuffer: createRequestEventBuffer(
        () => false,
        () => undefined
      ),
      getLastHealth: () => null,
      platform: 'win32',
      now: () => 2_000_000,
      syncUsageAccountHint: (hint) => {
        if (hint) {
          usageService.setAccountKey(hint)
        }
      }
    })
    runtimeHook.emit?.({
      type: 'rate_limit_banner',
      text: 'You have reached your usage limit',
      accountHint: hintA
    })
    expect(usageService.getAccountKey()).toBe(hintB)
    expect(usageService.getSnapshot()?.accountKey).toBe(hintB)
    expect(usageService.getSnapshot()?.usedPercent).toBe(12)
    expect(usageService.getSnapshot()?.status).toBe('ok')
    unsubRuntime()

    // 4. End-to-end engine + adapter defense: bound to B (12%), account-A banner does not switch, overwrite, or trip circuit;
    //    genuine account-B banner trips circuit and updates B to limited.
    const dir = await makeTempDir()
    const nowMs = 3_000_000
    const mock = createMockTransport(async (type) => {
      if (type === 'PAGE_INSPECT') {
        return { ok: true, accountHint: hintB, currentMode: 'fast', deepResearchEnabled: false }
      }
      if (type === 'FETCH_USAGE') {
        return {
          ok: true,
          status: 'ok',
          sourcePath: '/usage',
          usedPercent: 12,
          accountHint: hintB
        }
      }
      return { ok: true }
    })
    const store = new GeminiWebStateStore({ userDataDir: dir, now: () => nowMs })
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      store,
      now: () => nowMs,
      transport: mock.transport,
      windowHelper: createMockWindowHelper()
    })
    const adapter = new GeminiWebIpcAdapter({
      userDataDir: dir,
      engine,
      now: () => nowMs,
      registerImageReader: () => undefined,
      resetImageReader: () => undefined
    })
    await adapter.acceptConsent()
    await adapter.runHealthCheck({ clearCircuit: false })
    const bRefresh = await adapter.refreshOfficialUsage()
    expect(bRefresh.ok).toBe(true)
    expect(adapter.getOfficialUsage()?.accountKey).toBe(hintB)
    expect(adapter.getOfficialUsage()?.usedPercent).toBe(12)

    mock.emit({
      requestId: 'evt-other-acct-limit',
      sessionId: 'mock-session',
      seq: 1,
      type: 'RATE_LIMIT_BANNER',
      payload: { bannerText: 'You have reached your usage limit', accountHint: hintA }
    })
    await Promise.resolve()
    await Promise.resolve()
    expect((await engine.getStatus()).circuitTripped).toBe(false)
    expect(adapter.getOfficialUsage()?.accountKey).toBe(hintB)
    expect(adapter.getOfficialUsage()?.usedPercent).toBe(12)
    expect(adapter.getOfficialUsage()?.status).toBe('ok')

    mock.emit({
      requestId: 'evt-chat-acct-limit',
      sessionId: 'mock-session',
      seq: 2,
      type: 'RATE_LIMIT_BANNER',
      payload: { bannerText: 'You have reached your usage limit', accountHint: hintB }
    })
    await vi.waitFor(async () => {
      expect((await engine.getStatus()).circuitTripped).toBe(true)
    })
    expect(adapter.getOfficialUsage()?.accountKey).toBe(hintB)
    expect(adapter.getOfficialUsage()?.status).toBe('limited')

    await adapter.dispose()

    // 5. Valid consent WITHOUT prior health check: first official usage refresh binds B on both usageService and engine;
    //    an account-A RATE_LIMIT_BANNER must not bind A, trip circuit, or overwrite B; account-B banner trips circuit normally.
    const dir2 = await makeTempDir()
    const mock2 = createMockTransport(async (type) => {
      if (type === 'FETCH_USAGE') {
        return {
          ok: true,
          status: 'ok',
          sourcePath: '/usage',
          usedPercent: 12,
          accountHint: hintB
        }
      }
      return { ok: true }
    })
    const store2 = new GeminiWebStateStore({ userDataDir: dir2, now: () => nowMs })
    const engine2 = new GeminiWebBridgeEngine({
      userDataDir: dir2,
      store: store2,
      now: () => nowMs,
      transport: mock2.transport,
      windowHelper: createMockWindowHelper()
    })
    const adapter2 = new GeminiWebIpcAdapter({
      userDataDir: dir2,
      engine: engine2,
      now: () => nowMs,
      registerImageReader: () => undefined,
      resetImageReader: () => undefined
    })
    await adapter2.acceptConsent()
    // Intentionally skip runHealthCheck — first binding happens directly via manual official usage refresh.
    const firstRefreshB = await adapter2.refreshOfficialUsage()
    expect(firstRefreshB.ok).toBe(true)
    expect(adapter2.getOfficialUsage()?.accountKey).toBe(hintB)
    expect(adapter2.getOfficialUsage()?.usedPercent).toBe(12)

    mock2.emit({
      requestId: 'evt-no-health-other-acct-limit',
      sessionId: 'mock-session',
      seq: 1,
      type: 'RATE_LIMIT_BANNER',
      payload: { bannerText: 'You have reached your usage limit', accountHint: hintA }
    })
    await Promise.resolve()
    await Promise.resolve()
    expect((await engine2.getStatus()).circuitTripped).toBe(false)
    expect(adapter2.getOfficialUsage()?.accountKey).toBe(hintB)
    expect(adapter2.getOfficialUsage()?.usedPercent).toBe(12)
    expect(adapter2.getOfficialUsage()?.status).toBe('ok')

    mock2.emit({
      requestId: 'evt-no-health-chat-acct-limit',
      sessionId: 'mock-session',
      seq: 2,
      type: 'RATE_LIMIT_BANNER',
      payload: { bannerText: 'You have reached your usage limit', accountHint: hintB }
    })
    await vi.waitFor(async () => {
      expect((await engine2.getStatus()).circuitTripped).toBe(true)
    })
    expect(adapter2.getOfficialUsage()?.accountKey).toBe(hintB)
    expect(adapter2.getOfficialUsage()?.status).toBe('limited')

    await adapter2.dispose()

    // 6. Interleaved no-account health check & unchanged recovery during in-flight first FETCH_USAGE must not
    //    invalidate engine account binding; explicit revoke/re-accept still invalidates stale in-flight usage.
    const dir3 = await makeTempDir()
    const hook3: { releaseUsage: ((payload: Record<string, unknown>) => void) | null } = {
      releaseUsage: null
    }
    const mock3 = createMockTransport(async (type) => {
      if (type === 'FETCH_USAGE') {
        return new Promise<Record<string, unknown>>((resolve) => {
          hook3.releaseUsage = resolve
        })
      }
      if (type === 'HEALTH_CHECK') {
        return { ok: true, status: 'ready', verified: true }
      }
      return { ok: true }
    })
    const store3 = new GeminiWebStateStore({ userDataDir: dir3, now: () => nowMs })
    const engine3 = new GeminiWebBridgeEngine({
      userDataDir: dir3,
      store: store3,
      now: () => nowMs,
      transport: mock3.transport,
      windowHelper: createMockWindowHelper()
    })
    const adapter3 = new GeminiWebIpcAdapter({
      userDataDir: dir3,
      engine: engine3,
      now: () => nowMs,
      registerImageReader: () => undefined,
      resetImageReader: () => undefined
    })
    await adapter3.acceptConsent()

    const pendingRefreshB = adapter3.refreshOfficialUsage()
    await vi.waitFor(() => {
      expect(hook3.releaseUsage).not.toBeNull()
    })
    // Complete both a no-account health check and an unchanged recovery while FETCH_USAGE is still in flight.
    await adapter3.runHealthCheck({ clearCircuit: false })
    await engine3.checkRecoveryAndAutoHide()

    if (!hook3.releaseUsage) {
      throw new Error('releaseUsage3 not captured')
    }
    hook3.releaseUsage({
      ok: true,
      status: 'ok',
      sourcePath: '/usage',
      usedPercent: 12,
      accountHint: hintB
    })
    const interleavedRefresh = await pendingRefreshB
    expect(interleavedRefresh.ok).toBe(true)
    expect(adapter3.getOfficialUsage()?.accountKey).toBe(hintB)

    mock3.emit({
      requestId: 'evt-interleaved-other-acct-limit',
      sessionId: 'mock-session',
      seq: 1,
      type: 'RATE_LIMIT_BANNER',
      payload: { bannerText: 'You have reached your usage limit', accountHint: hintA }
    })
    await Promise.resolve()
    await Promise.resolve()
    expect((await engine3.getStatus()).circuitTripped).toBe(false)
    expect(adapter3.getOfficialUsage()?.accountKey).toBe(hintB)
    expect(adapter3.getOfficialUsage()?.status).toBe('ok')

    mock3.emit({
      requestId: 'evt-interleaved-chat-acct-limit',
      sessionId: 'mock-session',
      seq: 2,
      type: 'RATE_LIMIT_BANNER',
      payload: { bannerText: 'You have reached your usage limit', accountHint: hintB }
    })
    await vi.waitFor(async () => {
      expect((await engine3.getStatus()).circuitTripped).toBe(true)
    })
    expect(adapter3.getOfficialUsage()?.status).toBe('limited')

    await adapter3.dispose()

    // Explicit revoke + re-accept while a usage fetch is in flight must invalidate stale binding.
    const dir4 = await makeTempDir()
    const hook4: {
      releaseUsage: ((payload: Record<string, unknown>) => void) | null
      emitEvent: ((env: GeminiWebEnvelope) => void) | null
    } = {
      releaseUsage: null,
      emitEvent: null
    }
    const engine4 = new GeminiWebBridgeEngine({
      userDataDir: dir4,
      now: () => nowMs,
      hostFactory: async (hostOpts) => {
        hook4.emitEvent = hostOpts.wsServerOptions?.onEvent ?? null
        let authed = true
        const server = createMockWsServer(
          () => authed,
          async (type) => {
            if (type === 'FETCH_USAGE') {
              return new Promise<Record<string, unknown>>((resolve) => {
                hook4.releaseUsage = resolve
              })
            }
            return { ok: true, models: [], modes: [] }
          }
        )
        return {
          ok: true as const,
          browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
          profileDir: dir4,
          extensionRuntimeDir: dir4,
          wsServer: server,
          windowHelper: createMockWindowHelper(),
          sessionId: 'ws-f05-reconsent',
          extensionOrigin: 'chrome-extension://test',
          shutdown: async () => {
            authed = false
          }
        }
      }
    })
    await engine4.acceptConsent()
    const staleUsageFetch = engine4.fetchOfficialUsage()
    await vi.waitFor(() => {
      expect(hook4.releaseUsage).not.toBeNull()
    })
    await engine4.revokeConsent()
    await engine4.acceptConsent()
    if (!hook4.releaseUsage) {
      throw new Error('releaseUsage4 not captured')
    }
    hook4.releaseUsage({
      ok: true,
      status: 'ok',
      sourcePath: '/usage',
      usedPercent: 12,
      accountHint: hintB
    })
    await staleUsageFetch
    // Reconnect mock host after revokeConsent's disconnect without binding any account.
    await engine4.listControls()
    // Engine remains unbound after revoke/re-accept, so account A banner still binds and trips normally.
    if (!hook4.emitEvent) {
      throw new Error('emitHostEvent4 not captured')
    }
    hook4.emitEvent({
      requestId: 'evt-after-reconsent-limit',
      sessionId: 'mock-session',
      seq: 3,
      type: 'RATE_LIMIT_BANNER',
      payload: { bannerText: 'You have reached your usage limit', accountHint: hintA }
    })
    await vi.waitFor(async () => {
      expect((await engine4.getStatus()).circuitTripped).toBe(true)
    })

    await engine4.dispose()
  })
})
