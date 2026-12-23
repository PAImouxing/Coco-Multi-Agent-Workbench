// @vitest-environment happy-dom
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

type ChunkInput = {
  uploadId: string
  fileName: string
  mimeType: string
  totalChunks: number
  chunkIndex: number
  dataBase64: string
}
type WaitResult = { ok: boolean; errorCode?: string; detail?: string }
type InjectResult = {
  ok: boolean
  method: 'paste' | 'file_input' | 'drop' | 'none'
  error?: string
}
type AttachmentsApi = {
  ALLOWED_IMAGE_HOSTS: string[]
  isAllowedGeneratedImageUrl: (rawUrl: string) => boolean
  createAttachmentAssembler: () => {
    receiveChunk: (chunk: ChunkInput) => { ok: boolean; complete?: boolean; errorCode?: string }
    commitUpload: (uploadId: string) => { ok: boolean; file?: File; errorCode?: string }
  }
  injectFileWithFallback: (doc: Document, file: File) => InjectResult
  waitAttachmentsReady: (
    doc: Document,
    expectedCount: number,
    options?: { timeoutMs?: number; pollIntervalMs?: number }
  ) => Promise<WaitResult>
  collectTurnGeneratedImageUrls: (responseContainer: Element | null) => string[]
}
type ScannedCard = {
  cardId: string
  sessionId: string
  kind: 'option' | 'research_plan' | 'confirm'
}
type CardsApi = {
  createInteractiveCardRegistry: (options?: { ttlMs?: number; now?: () => number }) => {
    scanInteractiveCards: (doc: Document, sessionId: string) => ScannedCard[]
    clickInteractiveCard: (request: {
      sessionId: string
      cardId: string
      actionId: string
      customInputText?: string
    }) => { ok: boolean; errorCode?: string }
  }
  detectPageRecoveryState: (
    doc: Document,
    url: string,
    domApi?: Record<string, unknown>
  ) => { status: 'ready' | 'blocked' | 'browser_rejected'; wallCode?: string; detail?: string }
}

