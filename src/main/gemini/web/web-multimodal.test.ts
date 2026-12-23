import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ATTACHMENT_CHUNK_BYTES } from './attachment-store'
import { GEMINI_IMAGE_PREFIX, handleGeminiImageRequest } from './gemini-image-protocol'
import {
  GeminiWebBridgeEngine,
  type GeminiWebEngineEvent,
  type GeminiWebEngineTransport,
  type GeminiWebWindowControl
} from './web-engine'
import { GeminiWebStateStore } from './web-store'
import type { GeminiWebEnvelope } from './ws-protocol'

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

const createdDirs: string[] = []

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-web-multimodal-'))
  createdDirs.push(dir)
  return dir
}

function createMockTransport(handler: RequestHandler): {
  transport: GeminiWebEngineTransport
  emitEvent: (type: string, payload: Record<string, unknown>) => void
  sentCalls: { type: string; payload: Record<string, unknown> }[]
  closeSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
  setConnected: (connected: boolean) => void
} {
  let connected = true
  let seq = 0
  const listeners = new Set<(env: GeminiWebEnvelope) => void>()
  const sentCalls: { type: string; payload: Record<string, unknown> }[] = []
  const closeSpy = vi.fn(async () => {
    connected = false
  })

  const transport: GeminiWebEngineTransport = {
    isConnected: () => connected,
    close: closeSpy,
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
    closeSpy,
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

function createMockWindowHelper(): {
  windowHelper: GeminiWebWindowControl
  showSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
  hideSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
} {
  const showSpy = vi.fn(async () => undefined)
  const hideSpy = vi.fn(async () => undefined)
  return {
    windowHelper: { show: showSpy, hide: hideSpy },
    showSpy,
    hideSpy
  }
}

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('GeminiWebBridgeEngine multimodal & Stage 2D integration', () => {
  it('按 512 KiB 分块上传本地附件，经 WAIT_ATTACHMENTS_READY 就绪后再发送 SEND_PROMPT', async () => {
    const dir = await makeTempDir()
    const filePath = join(dir, 'sample-photo.png')
    // 2 * 512 KiB + 128 KiB = 3 chunks
    const fileBytes = Buffer.alloc(ATTACHMENT_CHUNK_BYTES * 2 + 128 * 1024, 0x41)
    fileBytes.set(PNG_SAMPLE, 0)
    await writeFile(filePath, fileBytes)

    let clock = 2_000_000
    const receivedChunkLengths: number[] = []
    const mock = createMockTransport((type, payload) => {
      if (type === 'UPLOAD_CHUNK') {
        const chunkBuf = Buffer.from(String(payload.dataBase64), 'base64')
        receivedChunkLengths.push(chunkBuf.byteLength)
        return { ok: true }
      }
      if (type === 'UPLOAD_COMMIT') {
        return { ok: true }
      }
      if (type === 'WAIT_ATTACHMENTS_READY') {
        expect(payload.expectedCount).toBe(1)
        return { ok: true }
      }
      if (type === 'SEND_PROMPT') {
        return { ok: true, text: '已收到图片附件' }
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
      sessionId: 's-attach',
      text: '请分析这张图片',
      attachments: [filePath]
    })

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.text).toBe('已收到图片附件')
    }
    expect(receivedChunkLengths).toEqual([
      ATTACHMENT_CHUNK_BYTES,
      ATTACHMENT_CHUNK_BYTES,
      128 * 1024
    ])
    const callTypes = mock.sentCalls.map((c) => c.type)
    expect(callTypes).toEqual([
      'UPLOAD_CHUNK',
      'UPLOAD_CHUNK',
      'UPLOAD_CHUNK',
      'UPLOAD_COMMIT',
      'WAIT_ATTACHMENTS_READY',
      'SEND_PROMPT'
    ])
  })

  it('附件就绪校验失败时阻断 SEND_PROMPT，且不写入 WAL、不消耗冷却', async () => {
    const dir = await makeTempDir()
    const filePath = join(dir, 'doc.txt')
    await writeFile(filePath, 'hello attachment', 'utf8')

    let readyShouldFail = true
    const clock = 3_000_000
    const mock = createMockTransport((type) => {
      if (type === 'UPLOAD_CHUNK' || type === 'UPLOAD_COMMIT') {
        return { ok: true }
      }
      if (type === 'WAIT_ATTACHMENTS_READY') {
        return readyShouldFail
          ? { ok: false, errorCode: 'attachment_not_ready', detail: 'preview chip still loading' }
          : { ok: true }
      }
      if (type === 'SEND_PROMPT') {
        return { ok: true, text: '重试发送成功' }
      }
      return { ok: true }
    })

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => clock,
      transport: mock.transport
    })
    await engine.acceptConsent()

    const failed = await engine.sendMessage({
      sessionId: 's-fail-attach',
      text: '带着附件发消息',
      attachments: [filePath]
    })
    expect(failed.ok).toBe(false)
    if (!failed.ok) {
      expect(failed.error.code).toBe('attachment_not_ready')
    }
    expect(mock.sentCalls.some((c) => c.type === 'SEND_PROMPT')).toBe(false)

    const statusAfterFail = await engine.getStatus()
    expect(statusAfterFail.state.activeWal).toBeNull()
    expect(statusAfterFail.cooldownRemainingMs).toBe(0)

    // Since cooldown was not consumed, an immediate retry without advancing clock succeeds.
    readyShouldFail = false
    const retried = await engine.sendMessage({
      sessionId: 's-fail-attach',
      text: '带着附件发消息',
      attachments: [filePath]
    })
    expect(retried.ok).toBe(true)
  })

  it('STREAM_DONE 返回 generatedImageUrls 时抓回 PNG/WebP 落盘为自定义协议 URL，单图失败不阻断文本回复', async () => {
    const dir = await makeTempDir()
    const pngRemote = 'https://lh3.googleusercontent.com/rd-gg-dl/sample-1'
    const webpRemote = 'https://lh3.googleusercontent.com/rd-gg-dl/sample-2'
    const brokenRemote = 'https://lh3.googleusercontent.com/rd-gg-dl/broken-3'

    const mock = createMockTransport((type, payload) => {
      if (type === 'SEND_PROMPT') {
        mock.emitEvent('STREAM_DELTA', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          delta: '这是为你生成的两张图。'
        })
        mock.emitEvent('STREAM_DONE', {
          sessionId: payload.sessionId,
          requestId: payload.requestId,
          text: '这是为你生成的两张图。',
          generatedImageUrls: [` ${pngRemote} `, brokenRemote, pngRemote]
        })
        return {
          ok: true,
          text: '这是为你生成的两张图。',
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
        return { ok: false, errorCode: 'image_fetch_failed', detail: 'HTTP 403' }
      }
      return { ok: true }
    })

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => 4_000_000,
      transport: mock.transport
    })
    await engine.acceptConsent()

    const res = await engine.sendMessage({ sessionId: 's-img', text: '画两张风景图' })
    expect(res.ok).toBe(true)
    if (!res.ok) {
      return
    }
    expect(res.text).toBe('这是为你生成的两张图。')
    expect(res.generatedImageUrls).toEqual([webpRemote, pngRemote, brokenRemote])
    expect(res.generatedImages).toHaveLength(2)

    const images = res.generatedImages ?? []
    expect(images.every((img) => img.url.startsWith(GEMINI_IMAGE_PREFIX))).toBe(true)
    expect(images.every((img) => !img.url.includes('googleusercontent.com'))).toBe(true)
    expect(images.map((img) => img.mimeType).sort()).toEqual(['image/png', 'image/webp'])

    // Verify files are persisted on disk and readable through the custom protocol handler.
    const store = engine.getAttachmentStore()
    for (const img of images) {
      const response = await handleGeminiImageRequest(new Request(img.url), store)
      expect(response.status).toBe(200)
      expect(response.headers.get('Content-Type')).toBe(img.mimeType)
      const body = new Uint8Array(await response.arrayBuffer())
      expect(body.byteLength).toBe(img.sizeBytes)
    }
  })

  it('支持 INTERACTIVE_CARDS 推送事件、scanInteractiveCards 与 clickInteractiveCard（成功与过期/缺失报错）', async () => {
    const dir = await makeTempDir()
    const events: GeminiWebEngineEvent[] = []
    const mock = createMockTransport((type, payload) => {
      if (type === 'SCAN_CARDS') {
        return {
          ok: true,
          cards: [
            {
              cardId: 'card-plan-1',
              sessionId: payload.sessionId,
              kind: 'research_plan',
              title: '深度研究计划',
              actions: [
                { actionId: 'start', label: '开始研究' },
                { actionId: 'edit', label: '修改计划' }
              ],
              hasCustomInput: true
            }
          ]
        }
      }
      if (type === 'CLICK_CARD') {
        if (payload.cardId === 'card-plan-1' && payload.actionId === 'start') {
          return { ok: true, cardId: 'card-plan-1', actionId: 'start', kind: 'research_plan' }
        }
        if (payload.cardId === 'card-expired-1') {
          return { ok: false, errorCode: 'card_expired', detail: 'DOM node detached' }
        }
        return { ok: false, errorCode: 'card_action_not_found', detail: 'button missing' }
      }
      return { ok: true }
    })

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      transport: mock.transport
    })
    await engine.acceptConsent()
    engine.subscribe((event) => {
      events.push(event)
    })

    mock.emitEvent('INTERACTIVE_CARDS', {
      sessionId: 's-cards',
      requestId: 'req-cards-1',
      cards: [
        {
          cardId: 'card-opt-1',
          kind: 'options',
          title: '选择风格',
          actions: [{ actionId: 'a1', label: '简洁' }],
          hasCustomInput: false
        }
      ]
    })
    await Promise.resolve()

    const cardEvent = events.find((e) => e.type === 'interactive_cards')
    expect(cardEvent).toBeDefined()
    if (cardEvent?.type === 'interactive_cards') {
      expect(cardEvent.sessionId).toBe('s-cards')
      expect(cardEvent.requestId).toBe('req-cards-1')
      expect(cardEvent.cards).toHaveLength(1)
      expect(cardEvent.cards[0]?.cardId).toBe('card-opt-1')
    }

    const scanned = await engine.scanInteractiveCards('s-cards')
    expect(scanned.ok).toBe(true)
    if (scanned.ok) {
      expect(scanned.cards).toHaveLength(1)
      expect(scanned.cards[0]?.kind).toBe('research_plan')
      expect(scanned.cards[0]?.hasCustomInput).toBe(true)
    }

    const clicked = await engine.clickInteractiveCard({
      cardId: 'card-plan-1',
      sessionId: 's-cards',
      actionId: 'start',
      customInputText: '重点对比 2026 数据'
    })
    expect(clicked).toEqual({
      ok: true,
      cardId: 'card-plan-1',
      actionId: 'start',
      kind: 'research_plan'
    })

    const expired = await engine.clickInteractiveCard({
      cardId: 'card-expired-1',
      sessionId: 's-cards',
      actionId: 'start'
    })
    expect(expired.ok).toBe(false)
    if (!expired.ok) {
      expect(expired.error.code).toBe('card_expired')
    }

    const missing = await engine.clickInteractiveCard({
      cardId: 'card-unknown',
      sessionId: 's-cards',
      actionId: 'missing'
    })
    expect(missing.ok).toBe(false)
    if (!missing.ok) {
      expect(missing.error.code).toBe('card_action_not_found')
    }
  })

  it('验证墙熔断后打开窗口并检查恢复：blocked 保持打开、ready 自动重置熔断并藏回、browser_rejected 立即断开', async () => {
    const dir = await makeTempDir()
    const events: GeminiWebEngineEvent[] = []
    let recoveryPayload: Record<string, unknown> = {
      status: 'blocked',
      wallCode: 'captcha',
      detail: 'captcha visible'
    }
    const mock = createMockTransport((type) => {
      if (type === 'CHECK_RECOVERY') {
        return recoveryPayload
      }
      if (type === 'SEND_PROMPT') {
        return { ok: true, text: '恢复后正常回复' }
      }
      return { ok: true }
    })
    const { windowHelper, showSpy, hideSpy } = createMockWindowHelper()

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => 5_000_000,
      transport: mock.transport,
      windowHelper
    })
    await engine.acceptConsent()
    engine.subscribe((event) => {
      events.push(event)
    })

    // 1. Safety wall trips circuit, user opens browser window for manual verification.
    mock.emitEvent('SAFETY_WALL', { code: 'captcha', detail: 'reCAPTCHA triggered' })
    await vi.waitFor(async () => {
      expect((await engine.getStatus()).circuitTripped).toBe(true)
    })
    const opened = await engine.openBrowserWindowForVerification()
    expect(opened.ok).toBe(true)
    expect(showSpy).toHaveBeenCalledTimes(1)

    // 2. Still blocked: keep window open, do not reset circuit.
    const blockedRes = await engine.checkRecoveryAndAutoHide()
    expect(blockedRes).toMatchObject({ ok: true, status: 'blocked', autoHidden: false })
    expect(hideSpy).not.toHaveBeenCalled()
    expect((await engine.getStatus()).circuitTripped).toBe(true)

    // 3. Ready: reset circuit, auto-hide window, emit page_recovery, allow sending again.
    recoveryPayload = { status: 'ready' }
    const readyRes = await engine.checkRecoveryAndAutoHide()
    expect(readyRes).toEqual({ ok: true, status: 'ready', autoHidden: true })
    expect(hideSpy).toHaveBeenCalledTimes(1)
    expect((await engine.getStatus()).circuitTripped).toBe(false)
    expect(
      events.some(
        (e) => e.type === 'page_recovery' && e.status === 'ready' && e.autoHidden === true
      )
    ).toBe(true)

    const afterRecovery = await engine.sendMessage({ sessionId: 's-ok', text: '继续对话' })
    expect(afterRecovery.ok).toBe(true)

    // 4. browser_rejected during recovery check: trip circuit and immediately disconnect transport.
    recoveryPayload = { status: 'browser_rejected', detail: 'automation browser blocked' }
    const rejectedRes = await engine.checkRecoveryAndAutoHide()
    expect(rejectedRes.ok).toBe(false)
    if (!rejectedRes.ok) {
      expect(rejectedRes.status).toBe('browser_rejected')
      expect(rejectedRes.disconnected).toBe(true)
      expect(rejectedRes.error.code).toBe('browser_rejected')
    }
    expect(mock.closeSpy).toHaveBeenCalledTimes(1)
    const statusAfterReject = await engine.getStatus()
    expect(statusAfterReject.circuitTripped).toBe(true)
    expect(statusAfterReject.connected).toBe(false)
    expect(events.some((e) => e.type === 'page_recovery' && e.status === 'browser_rejected')).toBe(
      true
    )
  })

  it('收到 SAFETY_WALL(browser_rejected) 推送时立即熔断并断开连接', async () => {
    const dir = await makeTempDir()
    const events: GeminiWebEngineEvent[] = []
    const mock = createMockTransport(() => ({ ok: true }))
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => 6_000_000,
      transport: mock.transport
    })
    await engine.getStatus()
    engine.subscribe((event) => {
      events.push(event)
    })

    mock.emitEvent('SAFETY_WALL', {
      code: 'browser_rejected',
      detail: 'This browser or app may not be secure'
    })

    await vi.waitFor(async () => {
      const status = await engine.getStatus()
      expect(status.circuitTripped).toBe(true)
      expect(status.connected).toBe(false)
    })
    expect(mock.closeSpy).toHaveBeenCalledTimes(1)
    expect(
      events.some((e) => e.type === 'safety_wall' && e.error.code === 'browser_rejected')
    ).toBe(true)
  })

  it('未签署同意书或已熔断时拦截 scanInteractiveCards 与 clickInteractiveCard，且藏窗失败时不虚报 autoHidden', async () => {
    const dir = await makeTempDir()
    const hideSpy = vi.fn(async () => ({ ok: false, error: 'window_not_found' }))
    const mock = createMockTransport((type) => {
      if (type === 'CHECK_RECOVERY') {
        return { status: 'ready' }
      }
      return { ok: true, cards: [] }
    })
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => 7_000_000,
      transport: mock.transport,
      windowHelper: { show: vi.fn(async () => ({ ok: true })), hide: hideSpy }
    })

    // Without consent: both card operations fail with consent_required and zero transport calls.
    const noConsentScan = await engine.scanInteractiveCards('s-guard')
    expect(noConsentScan.ok).toBe(false)
    if (!noConsentScan.ok) {
      expect(noConsentScan.error.code).toBe('consent_required')
    }
    const noConsentClick = await engine.clickInteractiveCard({
      cardId: 'c1',
      sessionId: 's-guard',
      actionId: 'go'
    })
    expect(noConsentClick.ok).toBe(false)
    if (!noConsentClick.ok) {
      expect(noConsentClick.error.code).toBe('consent_required')
    }
    expect(mock.sentCalls).toHaveLength(0)

    // After consent + circuit tripped: blocked with circuit_tripped.
    await engine.acceptConsent()
    mock.emitEvent('SAFETY_WALL', { code: 'captcha', detail: 'verify' })
    await vi.waitFor(async () => {
      expect((await engine.getStatus()).circuitTripped).toBe(true)
    })
    const trippedScan = await engine.scanInteractiveCards('s-guard')
    expect(trippedScan.ok).toBe(false)
    if (!trippedScan.ok) {
      expect(trippedScan.error.code).toBe('circuit_tripped')
    }

    // Recovery succeeds on page, but windowHelper.hide() returns { ok: false } -> autoHidden must be false.
    const recovered = await engine.checkRecoveryAndAutoHide()
    expect(recovered).toEqual({ ok: true, status: 'ready', autoHidden: false })
    expect(hideSpy).toHaveBeenCalledTimes(1)
  })

  it('缺陷 3：会话 A 已绑定 tab 1，新会话 B 带附件发送时上传/等待就绪/正文全量透传锚点并路由到新建 tab 2，tab 1 零串话', async () => {
    const bg = loadBgModule()
    const dir = await makeTempDir()
    const filePath = join(dir, 'isolated.png')
    await writeFile(filePath, PNG_SAMPLE)
    const tabCalls: { tabId: number; type: string; payload: Record<string, unknown> }[] = []
    await withMockChrome(async () => {
      const tabs = [
        { id: 1, active: true, url: 'https://gemini.google.com/app/conv-a', status: 'complete' }
      ]
      setChromeTabs({
        query: vi.fn(async () => [...tabs]),
        create: vi.fn(async ({ url }: { url: string }) => {
          const created = { id: 2, active: false, url, status: 'complete' }
          tabs.push(created)
          return created
        }),
        sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
          const payload = isPlainRecord(msg.payload) ? msg.payload : {}
          tabCalls.push({ tabId, type: String(msg.type), payload })
          if (msg.type === 'PAGE_INSPECT') {
            return { ok: true, pageReady: true }
          }
          if (msg.type === 'SEND_PROMPT') {
            return {
              ok: true,
              text: `reply-tab-${tabId}`,
              webUrl: `https://gemini.google.com/app/conv-${tabId}`
            }
          }
          return { ok: true }
        })
      })

      // Bind session A to tab 1 first via real background.js.
      await bg.handleTabCommand(
        {
          type: 'SEND_PROMPT',
          requestId: 'ws-a',
          sessionId: 'sess-a',
          payload: { sessionId: 'sess-a', requestId: 'req-a', text: 'hello A' }
        },
        () => true
      )
      tabCalls.length = 0

      let clock = 8_000_000
      const mock = createMockTransport(async (type, payload) => {
        let reply: Record<string, unknown> = { ok: false }
        await bg.handleTabCommand(
          { type, requestId: `ws-${type}`, sessionId: String(payload.sessionId ?? ''), payload },
          (_t, p) => {
            reply = p
            return true
          }
        )
        return reply
      })
      const engine = new GeminiWebBridgeEngine({
        userDataDir: dir,
        now: () => clock,
        transport: mock.transport
      })
      await engine.acceptConsent()
      const resB = await engine.sendMessage({
        sessionId: 'sess-b',
        text: 'analyze attachment on B',
        attachments: [filePath]
      })
      expect(resB.ok).toBe(true)

      const bCommands = ['UPLOAD_CHUNK', 'UPLOAD_COMMIT', 'WAIT_ATTACHMENTS_READY', 'SEND_PROMPT']
      for (const cmd of bCommands) {
        const matched = tabCalls.filter((c) => c.type === cmd)
        expect(matched.length).toBeGreaterThanOrEqual(1)
        for (const call of matched) {
          expect(call.tabId).toBe(2)
          expect(call.payload.sessionId).toBe('sess-b')
          expect(call.payload.requireNewConversation).toBe(true)
        }
      }
      expect(tabCalls.some((c) => c.tabId === 1)).toBe(false)
      await engine.dispose()
    })
  })

  it('缺陷 7(b)：发送准备阶段抛错后释放单飞锁且 inFlight=false，后续发送正常进入', async () => {
    const dir = await makeTempDir()
    const filePath = join(dir, 'boom.png')
    await writeFile(filePath, PNG_SAMPLE)
    let clock = 9_000_000
    const mock = createMockTransport((type) =>
      type === 'SEND_PROMPT' ? { ok: true, text: 'recovered send' } : { ok: true }
    )
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => clock,
      transport: mock.transport
    })
    await engine.acceptConsent()
    const uploadSpy = vi
      .spyOn(engine.getAttachmentStore(), 'uploadLocalFiles')
      .mockRejectedValueOnce(new Error('unexpected prep crash'))

    const failed = await engine.sendMessage({
      sessionId: 'sess-prep-throw',
      text: 'will throw in prep',
      attachments: [filePath]
    })
    uploadSpy.mockRestore()
    expect(failed.ok).toBe(false)
    expect((await engine.getStatus()).inFlight).toBe(false)

    clock += 3_000
    const next = await engine.sendMessage({
      sessionId: 'sess-prep-next',
      text: 'next send succeeds'
    })
    expect(next).toMatchObject({ ok: true, text: 'recovered send' })
    await engine.dispose()
  })

  type BgModule = {
    waitForTabContentReady: (
      tabId: number,
      timeoutMs?: number,
      initialTab?: Record<string, unknown> | null
    ) => Promise<{ ok: boolean; detail?: string }>
    handleTabCommand: (
      msg: Record<string, unknown>,
      sendReply: (type: string, payload: Record<string, unknown>, requestId?: string) => boolean
    ) => Promise<void>
  }
  const loadBgModule = (): BgModule => {
    const req = createRequire(import.meta.url)
    const bgPath = resolve(process.cwd(), 'resources/gemini-web/extension/background.js')
    delete req.cache[req.resolve(bgPath)]
    const mod: BgModule = req(bgPath)
    return mod
  }
  const invokeBg = async (
    bg: BgModule,
    type: string,
    payload: Record<string, unknown>,
    sessionId = String(payload.sessionId ?? '')
  ): Promise<Record<string, unknown>> => {
    let reply: Record<string, unknown> = { ok: false }
    await bg.handleTabCommand(
      { type, requestId: `ws-${type}-${Math.random()}`, sessionId, payload },
      (_t, p) => {
        reply = p
        return true
      }
    )
    return reply
  }

  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  const setChromeTabs = (tabs: Record<string, unknown>): void => {
    Reflect.set(globalThis, 'chrome', { tabs })
  }
  const withMockChrome = async (fn: () => Promise<void>): Promise<void> => {
    const hasPrev = Object.hasOwn(globalThis, 'chrome')
    const prev: unknown = Reflect.get(globalThis, 'chrome')
    try {
      await fn()
    } finally {
      void (hasPrev
        ? Reflect.set(globalThis, 'chrome', prev)
        : Reflect.deleteProperty(globalThis, 'chrome'))
    }
  }
  const makeTab = (id: number, url: string, active = false) => ({
    id,
    active,
    url,
    status: 'complete'
  })
  const NOT_READY = { ok: false, errorCode: 'dom_mismatch', detail: 'new_tab_not_ready' }

  it('复审3-缺陷1：waitForTabContentReady 校验 pageReady，先 false 后 true 等到就绪，持续 false 超时不绑不发', async () => {
    const bg = loadBgModule()
    await withMockChrome(async () => {
      // (a) PAGE_INSPECT returns pageReady=false twice then true -> succeeds.
      let probeCount = 0
      setChromeTabs({
        sendMessage: vi.fn(async () => ({ ok: true, pageReady: (probeCount += 1) >= 3 }))
      })
      expect(await bg.waitForTabContentReady(10, 500, { id: 10, status: 'complete' })).toEqual({
        ok: true
      })
      expect(probeCount).toBe(3)

      // (b) PAGE_INSPECT stays pageReady=false -> times out with dom_mismatch/new_tab_not_ready, no bind & no SEND_PROMPT.
      const tabs = [makeTab(1, 'https://gemini.google.com/app/old', true)]
      const sendCalls: { tabId: number; type: string }[] = []
      setChromeTabs({
        query: vi.fn(async () => [...tabs]),
        create: vi.fn(async ({ url }: { url: string }) => {
          const created = makeTab(2, url)
          tabs.push(created)
          return created
        }),
        sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
          sendCalls.push({ tabId, type: String(msg.type) })
          return { ok: true, pageReady: false }
        })
      })
      const reply = await invokeBg(bg, 'SEND_PROMPT', {
        sessionId: 'sess-not-ready',
        requestId: 'biz-not-ready',
        text: 'should not send',
        requireNewConversation: true,
        tabReadyTimeoutMs: 140
      })
      expect(reply).toMatchObject({ ...NOT_READY, tabId: 2 })
      expect(sendCalls.some((c) => c.type === 'SEND_PROMPT')).toBe(false)

      // (c) Slow PAGE_INSPECT exceeding tabReadyTimeoutMs must time out on schedule even if it later resolves pageReady=true.
      const slowTabs = [makeTab(1, 'https://gemini.google.com/app/old-slow', true)]
      const slowCalls: string[] = []
      setChromeTabs({
        query: vi.fn(async () => [...slowTabs]),
        create: vi.fn(async ({ url }: { url: string }) => {
          const created = makeTab(3, url)
          slowTabs.push(created)
          return created
        }),
        remove: vi.fn(async (id: number) => {
          const idx = slowTabs.findIndex((t) => t.id === id)
          if (idx !== -1) {
            slowTabs.splice(idx, 1)
          }
        }),
        sendMessage: vi.fn(async (_tabId: number, msg: Record<string, unknown>) => {
          slowCalls.push(String(msg.type))
          await sleep(180)
          return { ok: true, pageReady: true }
        })
      })
      const startedAt = Date.now()
      const slowReply = await invokeBg(bg, 'SEND_PROMPT', {
        sessionId: 'sess-slow-probe',
        requestId: 'biz-slow-probe',
        text: 'must not send after deadline',
        requireNewConversation: true,
        tabReadyTimeoutMs: 60
      })
      expect(Date.now() - startedAt).toBeLessThan(160)
      expect(slowReply).toMatchObject({ ...NOT_READY, tabId: 3 })
      expect(slowCalls.includes('SEND_PROMPT')).toBe(false)
    })
  })

  it('复审3-缺陷2：默认握手超时 >12s 建页超时防止 >5s 建页误清草稿，模式预检第 11s 就绪正常通过', async () => {
    const dir = await makeTempDir()
    let clock = 10_000_000
    let inspectTimeoutSeen: number | undefined
    let inspectTabReadySeen: unknown
    let sendTabReadySeen: unknown
    let resolveSlowSend!: () => void
    let resolveSlowInspect!: () => void
    let markSendStarted!: () => void
    let markInspectStarted!: () => void
    const sendStarted = new Promise<void>((r) => {
      markSendStarted = r
    })
    const inspectStarted = new Promise<void>((r) => {
      markInspectStarted = r
    })
    let sendAttempt = 0
    const transport: GeminiWebEngineTransport = {
      isConnected: () => true,
      sendRequest: vi.fn(async (type, payload = {}, timeoutMs) => {
        if (type === 'SEND_PROMPT') {
          sendAttempt += 1
          sendTabReadySeen = payload.tabReadyTimeoutMs
          if (sendAttempt === 1) {
            markSendStarted()
            await new Promise<void>((r) => {
              resolveSlowSend = r
            })
            return {
              requestId: 'r-send',
              sessionId: 'ws',
              seq: 1,
              type: 'SEND_PROMPT_RESULT',
              payload: { ok: false, errorCode: 'session_anchor_mismatch' }
            }
          }
          return {
            requestId: 'r-send-2',
            sessionId: 'ws',
            seq: 4,
            type: 'SEND_PROMPT_RESULT',
            payload: { ok: true, text: 'ok after 11s inspect' }
          }
        }
        if (type === 'PAGE_INSPECT') {
          inspectTimeoutSeen = timeoutMs
          inspectTabReadySeen = payload.tabReadyTimeoutMs
          markInspectStarted()
          await new Promise<void>((r) => {
            resolveSlowInspect = r
          })
          return {
            requestId: 'r-inspect',
            sessionId: 'ws',
            seq: 2,
            type: 'PAGE_INSPECT_RESULT',
            payload: { ok: true, pageReady: true, currentMode: 'chat' }
          }
        }
        return {
          requestId: 'r-other',
          sessionId: 'ws',
          seq: 3,
          type: `${type}_RESULT`,
          payload: { ok: true }
        }
      })
    }
    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => clock,
      transport
    })
    await engine.acceptConsent()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      // (a) >5s tab creation then anchor mismatch -> must NOT resolve early at 5.5s; returns ok:false preserving draft.
      const pSlow = engine.startSendMessage({ sessionId: 'sess-slow-tab', text: 'slow new tab' })
      let settledAt5500 = false
      void pSlow.then(() => {
        settledAt5500 = true
      })
      await sendStarted
      await vi.advanceTimersByTimeAsync(5_500)
      expect(settledAt5500).toBe(false)
      resolveSlowSend()
      const slowRes = await pSlow
      expect(slowRes.ok).toBe(false)
      if (!slowRes.ok) {
        expect(slowRes.error.code).toBe('session_anchor_mismatch')
      }
      expect(sendTabReadySeen).toBe(12_000)

      // (b) Mode precheck resolving at 11s succeeds with inspect timeout 15s > tabReadyTimeoutMs 12s.
      clock += 3_000
      const pMode = engine.startSendMessage({
        sessionId: 'sess-slow-mode',
        text: 'mode ready at 11s',
        expectedMode: 'chat'
      })
      await inspectStarted
      await vi.advanceTimersByTimeAsync(11_000)
      resolveSlowInspect()
      const modeRes = await pMode
      expect(inspectTimeoutSeen).toBe(15_000)
      expect(inspectTabReadySeen).toBe(12_000)
      expect(modeRes.ok).toBe(true)
    } finally {
      vi.useRealTimers()
      await engine.dispose()
    }
  })

  it('复审3-缺陷3：大文件(>512KiB)并发 UPLOAD_CHUNK 串行化选页建页，仅建 1 个标签页且全部分块落同一 tab', async () => {
    const bg = loadBgModule()
    const dir = await makeTempDir()
    const bigBuf = Buffer.alloc(ATTACHMENT_CHUNK_BYTES * 3 + 1024, 0x41)
    bigBuf.set(PNG_SAMPLE, 0)
    const bigFile = join(dir, 'big-concurrent.png')
    await writeFile(bigFile, bigBuf)
    const chunkTabs: number[] = []
    let createCount = 0
    await withMockChrome(async () => {
      const tabs = [makeTab(1, 'https://gemini.google.com/app/conv-existing', true)]
      setChromeTabs({
        query: vi.fn(async () => [...tabs]),
        create: vi.fn(async ({ url }: { url: string }) => {
          createCount += 1
          await sleep(25)
          const created = { id: 10 + createCount, active: false, url, status: 'complete' }
          tabs.push(created)
          return created
        }),
        sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
          if (msg.type === 'UPLOAD_CHUNK') {
            chunkTabs.push(tabId)
          }
          return msg.type === 'PAGE_INSPECT' ? { ok: true, pageReady: true } : { ok: true }
        })
      })
      const mock = createMockTransport(async (type, payload) => invokeBg(bg, type, payload))
      const engine = new GeminiWebBridgeEngine({
        userDataDir: dir,
        now: () => 11_000_000,
        transport: mock.transport
      })
      await engine.acceptConsent()
      const res = await engine.sendMessage({
        sessionId: 'sess-concurrent-upload',
        text: 'upload big file',
        attachments: [bigFile]
      })
      expect(res.ok).toBe(true)
      expect(createCount).toBe(1)
      expect(chunkTabs.length).toBe(4)
      expect(new Set(chunkTabs)).toEqual(new Set([11]))
      await engine.dispose()
    })
  })

  it('复审3-缺陷4：双同 URL 标签页下附件就绪在 tab 1，关闭 tab 1 后 SEND_PROMPT 拒发并返回 no_target_tab 不串至 tab 2', async () => {
    const bg = loadBgModule()
    const dir = await makeTempDir()
    const filePath = join(dir, 'locked-tab.png')
    await writeFile(filePath, PNG_SAMPLE)
    const sendTabs: number[] = []
    await withMockChrome(async () => {
      const sameUrl = 'https://gemini.google.com/app/conv-same'
      let tabs = [
        { id: 1, active: true, url: sameUrl, status: 'complete' },
        { id: 2, active: false, url: sameUrl, status: 'complete' }
      ]
      setChromeTabs({
        query: vi.fn(async () => [...tabs]),
        sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
          if (msg.type === 'SEND_PROMPT') {
            sendTabs.push(tabId)
          }
          if (msg.type === 'WAIT_ATTACHMENTS_READY') {
            tabs = tabs.filter((t) => t.id !== 1)
          }
          return { ok: true }
        })
      })
      let sendPromptBgReply: Record<string, unknown> | null = null
      const mock = createMockTransport(async (type, payload) => {
        const reply = await invokeBg(bg, type, payload)
        if (type === 'SEND_PROMPT') {
          sendPromptBgReply = reply
        }
        return reply
      })
      const engine = new GeminiWebBridgeEngine({
        userDataDir: dir,
        now: () => 12_000_000,
        transport: mock.transport
      })
      await engine.acceptConsent()
      const res = await engine.sendMessage({
        sessionId: 'sess-lock-tab',
        text: 'must stay on tab 1',
        attachments: [filePath],
        expectedAnchor: { transcriptFingerprint: 'conv-same' }
      })
      expect(sendPromptBgReply).toMatchObject({
        ok: false,
        errorCode: 'no_target_tab',
        detail: 'attachment_tab_closed'
      })
      expect(res.ok).toBe(false)
      expect(sendTabs).toEqual([])
      await engine.dispose()
    })
  })

  it('复审3-缺陷5：首块成功建临时绑定后 UPLOAD_COMMIT 失败，关闭原页后同会话重试可重新选页', async () => {
    const bg = loadBgModule()
    await withMockChrome(async () => {
      let tabs = [{ id: 1, active: true, url: 'https://gemini.google.com/app', status: 'complete' }]
      let nextTabId = 2
      setChromeTabs({
        query: vi.fn(async () => [...tabs]),
        create: vi.fn(async ({ url }: { url: string }) => {
          const created = { id: nextTabId++, active: false, url, status: 'complete' }
          tabs.push(created)
          return created
        }),
        sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
          if (msg.type === 'UPLOAD_COMMIT') {
            return { ok: false, errorCode: 'attachment_injection_failed' }
          }
          if (msg.type === 'PAGE_INSPECT') {
            return { ok: true, pageReady: true }
          }
          return msg.type === 'SEND_PROMPT' ? { ok: true, text: `ok-on-${tabId}` } : { ok: true }
        })
      })
      const base = { sessionId: 'sess-provisional', requireNewConversation: true }
      expect(await invokeBg(bg, 'UPLOAD_CHUNK', { ...base, chunkIndex: 0 })).toMatchObject({
        ok: true,
        tabId: 1
      })
      expect(await invokeBg(bg, 'UPLOAD_COMMIT', base)).toMatchObject({
        ok: false,
        errorCode: 'attachment_injection_failed'
      })
      tabs = []
      expect(
        await invokeBg(bg, 'SEND_PROMPT', { ...base, requestId: 'req-retry', text: 'retry send' })
      ).toMatchObject({ ok: true, text: 'ok-on-2', tabId: 2 })
    })
  })

  it('复审3-缺陷6：beginWal/recordSendTimestamp 写盘期间撤权或触发熔断时绝不派发 SEND_PROMPT 且清空 WAL', async () => {
    for (const mode of ['revoke', 'circuit'] as const) {
      const dir = await makeTempDir()
      const store = new GeminiWebStateStore({ userDataDir: dir })
      await store.acceptConsent(13_000_000)
      const mockEnv = {
        requestId: 'r',
        sessionId: 'ws',
        seq: 1,
        type: 'SEND_PROMPT_RESULT',
        payload: { ok: true, text: 'should never happen' }
      }
      const sendSpy = vi.fn(async () => mockEnv)
      const engine = new GeminiWebBridgeEngine({
        userDataDir: dir,
        store,
        now: () => 13_000_000,
        transport: { isConnected: () => true, sendRequest: sendSpy }
      })
      const origRecord = store.recordSendTimestamp.bind(store)
      vi.spyOn(store, 'recordSendTimestamp').mockImplementationOnce(async (ts) => {
        await origRecord(ts)
        await (mode === 'revoke'
          ? store.revokeConsent()
          : store.tripCircuit('captcha', 'mid-wal-captcha', ts))
      })
      const res = await engine.sendMessage({ sessionId: `sess-post-wal-${mode}`, text: 'blocked' })
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.error.code).toBe(mode === 'revoke' ? 'consent_required' : 'captcha')
      }
      expect(sendSpy).toHaveBeenCalledTimes(0)
      expect((await store.load()).activeWal).toBeNull()
      await engine.dispose()
    }
  })

  it('复审5-缺陷2：握手超 16s 不盲猜提交清稿 + 锁排队耗尽期限直接失败且慢 remove 不阻塞回执', async () => {
    // (a) startSendMessage >16s without SEND_SUBMITTED must NOT blindly resolve ok:true; returns ok:false preserving draft.
    const dir = await makeTempDir()
    let resolveSlowSend!: () => void
    let markSendStarted!: () => void
    const sendStarted = new Promise<void>((r) => {
      markSendStarted = r
    })
    const lateFailEnv = {
      requestId: 'r-late-fail',
      sessionId: 'ws',
      seq: 1,
      type: 'SEND_PROMPT_RESULT',
      payload: { ok: false, errorCode: 'session_anchor_mismatch' }
    }
    const transport: GeminiWebEngineTransport = {
      isConnected: () => true,
      sendRequest: vi.fn(async () => {
        markSendStarted()
        await new Promise<void>((r) => {
          resolveSlowSend = r
        })
        return lateFailEnv
      })
    }
    const engine = new GeminiWebBridgeEngine({ userDataDir: dir, now: () => 15_000_000, transport })
    await engine.acceptConsent()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const pSlow = engine.startSendMessage({ sessionId: 'sess-no-guess', text: 'keep my draft' })
      let settledAt17s = false
      void pSlow.then(() => {
        settledAt17s = true
      })
      await sendStarted
      await vi.advanceTimersByTimeAsync(17_000)
      expect(settledAt17s).toBe(false)
      resolveSlowSend()
      const slowRes = await pSlow
      expect(slowRes.ok).toBe(false)
      if (!slowRes.ok) {
        expect(slowRes.error.code).toBe('session_anchor_mismatch')
      }
    } finally {
      vi.useRealTimers()
      await engine.dispose()
    }

    // (b)-(d) Lock-queue deadline, post-bind expiry, and slow tabs.query expiry all return NOT_READY without dispatching SEND_PROMPT.
    const bg = loadBgModule()
    await withMockChrome(async () => {
      let createCount = 0
      let removeCalled = false
      let sendDispatched = false
      const tabs = [makeTab(1, 'https://gemini.google.com/app/existing-lock', true)]
      setChromeTabs({
        query: vi.fn(async () => [...tabs]),
        create: vi.fn(async ({ url }: { url: string }) => {
          const created = makeTab(29 + (createCount += 1), url)
          tabs.push(created)
          return created
        }),
        remove: vi.fn(async () => {
          removeCalled = true
          await sleep(300)
        }),
        sendMessage: vi.fn(async (_tabId: number, msg: Record<string, unknown>) => {
          if (msg.type === 'SEND_PROMPT') {
            sendDispatched = true
          }
          return { ok: true, pageReady: false }
        })
      })
      const startedAt = Date.now()
      const pFirst = invokeBg(bg, 'UPLOAD_CHUNK', {
        sessionId: 'sess-lock-deadline',
        requireNewConversation: true,
        chunkIndex: 0,
        tabReadyTimeoutMs: 90
      })
      await sleep(5)
      const pSecond = invokeBg(bg, 'SEND_PROMPT', {
        sessionId: 'sess-lock-deadline',
        requestId: 'req-queued-send',
        requireNewConversation: true,
        text: 'must not create 2nd tab',
        tabReadyTimeoutMs: 60
      })
      const [firstReply, secondReply] = await Promise.all([pFirst, pSecond])
      expect(Date.now() - startedAt).toBeLessThan(220)
      expect(removeCalled).toBe(true)
      expect(createCount).toBe(1)
      expect(sendDispatched).toBe(false)
      expect(firstReply).toMatchObject(NOT_READY)
      expect(secondReply).toMatchObject(NOT_READY)

      // (c) Prior UPLOAD_CHUNK succeeds and binds new tab at ~80ms; queued SEND_PROMPT (deadline 50ms) is expired on lock entry.
      const boundTabs = [makeTab(1, 'https://gemini.google.com/app/old-bound', true)]
      let boundSendDispatched = false
      setChromeTabs({
        query: vi.fn(async () => [...boundTabs]),
        create: vi.fn(async ({ url }: { url: string }) => {
          const created = makeTab(40, url)
          boundTabs.push(created)
          return created
        }),
        sendMessage: vi.fn(async (_tabId: number, msg: Record<string, unknown>) => {
          if (msg.type === 'PAGE_INSPECT') {
            await sleep(80)
            return { ok: true, pageReady: true }
          }
          if (msg.type === 'SEND_PROMPT') {
            boundSendDispatched = true
          }
          return { ok: true }
        })
      })
      const pBindChunk = invokeBg(bg, 'UPLOAD_CHUNK', {
        sessionId: 'sess-bound-expire',
        requireNewConversation: true,
        chunkIndex: 0,
        tabReadyTimeoutMs: 140
      })
      await sleep(5)
      const pExpiredSend = invokeBg(bg, 'SEND_PROMPT', {
        sessionId: 'sess-bound-expire',
        requestId: 'req-bound-expire',
        requireNewConversation: true,
        text: 'expired after bind',
        tabReadyTimeoutMs: 50
      })
      const [bindReply, expiredReply] = await Promise.all([pBindChunk, pExpiredSend])
      expect(bindReply).toMatchObject({ ok: true, tabId: 40 })
      expect(expiredReply).toMatchObject(NOT_READY)
      expect(boundSendDispatched).toBe(false)

      // (d) Slow chrome.tabs.query (80ms) exceeding tabReadyTimeoutMs (50ms) returns NOT_READY without dispatching SEND_PROMPT.
      let slowQueryDispatched = false
      setChromeTabs({
        query: vi.fn(async () => {
          await sleep(80)
          return [makeTab(50, 'https://gemini.google.com/app', true)]
        }),
        sendMessage: vi.fn(async (_tabId: number, msg: Record<string, unknown>) => {
          if (msg.type === 'SEND_PROMPT') {
            slowQueryDispatched = true
          }
          return { ok: true }
        })
      })
      const slowQueryReply = await invokeBg(bg, 'SEND_PROMPT', {
        sessionId: 'sess-slow-query',
        requestId: 'req-slow-query',
        requireNewConversation: true,
        text: 'slow query expired',
        tabReadyTimeoutMs: 50
      })
      expect(slowQueryReply).toMatchObject(NOT_READY)
      expect(slowQueryDispatched).toBe(false)
    })
  })
})
