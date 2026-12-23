import { mkdtemp, open, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ATTACHMENT_CHUNK_BYTES,
  ATTACHMENT_MAX_INFLIGHT,
  GeminiWebAttachmentStore,
  MAX_GENERATED_IMAGE_BYTES,
  MAX_SINGLE_FILE_BYTES,
  MAX_TURN_TOTAL_BYTES,
  detectImageMagic
} from './attachment-store'
import {
  GEMINI_IMAGE_CUSTOM_SCHEME,
  GEMINI_IMAGE_PREFIX,
  GEMINI_IMAGE_SCHEME,
  extractGeminiImageId,
  handleGeminiImageRequest,
  handleRegisteredGeminiImageRequest,
  registerGeminiImageReader,
  resetGeminiImageReader
} from './gemini-image-protocol'
import { PRIVILEGED_CUSTOM_SCHEMES } from '../../startup/chromium-policy/privileged-custom-schemes'
import { GeminiWebBridgeEngine } from './web-engine'
import type { GeminiWebTransport } from './web-engine-types'
import type { GeminiWebEnvelope } from './ws-protocol'

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02])
const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const WEBP_BYTES = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50
])
const GIF_BYTES = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00])

const tempDirs: string[] = []

type BgModule = {
  handleTabCommand: (
    msg: Record<string, unknown>,
    sendReply: (type: string, payload: Record<string, unknown>, requestId?: string) => boolean
  ) => Promise<void>
}

function loadBgModule(): BgModule {
  const req = createRequire(import.meta.url)
  const bgPath = resolve(process.cwd(), 'resources/gemini-web/extension/background.js')
  delete req.cache[req.resolve(bgPath)]
  const bg: BgModule = req(bgPath)
  return bg
}

function restoreChrome(hasPrevChrome: boolean, prevChrome: unknown): void {
  if (hasPrevChrome) {
    Reflect.set(globalThis, 'chrome', prevChrome)
  } else {
    Reflect.deleteProperty(globalThis, 'chrome')
  }
}

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-attach-'))
  tempDirs.push(dir)
  return dir
}

async function createSizedFile(filePath: string, sizeBytes: number): Promise<void> {
  const handle = await open(filePath, 'w')
  try {
    await handle.truncate(sizeBytes)
  } finally {
    await handle.close()
  }
}

function makeAck(type: string): GeminiWebEnvelope {
  return { requestId: 'req-1', sessionId: 'sess-1', seq: 1, type, payload: { ok: true } }
}