const require = createRequire(import.meta.url)
const loadExt = <T>(fileName: string): T => {
  const mod: T = require(resolve(process.cwd(), 'resources/gemini-web/extension', fileName))
  return mod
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
const contentDom = loadExt<Record<string, unknown>>('content-dom.js')
const contentAttachments = loadExt<AttachmentsApi>('content-attachments.js')
const contentCards = loadExt<CardsApi>('content-cards.js')

function addPreviewChip(doc: Document): void {
  const chip = doc.createElement('div')
  chip.className = 'attachment-preview'
  chip.textContent = 'sample.png'
  doc.body.append(chip)
}

function makeChunk(chunkIndex: number, text: string): ChunkInput {
  return {
    uploadId: 'up-1',
    fileName: 'note.txt',
    mimeType: 'text/plain',
    totalChunks: 2,
    chunkIndex,
    dataBase64: Buffer.from(text).toString('base64')
  }
}

function setupInjectionDom(acceptOn: 'paste' | 'file_input' | 'drop' | 'none'): string[] {
  document.body.innerHTML = '<div contenteditable="true"></div><input type="file" />'
  const editor = requireElement(document, '[contenteditable="true"]', HTMLElement)
  const fileInput = requireElement(document, 'input[type="file"]', HTMLInputElement)
  const events: string[] = []
  editor.addEventListener('paste', () => {
    events.push('paste')
    if (acceptOn === 'paste') {
      addPreviewChip(document)
    }
  })
  fileInput.addEventListener('change', () => {
    events.push('file_input')
    if (acceptOn === 'file_input') {
      addPreviewChip(document)
    }
  })
  editor.addEventListener('drop', () => {
    events.push('drop')
    if (acceptOn === 'drop') {
      addPreviewChip(document)
    }
  })
  return events
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('content-attachments', () => {
  it('assembles out-of-order chunks into File and rejects incomplete uploads', async () => {
    const assembler = contentAttachments.createAttachmentAssembler()
    expect(assembler.receiveChunk(makeChunk(1, 'gemini')).complete).toBe(false)
    expect(assembler.commitUpload('up-1')).toEqual({
      ok: false,
      errorCode: 'attachment_incomplete'
    })

    expect(assembler.receiveChunk(makeChunk(0, 'hello ')).complete).toBe(true)
    const committed = assembler.commitUpload('up-1')
    expect(committed.ok).toBe(true)
    expect(committed.file?.name).toBe('note.txt')
    expect(await committed.file?.text()).toBe('hello gemini')
    expect(assembler.commitUpload('up-1')).toEqual({
      ok: false,
      errorCode: 'attachment_incomplete'
    })
  })

  it('stops on first successful method and falls back strictly paste -> file_input -> drop', () => {
    const file = new File(['abc'], 'a.png', { type: 'image/png' })
    const pasteEvents = setupInjectionDom('paste')
    expect(contentAttachments.injectFileWithFallback(document, file)).toEqual({
      ok: true,
      method: 'paste'
    })
    expect(pasteEvents).toEqual(['paste'])

    const fileInputEvents = setupInjectionDom('file_input')
    expect(contentAttachments.injectFileWithFallback(document, file)).toEqual({
      ok: true,
      method: 'file_input'
    })
    expect(fileInputEvents).toEqual(['paste', 'file_input'])

    const dropEvents = setupInjectionDom('drop')
    expect(contentAttachments.injectFileWithFallback(document, file)).toEqual({
      ok: true,
      method: 'drop'
    })
    expect(dropEvents).toEqual(['paste', 'file_input', 'drop'])
  })

  it('waits until all 4 conditions pass and fails immediately on upload error or timeout', async () => {
    document.body.innerHTML =
      '<div class="attachment-preview">a.png</div><div role="progressbar">Up</div><button class="send-button" disabled>Send</button>'
    const sendBtn = requireElement(document, '.send-button', HTMLButtonElement)
    const progress = requireElement(document, '[role="progressbar"]', HTMLElement)
    setTimeout(() => {
      progress.style.display = 'none'
      sendBtn.disabled = false
    }, 15)
    expect(
      await contentAttachments.waitAttachmentsReady(document, 1, {
        timeoutMs: 300,
        pollIntervalMs: 5
      })
    ).toEqual({ ok: true })

    document.body.innerHTML =
      '<div class="attachment-preview">a.png</div><div role="alert">Upload failed</div><button class="send-button">Send</button>'
    expect(
      await contentAttachments.waitAttachmentsReady(document, 1, {
        timeoutMs: 200,
        pollIntervalMs: 5
      })
    ).toMatchObject({ ok: false, errorCode: 'attachment_upload_error' })

    document.body.innerHTML = '<button class="send-button" disabled>Send</button>'
    expect(
      await contentAttachments.waitAttachmentsReady(document, 1, {
        timeoutMs: 25,
        pollIntervalMs: 5
      })
    ).toMatchObject({ ok: false, errorCode: 'attachment_ready_timeout' })
  })

  it('filters non-allowlisted, http, data, javascript, and out-of-turn image URLs', () => {
    document.body.innerHTML = [
      '<img src="https://lh3.googleusercontent.com/history-ignored.png" />',
      '<div id="turn">',
      '  <img src="https://lh3.googleusercontent.com/gen-1.png" />',
      '  <img src="https://lh3.googleusercontent.com/gen-1.png" />',
      '  <img src="https://img.gstatic.com/gen-2.webp" />',
      '  <img src="http://lh3.googleusercontent.com/insecure.png" />',
      '  <img src="javascript:alert(1)" />',
      '  <img src="data:image/png;base64,AAAA" />',
      '  <img src="https://evil-googleusercontent.com/spoof.png" />',
      '</div>'
    ].join('')
    expect(
      contentAttachments.collectTurnGeneratedImageUrls(document.querySelector('#turn'))
    ).toEqual(['https://lh3.googleusercontent.com/gen-1.png', 'https://img.gstatic.com/gen-2.webp'])
  })
})

describe('content-cards', () => {
  it('scans option, research_plan, and confirm cards and enforces one-time session-bound clicks', () => {
    document.body.innerHTML = [
      '<div data-test-id="option-card"><button data-action-id="opt-a">Option A</button></div>',
      '<div data-test-id="research-plan-card"><input type="text" /><button data-action-id="start">Start</button></div>',
      '<div data-test-id="confirm-card"><button data-action-id="allow">Allow once</button></div>'
    ].join('')
    const startClicks = vi.fn()
    const allowClicks = vi.fn()
    document.querySelector('[data-action-id="start"]')?.addEventListener('click', startClicks)
    document.querySelector('[data-action-id="allow"]')?.addEventListener('click', allowClicks)

    let fakeNow = 1000
    const registry = contentCards.createInteractiveCardRegistry({ ttlMs: 5000, now: () => fakeNow })
    const cards = registry.scanInteractiveCards(document, 'sess-1')
    expect(cards.map((card) => card.kind)).toEqual(['option', 'research_plan', 'confirm'])
    expect(startClicks).not.toHaveBeenCalled()
    expect(allowClicks).not.toHaveBeenCalled()

    const planCard = cards[1]
    expect(
      registry.clickInteractiveCard({
        sessionId: 'sess-2',
        cardId: planCard.cardId,
        actionId: 'start'
      })
    ).toEqual({ ok: false, errorCode: 'card_session_mismatch' })
    expect(
      registry.clickInteractiveCard({
        sessionId: 'sess-1',
        cardId: planCard.cardId,
        actionId: 'missing'
      })
    ).toEqual({ ok: false, errorCode: 'card_action_not_found' })

    expect(
      registry.clickInteractiveCard({
        sessionId: 'sess-1',
        cardId: planCard.cardId,
        actionId: 'start',
        customInputText: 'Focus on 2026 benchmarks'
      }).ok
    ).toBe(true)
    expect(requireElement(document, 'input', HTMLInputElement).value).toBe(
      'Focus on 2026 benchmarks'
    )
    expect(startClicks).toHaveBeenCalledTimes(1)
    expect(
      registry.clickInteractiveCard({
        sessionId: 'sess-1',
        cardId: planCard.cardId,
        actionId: 'start'
      })
    ).toEqual({ ok: false, errorCode: 'card_expired' })

    fakeNow += 6000
    expect(
      registry.clickInteractiveCard({
        sessionId: 'sess-1',
        cardId: cards[2].cardId,
        actionId: 'allow'
      })
    ).toEqual({ ok: false, errorCode: 'card_expired' })
  })

  it('distinguishes ready, blocked, and browser_rejected page recovery states', () => {
    document.body.innerHTML = '<div contenteditable="true">Ask Gemini</div>'
    expect(
      contentCards.detectPageRecoveryState(document, 'https://gemini.google.com/app', contentDom)
    ).toEqual({ status: 'ready' })

    document.body.innerHTML = '<p>Please verify you are human</p>'
    expect(
      contentCards.detectPageRecoveryState(document, 'https://gemini.google.com/app', contentDom)
    ).toMatchObject({ status: 'blocked', wallCode: 'captcha' })

    document.body.innerHTML = '<p>This browser or app may not be secure.</p>'
    expect(
      contentCards.detectPageRecoveryState(
        document,
        'https://accounts.google.com/ServiceLogin',
        contentDom
      )
    ).toMatchObject({ status: 'browser_rejected' })

    document.body.innerHTML = '<p>无法安全登录此浏览器</p>'
    expect(
      contentCards.detectPageRecoveryState(
        document,
        'https://accounts.google.com/ServiceLogin',
        contentDom
      )
    ).toMatchObject({ status: 'browser_rejected' })
  })
})
