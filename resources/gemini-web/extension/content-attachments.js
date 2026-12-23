// Multimodal attachment chunk assembly, fallback injection, readiness polling, and image URL filtering.
;(() => {
  const ALLOWED_IMAGE_HOSTS = [
    'lh3.googleusercontent.com',
    'googleusercontent.com',
    'ggpht.com',
    'gstatic.com'
  ]
  const EDITOR_SELECTORS =
    'rich-textarea [contenteditable="true"], [contenteditable="true"][role="textbox"], div[contenteditable="true"], textarea'
  const SEND_BUTTON_SELECTORS =
    'button[data-test-id*="send"], button[aria-label*="Send" i], button[aria-label*="发送"], button.send-button'
  const ATTACHMENT_PREVIEW_SELECTORS =
    '[data-test-id*="attachment"], [data-test-id*="file-preview"], .attachment-preview, .file-preview, .uploaded-file, .attachment-chip'
  const PROGRESS_SELECTORS = '[role="progressbar"], .upload-progress'
  const ERROR_SELECTORS = '[role="alert"], .upload-error'

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) {
      return false
    }
    if (typeof globalThis.CocoGeminiWebDom?.isElementVisibleOffscreen === 'function') {
      return globalThis.CocoGeminiWebDom.isElementVisibleOffscreen(el)
    }
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
      const style = cur.style
      if (
        cur.hidden === true ||
        cur.hasAttribute?.('hidden') ||
        cur.getAttribute?.('aria-hidden') === 'true' ||
        style?.display === 'none' ||
        style?.visibility === 'hidden' ||
        style?.opacity === '0'
      ) {
        return false
      }
    }
    return true
  }

  function isAllowedGeneratedImageUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      return false
    }
    try {
      const parsed = new URL(rawUrl.trim())
      const host = parsed.hostname.toLowerCase()
      if (parsed.protocol !== 'https:' || !host) {
        return false
      }
      return ALLOWED_IMAGE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))
    } catch {
      return false
    }
  }

  function decodeBase64ToBytes(dataBase64) {
    const clean = String(dataBase64 || '').replace(/\s+/g, '')
    if (typeof atob === 'function') {
      return Uint8Array.from(atob(clean), (ch) => ch.charCodeAt(0))
    }
    return new Uint8Array(Buffer.from(clean, 'base64'))
  }

  function createAttachmentAssembler() {
    const uploads = new Map()

    function receiveChunk(chunk) {
      const uploadId = typeof chunk?.uploadId === 'string' ? chunk.uploadId.trim() : ''
      const totalChunks = Number(chunk?.totalChunks)
      const chunkIndex = Number(chunk?.chunkIndex)
      const validIndex = Number.isInteger(chunkIndex) && chunkIndex >= 0 && chunkIndex < totalChunks
      if (!uploadId || !Number.isInteger(totalChunks) || totalChunks <= 0 || !validIndex) {
        return { ok: false, errorCode: 'attachment_invalid_chunk' }
      }
      let entry = uploads.get(uploadId)
      if (!entry) {
        entry = {
          fileName:
            typeof chunk.fileName === 'string' && chunk.fileName ? chunk.fileName : 'file.bin',
          mimeType:
            typeof chunk.mimeType === 'string' && chunk.mimeType
              ? chunk.mimeType
              : 'application/octet-stream',
          totalChunks,
          chunks: new Map()
        }
        uploads.set(uploadId, entry)
      }
      entry.chunks.set(chunkIndex, decodeBase64ToBytes(chunk.dataBase64))
      return {
        ok: true,
        receivedChunks: entry.chunks.size,
        totalChunks: entry.totalChunks,
        complete: entry.chunks.size === entry.totalChunks
      }
    }

    function commitUpload(uploadId) {
      const entry = uploads.get(uploadId)
      if (!entry || entry.chunks.size < entry.totalChunks) {
        return { ok: false, errorCode: 'attachment_incomplete' }
      }
      const parts = []
      for (let idx = 0; idx < entry.totalChunks; idx += 1) {
        const part = entry.chunks.get(idx)
        if (!part) {
          return { ok: false, errorCode: 'attachment_incomplete' }
        }
        parts.push(part)
      }
      uploads.delete(uploadId)
      return { ok: true, file: new File(parts, entry.fileName, { type: entry.mimeType }) }
    }

    return { receiveChunk, commitUpload }
  }

  function countVisibleAttachments(doc, hooks) {
    if (typeof hooks?.getAttachmentCount === 'function') {
      return hooks.getAttachmentCount(doc)
    }
    if (!doc || typeof doc.querySelectorAll !== 'function') {
      return 0
    }
    return Array.from(doc.querySelectorAll(ATTACHMENT_PREVIEW_SELECTORS)).filter(isElementVisible)
      .length
  }

  function buildDataTransfer(doc, file, hooks) {
    if (typeof hooks?.createDataTransfer === 'function') {
      return hooks.createDataTransfer(file)
    }
    const DataTransferCtor = doc?.defaultView?.DataTransfer || globalThis.DataTransfer
    if (typeof DataTransferCtor === 'function') {
      const transfer = new DataTransferCtor()
      transfer.items.add(file)
      return transfer
    }
    return { files: [file], items: { add: () => {} } }
  }

  function createTransferEvent(doc, eventType, propName, transfer) {
    const EventCtor = doc?.defaultView?.Event || globalThis.Event
    const event = new EventCtor(eventType, { bubbles: true, cancelable: true })
    Object.defineProperty(event, propName, { value: transfer, configurable: true })
    return event
  }

  function assignFileInput(inputEl, files, EventCtor) {
    try {
      inputEl.files = files
    } catch {
      Object.defineProperty(inputEl, 'files', { value: files, configurable: true })
    }
    inputEl.dispatchEvent(new EventCtor('change', { bubbles: true }))
  }

  function injectFileWithFallback(doc, file, hooks) {
    if (!doc || !file) {
      return { ok: false, method: 'none', error: 'missing_document_or_file' }
    }
    const baselineCount = countVisibleAttachments(doc, hooks)
    const editor = hooks?.findEditor ? hooks.findEditor(doc) : doc.querySelector(EDITOR_SELECTORS)
    const fileInput = hooks?.findFileInput
      ? hooks.findFileInput(doc)
      : doc.querySelector('input[type="file"]')
    const dropTarget = hooks?.findDropTarget ? hooks.findDropTarget(doc) : editor || doc.body
    const EventCtor = doc?.defaultView?.Event || globalThis.Event
    let lastError = ''

    // Ordered fallback chain: stop immediately once the attachment count increases.
    const steps = [
      [
        'paste',
        editor,
        (el, dt) => el.dispatchEvent(createTransferEvent(doc, 'paste', 'clipboardData', dt))
      ],
      ['file_input', fileInput, (el, dt) => assignFileInput(el, dt.files, EventCtor)],
      [
        'drop',
        dropTarget,
        (el, dt) => el.dispatchEvent(createTransferEvent(doc, 'drop', 'dataTransfer', dt))
      ]
    ]
    for (const [method, target, execute] of steps) {
      if (!target) {
        continue
      }
      try {
        execute(target, buildDataTransfer(doc, file, hooks))
        if (countVisibleAttachments(doc, hooks) > baselineCount) {
          return { ok: true, method }
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error)
      }
    }
    return { ok: false, method: 'none', error: lastError || 'attachment_injection_failed' }
  }

  async function waitAttachmentsReady(doc, expectedCount, options) {
    const timeoutMs = typeof options?.timeoutMs === 'number' ? options.timeoutMs : 10000
    const pollIntervalMs = typeof options?.pollIntervalMs === 'number' ? options.pollIntervalMs : 50
    const nowFn = typeof options?.now === 'function' ? options.now : () => Date.now()
    const sleepFn =
      typeof options?.sleep === 'function'
        ? options.sleep
        : (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const deadline = nowFn() + timeoutMs

    while (true) {
      const visibleError = Array.from(doc.querySelectorAll(ERROR_SELECTORS)).find(isElementVisible)
      if (visibleError) {
        return {
          ok: false,
          errorCode: 'attachment_upload_error',
          detail: String(visibleError.textContent || '').trim() || 'upload_error'
        }
      }
      const count = countVisibleAttachments(doc, options)
      const hasProgress = Array.from(doc.querySelectorAll(PROGRESS_SELECTORS)).some(
        isElementVisible
      )
      const sendReady = Array.from(doc.querySelectorAll(SEND_BUTTON_SELECTORS)).some(
        (btn) =>
          isElementVisible(btn) && !btn.disabled && btn.getAttribute?.('aria-disabled') !== 'true'
      )
      if (count >= expectedCount && !hasProgress && sendReady) {
        return { ok: true }
      }
      if (nowFn() >= deadline) {
        return {
          ok: false,
          errorCode: 'attachment_ready_timeout',
          detail: `count=${count}/${expectedCount},progress=${hasProgress},sendReady=${sendReady}`
        }
      }
      await sleepFn(pollIntervalMs)
    }
  }

  function collectTurnGeneratedImageUrls(responseContainer) {
    if (!responseContainer || typeof responseContainer.querySelectorAll !== 'function') {
      return []
    }
    const seen = new Set()
    const urls = []
    for (const img of Array.from(responseContainer.querySelectorAll('img[src]'))) {
      const rawSrc = String(img.getAttribute?.('src') || '').trim()
      if (!isAllowedGeneratedImageUrl(rawSrc)) {
        continue
      }
      const normalized = new URL(rawSrc).href
      if (!seen.has(normalized)) {
        seen.add(normalized)
        urls.push(normalized)
      }
    }
    return urls
  }

  const CocoGeminiWebAttachments = {
    ALLOWED_IMAGE_HOSTS,
    isAllowedGeneratedImageUrl,
    createAttachmentAssembler,
    injectFileWithFallback,
    waitAttachmentsReady,
    collectTurnGeneratedImageUrls
  }

  globalThis.CocoGeminiWebAttachments = CocoGeminiWebAttachments
  if (typeof module === 'object' && module !== null && module.exports) {
    module.exports = CocoGeminiWebAttachments
  }
})()