afterEach(async () => {
  resetGeminiImageReader()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

describe('GeminiWebAttachmentStore upload chunking & budgets', () => {
  it('chunks files with inflight ACK backpressure <= 4 before sending UPLOAD_COMMIT', async () => {
    expect(ATTACHMENT_CHUNK_BYTES).toBe(512 * 1024)
    expect(ATTACHMENT_MAX_INFLIGHT).toBe(4)

    const dir = await createTempDir()
    const filePath = join(dir, 'sample.txt')
    const content = Buffer.from(`${'0123456789abcdef'.repeat(9)}TAIL`, 'utf8')
    await writeFile(filePath, content)

    let activeChunks = 0
    let peakInflight = 0
    let commitSeen = false
    let commitSeenBeforeAllAcked = false
    const receivedChunks = new Map<number, Buffer>()
    let expectedTotalChunks = 0

    const transport: GeminiWebTransport = {
      isConnected: () => true,
      sendRequest: async (type, payload = {}) => {
        if (type === 'UPLOAD_CHUNK') {
          activeChunks += 1
          peakInflight = Math.max(peakInflight, activeChunks)
          expectedTotalChunks = Number(payload.totalChunks)
          const index = Number(payload.chunkIndex)
          receivedChunks.set(index, Buffer.from(String(payload.dataBase64), 'base64'))
          await new Promise((resolve) => setTimeout(resolve, 15))
          activeChunks -= 1
          return makeAck('UPLOAD_CHUNK_ACK')
        }
        if (type === 'UPLOAD_COMMIT') {
          commitSeen = true
          if (activeChunks !== 0 || receivedChunks.size !== expectedTotalChunks) {
            commitSeenBeforeAllAcked = true
          }
          return makeAck('UPLOAD_COMMIT_ACK')
        }
        throw new Error(`Unexpected type ${type}`)
      }
    }

    const store = new GeminiWebAttachmentStore({ userDataDir: dir, chunkBytes: 16, maxInflight: 4 })
    const result = await store.uploadLocalFiles({
      sessionId: 'sess-1',
      requestId: 'req-1',
      filePaths: [filePath],
      transport
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.uploads).toHaveLength(1)
      expect(result.uploads[0]?.fileName).toBe('sample.txt')
      expect(result.uploads[0]?.sizeBytes).toBe(content.byteLength)
      expect(result.uploads[0]?.mimeType).toBe('text/plain')
    }
    expect(peakInflight).toBeLessThanOrEqual(4)
    expect(peakInflight).toBe(4)
    expect(commitSeen).toBe(true)
    expect(commitSeenBeforeAllAcked).toBe(false)

    const reassembled = Buffer.concat(
      Array.from(
        { length: expectedTotalChunks },
        (_, idx) => receivedChunks.get(idx) ?? Buffer.alloc(0)
      )
    )
    expect(reassembled.equals(content)).toBe(true)
  })

  it('rejects single files over 100 MiB and turns over 200 MiB without sending chunks', async () => {
    const dir = await createTempDir()
    const oversized = join(dir, 'too-big.bin')
    const partA = join(dir, 'part-a.bin')
    const partB = join(dir, 'part-b.bin')
    const partC = join(dir, 'part-c.bin')
    await createSizedFile(oversized, MAX_SINGLE_FILE_BYTES + 1)
    await createSizedFile(partA, 70 * 1024 * 1024)
    await createSizedFile(partB, 70 * 1024 * 1024)
    await createSizedFile(partC, 70 * 1024 * 1024)

    let sentCount = 0
    const transport: GeminiWebTransport = {
      isConnected: () => true,
      sendRequest: async () => {
        sentCount += 1
        return makeAck('UPLOAD_CHUNK_ACK')
      }
    }

    const store = new GeminiWebAttachmentStore({ userDataDir: dir })
    const singleResult = await store.uploadLocalFiles({
      sessionId: 's',
      requestId: 'r1',
      filePaths: [oversized],
      transport
    })
    expect(singleResult.ok).toBe(false)
    if (!singleResult.ok) {
      expect(singleResult.code).toBe('attachment_too_large')
    }

    expect(70 * 1024 * 1024 * 3).toBeGreaterThan(MAX_TURN_TOTAL_BYTES)
    const turnResult = await store.uploadLocalFiles({
      sessionId: 's',
      requestId: 'r2',
      filePaths: [partA, partB, partC],
      transport
    })
    expect(turnResult.ok).toBe(false)
    if (!turnResult.ok) {
      expect(turnResult.code).toBe('attachment_too_large')
    }
    expect(sentCount).toBe(0)
  })
})

describe('GeminiWebAttachmentStore generated images & protocol handler', () => {
  it('validates PNG/JPEG/WebP/GIF headers, deduplicates by SHA-256, and serves GET/HEAD/405/404', async () => {
    expect(GEMINI_IMAGE_SCHEME).toBe('coco-gemini-image')
    expect(GEMINI_IMAGE_CUSTOM_SCHEME.scheme).toBe(GEMINI_IMAGE_SCHEME)

    const dir = await createTempDir()
    const store = new GeminiWebAttachmentStore({ userDataDir: dir })

    const samples = [
      { bytes: PNG_BYTES, ext: 'png', mimeType: 'image/png' },
      { bytes: JPEG_BYTES, ext: 'jpg', mimeType: 'image/jpeg' },
      { bytes: WEBP_BYTES, ext: 'webp', mimeType: 'image/webp' },
      { bytes: GIF_BYTES, ext: 'gif', mimeType: 'image/gif' }
    ] as const

    for (const sample of samples) {
      expect(detectImageMagic(sample.bytes)).toEqual({ ext: sample.ext, mimeType: sample.mimeType })
      const saved = await store.saveGeneratedImage(sample.bytes)
      expect(saved.mimeType).toBe(sample.mimeType)
      expect(saved.protocolUrl).toBe(`${GEMINI_IMAGE_PREFIX}${saved.imageId}`)
      expect(saved.protocolUrl).not.toContain(dir)
    }

    const firstPng = await store.saveGeneratedImage(PNG_BYTES)
    const dupPng = await store.saveGeneratedImage(PNG_BYTES)
    expect(dupPng).toEqual(firstPng)
    const diskFiles = await readdir(join(dir, 'gemini-web', 'generated-images'))
    expect(diskFiles).toHaveLength(4)

    const getRes = await handleGeminiImageRequest(
      new Request(firstPng.protocolUrl, { method: 'GET' }),
      store
    )
    expect(getRes.status).toBe(200)
    expect(getRes.headers.get('Content-Type')).toBe('image/png')
    expect(getRes.headers.get('Content-Length')).toBe(String(PNG_BYTES.byteLength))
    expect(getRes.headers.get('Cache-Control')).toBe('private, max-age=86400')
    expect(getRes.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(new Uint8Array(await getRes.arrayBuffer())).toEqual(PNG_BYTES)

    const headRes = await handleGeminiImageRequest(
      new Request(firstPng.protocolUrl, { method: 'HEAD' }),
      store
    )
    expect(headRes.status).toBe(200)
    expect(headRes.headers.get('Content-Length')).toBe(String(PNG_BYTES.byteLength))
    expect((await headRes.arrayBuffer()).byteLength).toBe(0)

    const postRes = await handleGeminiImageRequest(
      new Request(firstPng.protocolUrl, { method: 'POST' }),
      store
    )
    expect(postRes.status).toBe(405)

    const missingUrl = `${GEMINI_IMAGE_PREFIX}${'0'.repeat(64)}.png`
    const missingRes = await handleGeminiImageRequest(
      new Request(missingUrl, { method: 'GET' }),
      store
    )
    expect(missingRes.status).toBe(404)
  })

  it('blocks spoofed HTML/SVG payloads, oversize images, and path traversal IDs', async () => {
    const dir = await createTempDir()
    const store = new GeminiWebAttachmentStore({ userDataDir: dir })

    const htmlBytes = new TextEncoder().encode('<!doctype html><script>alert(1)</script>')
    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')

    expect(detectImageMagic(htmlBytes)).toBeNull()
    expect(detectImageMagic(svgBytes)).toBeNull()
    await expect(store.saveGeneratedImage(htmlBytes)).rejects.toThrow()
    await expect(store.saveGeneratedImage(svgBytes)).rejects.toThrow()
    await expect(
      store.saveGeneratedImage(new Uint8Array(MAX_GENERATED_IMAGE_BYTES + 1))
    ).rejects.toThrow()

    const traversalIds = [
      '../secret.png',
      '..\\secret.png',
      `${'a'.repeat(64)}.svg`,
      `${'a'.repeat(63)}.png`
    ]
    for (const badId of traversalIds) {
      expect(await store.readGeneratedImage(badId)).toBeNull()
      expect(extractGeminiImageId(`${GEMINI_IMAGE_PREFIX}${badId}`)).toBeNull()
      const res = await handleGeminiImageRequest(
        new Request(`${GEMINI_IMAGE_PREFIX}${encodeURIComponent(badId)}`, { method: 'GET' }),
        store
      )
      expect(res.status).toBe(404)
    }
  })

  it('serves registered reader via handleRegisteredGeminiImageRequest and falls back to 404 after reset without appEnvironment', async () => {
    const dir = await createTempDir()
    const store = new GeminiWebAttachmentStore({ userDataDir: dir })
    const saved = await store.saveGeneratedImage(PNG_BYTES)

    registerGeminiImageReader(store)

    const getRes = await handleRegisteredGeminiImageRequest(
      new Request(saved.protocolUrl, { method: 'GET' })
    )
    expect(getRes.status).toBe(200)
    expect(getRes.headers.get('Content-Type')).toBe('image/png')
    expect(getRes.headers.get('Content-Length')).toBe(String(PNG_BYTES.byteLength))
    expect(getRes.headers.get('Cache-Control')).toBe('private, max-age=86400')
    expect(getRes.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(new Uint8Array(await getRes.arrayBuffer())).toEqual(PNG_BYTES)

    const headRes = await handleRegisteredGeminiImageRequest(
      new Request(saved.protocolUrl, { method: 'HEAD' })
    )
    expect(headRes.status).toBe(200)
    expect((await headRes.arrayBuffer()).byteLength).toBe(0)

    const invalidPathRes = await handleRegisteredGeminiImageRequest(
      new Request(`${GEMINI_IMAGE_PREFIX}../escape.png`, { method: 'GET' })
    )
    expect(invalidPathRes.status).toBe(404)

    const postRes = await handleRegisteredGeminiImageRequest(
      new Request(saved.protocolUrl, { method: 'POST' })
    )
    expect(postRes.status).toBe(405)

    resetGeminiImageReader()

    const fallbackWithoutEnvRes = await handleRegisteredGeminiImageRequest(
      new Request(saved.protocolUrl, { method: 'GET' })
    )
    expect(fallbackWithoutEnvRes.status).toBe(404)

    const postWithoutEnvRes = await handleRegisteredGeminiImageRequest(
      new Request(saved.protocolUrl, { method: 'POST' })
    )
    expect(postWithoutEnvRes.status).toBe(405)
  })

  it('registers coco-gemini-image in PRIVILEGED_CUSTOM_SCHEMES', () => {
    const entry = PRIVILEGED_CUSTOM_SCHEMES.find((item) => item.scheme === GEMINI_IMAGE_SCHEME)
    expect(entry).toEqual(GEMINI_IMAGE_CUSTOM_SCHEME)
  })

  it('缺陷 7(a)：校验通过后在 open() 或 read() 阶段失败返回 attachment_unreadable 且关闭句柄', async () => {
    const dir = await createTempDir()
    const filePath = join(dir, 'vanish.txt')
    await writeFile(filePath, Buffer.alloc(1024, 0x61))

    const transport: GeminiWebTransport = {
      isConnected: () => true,
      sendRequest: async () => makeAck('UPLOAD_CHUNK_ACK')
    }

    // (1) open() throws after stat/access validation -> structured attachment_unreadable.
    const failOpen: typeof open = async () => {
      throw new Error('ENOENT deleted')
    }
    const openFailStore = new GeminiWebAttachmentStore({
      userDataDir: dir,
      chunkBytes: 256,
      openFile: failOpen
    })
    const openFail = await openFailStore.uploadLocalFiles({
      sessionId: 's-open',
      requestId: 'r-open',
      filePaths: [filePath],
      transport
    })
    expect(openFail.ok).toBe(false)
    if (!openFail.ok) {
      expect(openFail.code).toBe('attachment_unreadable')
    }

    // (2) handle.read() throws mid-file -> structured attachment_unreadable & handle.close() called.
    const realHandle = await open(filePath, 'r')
    vi.spyOn(realHandle, 'read').mockRejectedValueOnce(new Error('EIO disk read error'))
    const closeSpy = vi.spyOn(realHandle, 'close')
    const readFailOpen: typeof open = async () => realHandle
    const readFailStore = new GeminiWebAttachmentStore({
      userDataDir: dir,
      chunkBytes: 256,
      openFile: readFailOpen
    })
    try {
      const readFail = await readFailStore.uploadLocalFiles({
        sessionId: 's-read',
        requestId: 'r-read',
        filePaths: [filePath],
        transport
      })
      expect(readFail.ok).toBe(false)
      if (!readFail.ok) {
        expect(readFail.code).toBe('attachment_unreadable')
      }
      expect(closeSpy).toHaveBeenCalledTimes(1)
    } finally {
      if (closeSpy.mock.calls.length === 0) {
        await realHandle.close()
      }
    }
  })

  it('复审4-缺口2：同 URL 双页下 UPLOAD_COMMIT 在 tab 1 成功后关闭 tab 1，WAIT_ATTACHMENTS_READY 拒绝且 SEND_PROMPT 0 派发', async () => {
    const bg = loadBgModule()

    const dir = await createTempDir()
    const filePath = join(dir, 'commit-lock.png')
    await writeFile(filePath, PNG_BYTES)

    const hasPrevChrome = Object.hasOwn(globalThis, 'chrome')
    const prevChrome: unknown = Reflect.get(globalThis, 'chrome')
    const tab2Calls: string[] = []
    let sendCalls = 0
    let waitBgReply: Record<string, unknown> | null = null
    try {
      const sameUrl = 'https://gemini.google.com/app/conv-commit-lock'
      let tabs = [
        { id: 1, active: true, url: sameUrl, status: 'complete' },
        { id: 2, active: false, url: sameUrl, status: 'complete' }
      ]
      Reflect.set(globalThis, 'chrome', {
        tabs: {
          query: vi.fn(async () => [...tabs]),
          sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
            if (tabId === 2) {
              tab2Calls.push(String(msg.type))
            }
            if (msg.type === 'SEND_PROMPT') {
              sendCalls += 1
            }
            if (msg.type === 'UPLOAD_COMMIT') {
              // Tab 1 closes right after UPLOAD_COMMIT succeeds, while tab 2 remains on the same URL.
              tabs = tabs.filter((t) => t.id !== 1)
            }
            return { ok: true }
          })
        }
      })
      const transport: GeminiWebTransport = {
        isConnected: () => true,
        sendRequest: async (type, payload = {}) => {
          let reply: Record<string, unknown> = { ok: false }
          await bg.handleTabCommand(
            { type, requestId: `ws-${type}`, sessionId: String(payload.sessionId ?? ''), payload },
            (_t, p) => {
              reply = p
              return true
            }
          )
          if (type === 'WAIT_ATTACHMENTS_READY') {
            waitBgReply = reply
          }
          return {
            requestId: `res-${type}`,
            sessionId: String(payload.sessionId ?? ''),
            seq: 1,
            type: `${type}_RESULT`,
            payload: reply
          }
        }
      }
      const engine = new GeminiWebBridgeEngine({
        userDataDir: dir,
        now: () => 14_000_000,
        transport
      })
      await engine.acceptConsent()
      const res = await engine.sendMessage({
        sessionId: 'sess-commit-lock',
        text: 'must reject wait on closed tab 1',
        attachments: [filePath],
        expectedAnchor: { transcriptFingerprint: 'conv-commit-lock' }
      })
      expect(res.ok).toBe(false)
      expect(waitBgReply).toMatchObject({
        ok: false,
        errorCode: 'no_target_tab',
        detail: 'attachment_tab_closed'
      })
      expect(tab2Calls).toEqual([])
      expect(sendCalls).toBe(0)
      await engine.dispose()
    } finally {
      restoreChrome(hasPrevChrome, prevChrome)
    }
  })

  it('复审4-缺口3：并发 UPLOAD_CHUNK 首块建页超时后清理未就绪废页，排队分块绝不向该废页发送或绑定', async () => {
    const bg = loadBgModule()

    const hasPrevChrome = Object.hasOwn(globalThis, 'chrome')
    const prevChrome: unknown = Reflect.get(globalThis, 'chrome')
    const uploadedTabIds: number[] = []
    const createdIds: number[] = []
    try {
      const tabs = [
        {
          id: 1,
          active: true,
          url: 'https://gemini.google.com/app/existing-conv',
          status: 'complete'
        }
      ]
      let nextId = 20
      Reflect.set(globalThis, 'chrome', {
        tabs: {
          query: vi.fn(async () => [...tabs]),
          create: vi.fn(async ({ url }: { url: string }) => {
            const id = nextId++
            createdIds.push(id)
            const created = { id, active: false, url, status: 'complete' }
            tabs.push(created)
            return created
          }),
          // Intentionally omit chrome.tabs.remove to also verify unreadyCreatedTabIds fallback filter.
          sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
            if (msg.type === 'UPLOAD_CHUNK') {
              uploadedTabIds.push(tabId)
            }
            return { ok: true, pageReady: false }
          })
        }
      })
      const invokeChunk = async (chunkIndex: number) => {
        let reply: Record<string, unknown> = {}
        await bg.handleTabCommand(
          {
            type: 'UPLOAD_CHUNK',
            requestId: `ws-c-${chunkIndex}`,
            sessionId: 'sess-unready-chunks',
            payload: {
              sessionId: 'sess-unready-chunks',
              requireNewConversation: true,
              chunkIndex,
              tabReadyTimeoutMs: 70
            }
          },
          (_t, p) => {
            reply = p
            return true
          }
        )
        return reply
      }
      const replies = await Promise.all([invokeChunk(0), invokeChunk(1), invokeChunk(2)])
      for (const r of replies) {
        expect(r).toMatchObject({
          ok: false,
          errorCode: 'dom_mismatch',
          detail: 'new_tab_not_ready'
        })
      }
      expect(uploadedTabIds).toEqual([])
      expect(createdIds.length).toBeGreaterThanOrEqual(1)
    } finally {
      restoreChrome(hasPrevChrome, prevChrome)
    }
  })

  it('复审4-缺口4：选页失败 attachment_tab_closed 提前返回后清理临时绑定，同会话重试可正常选中 tab 2', async () => {
    const bg = loadBgModule()

    const hasPrevChrome = Object.hasOwn(globalThis, 'chrome')
    const prevChrome: unknown = Reflect.get(globalThis, 'chrome')
    try {
      let tabs = [
        { id: 1, active: true, url: 'https://gemini.google.com/app', status: 'complete' },
        { id: 2, active: false, url: 'https://gemini.google.com/app', status: 'complete' }
      ]
      Reflect.set(globalThis, 'chrome', {
        tabs: {
          query: vi.fn(async () => [...tabs]),
          sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
            if (msg.type === 'SEND_PROMPT') {
              return { ok: true, text: `sent-on-${tabId}` }
            }
            return { ok: true }
          })
        }
      })
      const invoke = async (type: string, payload: Record<string, unknown>) => {
        let reply: Record<string, unknown> = {}
        await bg.handleTabCommand(
          { type, requestId: `ws-${type}`, sessionId: 'sess-reselect', payload },
          (_t, p) => {
            reply = p
            return true
          }
        )
        return reply
      }
      // Step 1: WAIT_ATTACHMENTS_READY succeeds on tab 1 -> provisional binding to tab 1.
      expect(
        await invoke('WAIT_ATTACHMENTS_READY', {
          sessionId: 'sess-reselect',
          requireNewConversation: true
        })
      ).toMatchObject({ ok: true, tabId: 1 })
      // Step 2: Close tab 1 (tab 2 remains available). SEND_PROMPT with expectedTabId=1 fails and clears provisional binding.
      tabs = tabs.filter((t) => t.id !== 1)
      expect(
        await invoke('SEND_PROMPT', {
          sessionId: 'sess-reselect',
          requestId: 'req-fail-1',
          requireNewConversation: true,
          expectedTabId: 1,
          text: 'first attempt'
        })
      ).toMatchObject({
        ok: false,
        errorCode: 'no_target_tab',
        detail: 'attachment_tab_closed'
      })
      // Step 3: Retry on same session without stale expectedTabId -> cleanly selects tab 2!
      expect(
        await invoke('SEND_PROMPT', {
          sessionId: 'sess-reselect',
          requestId: 'req-retry-2',
          requireNewConversation: true,
          text: 'retry attempt'
        })
      ).toMatchObject({ ok: true, text: 'sent-on-2', tabId: 2 })
    } finally {
      restoreChrome(hasPrevChrome, prevChrome)
    }
  })

  it('复审5-缺陷1：新会话首块建页超时后立即失败，仅建 1 个标签页、不发后续分块且不遗留临时绑定', async () => {
    const bg = loadBgModule()

    const dir = await createTempDir()
    const filePath = join(dir, 'four-chunks.bin')
    await writeFile(filePath, Buffer.alloc(4096, 0x42))
    const store = new GeminiWebAttachmentStore({
      userDataDir: dir,
      chunkBytes: 1024,
      maxInflight: 4
    })

    const hasPrevChrome = Object.hasOwn(globalThis, 'chrome')
    const prevChrome: unknown = Reflect.get(globalThis, 'chrome')
    const dispatchedChunks: number[] = []
    let createCount = 0
    try {
      const tabs = [
        {
          id: 1,
          active: true,
          url: 'https://gemini.google.com/app/existing-conv',
          status: 'complete'
        }
      ]
      Reflect.set(globalThis, 'chrome', {
        tabs: {
          query: vi.fn(async () => [...tabs]),
          create: vi.fn(async ({ url }: { url: string }) => {
            createCount += 1
            const created = { id: 19 + createCount, active: false, url, status: 'complete' }
            tabs.push(created)
            return created
          }),
          remove: vi.fn(async (id: number) => {
            const idx = tabs.findIndex((t) => t.id === id)
            if (idx !== -1) {
              tabs.splice(idx, 1)
            }
          }),
          sendMessage: vi.fn(async (tabId: number, msg: Record<string, unknown>) => {
            if (msg.type === 'PAGE_INSPECT') {
              return { ok: true, pageReady: tabId >= 21 }
            }
            if (msg.type === 'SEND_PROMPT') {
              return { ok: true, text: `ok-on-${tabId}` }
            }
            return { ok: true }
          })
        }
      })
      const invokeBg = async (type: string, payload: Record<string, unknown>) => {
        let reply: Record<string, unknown> = { ok: false }
        await bg.handleTabCommand(
          {
            type,
            requestId: `ws-${type}-${Math.random()}`,
            sessionId: String(payload.sessionId ?? ''),
            payload
          },
          (_t, p) => {
            reply = p
            return true
          }
        )
        return reply
      }
      const transport: GeminiWebTransport = {
        isConnected: () => true,
        sendRequest: vi.fn(async (type, payload = {}) => {
          if (type === 'UPLOAD_CHUNK') {
            dispatchedChunks.push(Number(payload.chunkIndex))
          }
          const reply = await invokeBg(type, { ...payload, tabReadyTimeoutMs: 60 })
          return {
            requestId: 'r',
            sessionId: 'ws',
            seq: 1,
            type: `${type}_RESULT`,
            payload: reply
          }
        })
      }

      const res = await store.uploadLocalFiles({
        sessionId: 'sess-chunk0-timeout',
        requestId: 'req-chunk0',
        filePaths: [filePath],
        transport,
        requireNewConversation: true
      })
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.code).toBe('attachment_upload_failed')
      }
      expect(createCount).toBe(1)
      expect(dispatchedChunks).toEqual([0])

      // Verify no stale provisional binding blocks a subsequent retry on the same session.
      const retryReply = await invokeBg('SEND_PROMPT', {
        sessionId: 'sess-chunk0-timeout',
        requestId: 'req-retry-after-c0',
        requireNewConversation: true,
        text: 'retry clean'
      })
      expect(retryReply).toMatchObject({ ok: true, text: 'ok-on-21', tabId: 21 })
    } finally {
      restoreChrome(hasPrevChrome, prevChrome)
    }
  })
})
