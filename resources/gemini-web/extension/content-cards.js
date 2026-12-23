// Interactive card registry (one-time cardId binding) and page recovery state detection.
;(() => {
  const CARD_DEFINITIONS = [
    { kind: 'option', selector: '[data-test-id="option-card"], .gemini-option-card' },
    { kind: 'research_plan', selector: '[data-test-id="research-plan-card"], .research-plan-card' },
    { kind: 'confirm', selector: '[data-test-id="confirm-card"], .action-confirm-card' }
  ]

  const CARD_ACTION_SELECTOR = 'button, [role="button"]'
  const CARD_INPUT_SELECTOR =
    'input[type="text"], input:not([type]), textarea, [contenteditable="true"]'
  const EDITOR_SELECTORS =
    'rich-textarea [contenteditable="true"], [contenteditable="true"][role="textbox"], div[contenteditable="true"], textarea'
  const BROWSER_REJECTED_TEXT_RE =
    /browser or app may not be secure|couldn't sign you in|无法安全登录|此浏览器或应用可能不安全/i
  const DEFAULT_CARD_TTL_MS = 5 * 60 * 1000

  function normalizeText(raw) {
    return String(raw || '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function isElementVisible(el, domApi) {
    if (!el || el.nodeType !== 1) {
      return false
    }
    const helper = domApi || globalThis.CocoGeminiWebDom
    if (helper && typeof helper.isElementVisibleOffscreen === 'function') {
      return helper.isElementVisibleOffscreen(el)
    }
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
      if (
        cur.hidden === true ||
        cur.hasAttribute?.('hidden') ||
        cur.getAttribute?.('aria-hidden') === 'true'
      ) {
        return false
      }
      const style = cur.style
      if (
        style &&
        (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')
      ) {
        return false
      }
    }
    return true
  }

  function resolveDomApi(domApi) {
    if (domApi) {
      return domApi
    }
    if (globalThis.CocoGeminiWebDom) {
      return globalThis.CocoGeminiWebDom
    }
    if (typeof require === 'function') {
      return require('./content-dom.js')
    }
    return null
  }

  function fillCardInput(inputEl, text) {
    const tag = (inputEl.tagName || '').toLowerCase()
    if (tag === 'input' || tag === 'textarea') {
      inputEl.value = text
    } else {
      inputEl.textContent = text
    }
    const EventCtor = inputEl.ownerDocument?.defaultView?.Event || globalThis.Event
    inputEl.dispatchEvent(new EventCtor('input', { bubbles: true }))
    inputEl.dispatchEvent(new EventCtor('change', { bubbles: true }))
  }

  function createInteractiveCardRegistry(options) {
    const ttlMs = typeof options?.ttlMs === 'number' ? options.ttlMs : DEFAULT_CARD_TTL_MS
    const nowFn = typeof options?.now === 'function' ? options.now : () => Date.now()
    const detectSafetyWall =
      typeof options?.detectSafetyWall === 'function' ? options.detectSafetyWall : null
    const records = new Map()
    let sequence = 0

    function generateCardId() {
      sequence += 1
      return `card-${nowFn()}-${sequence}`
    }

    function scanInteractiveCards(doc, sessionId) {
      if (!doc || typeof doc.querySelectorAll !== 'function' || !sessionId) {
        return []
      }
      const seenNodes = new Set()
      const scanned = []
      const now = nowFn()

      for (const def of CARD_DEFINITIONS) {
        for (const cardEl of Array.from(doc.querySelectorAll(def.selector))) {
          if (seenNodes.has(cardEl) || !isElementVisible(cardEl)) {
            continue
          }
          seenNodes.add(cardEl)
          const elementMap = new Map()
          const actions = []
          const actionNodes = Array.from(cardEl.querySelectorAll(CARD_ACTION_SELECTOR))
          for (let idx = 0; idx < actionNodes.length; idx += 1) {
            const btn = actionNodes[idx]
            if (
              !isElementVisible(btn) ||
              btn.disabled ||
              btn.getAttribute?.('aria-disabled') === 'true'
            ) {
              continue
            }
            const rawId =
              btn.getAttribute?.('data-action-id') ||
              btn.getAttribute?.('data-test-id') ||
              `action-${idx}`
            const actionId = elementMap.has(rawId) ? `${rawId}-${idx}` : rawId
            elementMap.set(actionId, btn)
            actions.push({
              actionId,
              label: normalizeText(btn.getAttribute?.('aria-label') || btn.textContent)
            })
          }
          if (actions.length === 0) {
            continue
          }
          const inputEl = cardEl.querySelector?.(CARD_INPUT_SELECTOR) || null
          const titleEl = cardEl.querySelector?.('h1, h2, h3, h4, [data-test-id="card-title"]')
          const cardId = generateCardId()
          records.set(cardId, {
            cardId,
            sessionId,
            kind: def.kind,
            cardEl,
            inputEl,
            elementMap,
            expiresAt: now + ttlMs,
            consumed: false
          })
          scanned.push({
            cardId,
            sessionId,
            kind: def.kind,
            title: normalizeText(titleEl?.textContent || ''),
            actions,
            hasCustomInput: Boolean(inputEl)
          })
        }
      }
      return scanned
    }

    function clickInteractiveCard(request) {
      const cardId = typeof request?.cardId === 'string' ? request.cardId : ''
      const sessionId = typeof request?.sessionId === 'string' ? request.sessionId : ''
      const actionId = typeof request?.actionId === 'string' ? request.actionId : ''
      const record = records.get(cardId)

      if (!record || record.consumed || nowFn() > record.expiresAt) {
        if (record) {
          record.consumed = true
          records.delete(cardId)
        }
        return { ok: false, errorCode: 'card_expired' }
      }
      if (record.sessionId !== sessionId) {
        return { ok: false, errorCode: 'card_session_mismatch' }
      }
      const actionEl = record.elementMap.get(actionId)
      if (!actionEl || actionEl.isConnected === false) {
        return { ok: false, errorCode: 'card_action_not_found' }
      }
      if (detectSafetyWall) {
        const wallCode = detectSafetyWall(record.cardEl?.ownerDocument)
        if (wallCode) {
          return {
            ok: false,
            errorCode: wallCode,
            safetyWall: wallCode,
            detail: `safety_wall:${wallCode}`
          }
        }
      }
      if (typeof request?.customInputText === 'string' && request.customInputText.length > 0) {
        const targetInput = record.inputEl || record.cardEl.querySelector?.(CARD_INPUT_SELECTOR)
        if (targetInput) {
          fillCardInput(targetInput, request.customInputText)
        }
      }
      // Consume one-time cardId immediately before triggering click to prevent replay.
      record.consumed = true
      records.delete(cardId)
      actionEl.click()
      return { ok: true, cardId, actionId, kind: record.kind }
    }

    return { scanInteractiveCards, clickInteractiveCard }
  }

  function detectPageRecoveryState(doc, url, domApi) {
    const currentUrl = String(url || doc?.location?.href || '')
    const helper = resolveDomApi(domApi)
    const bodyEl = doc?.body || doc?.documentElement
    const visibleText =
      helper && typeof helper.extractNonChatVisibleText === 'function'
        ? helper.extractNonChatVisibleText(doc)
        : String(bodyEl?.innerText ?? bodyEl?.textContent ?? '')
    const accountHint =
      helper && typeof helper.detectNonSensitiveAccountHint === 'function'
        ? helper.detectNonSensitiveAccountHint(doc, currentUrl)
        : null
    // Check managed browser rejection before generic auth_wall so login-page rejections surface clearly.
    if (BROWSER_REJECTED_TEXT_RE.test(visibleText)) {
      return { status: 'browser_rejected', detail: 'managed_browser_rejected' }
    }
    if (helper && typeof helper.detectSafetyWall === 'function') {
      const wallCode = helper.detectSafetyWall(doc, currentUrl)
      if (wallCode) {
        return { status: 'blocked', wallCode, detail: `safety_wall:${wallCode}` }
      }
    }
    let pathname = ''
    try {
      pathname = new URL(currentUrl).pathname
    } catch {
      return { status: 'blocked', wallCode: 'invalid_url', detail: 'invalid_url' }
    }
    if (pathname !== '/app' && !pathname.startsWith('/app/')) {
      return { status: 'blocked', wallCode: 'unexpected_path', detail: pathname }
    }
    const editor = doc?.querySelector?.(EDITOR_SELECTORS) || null
    if (!editor || !isElementVisible(editor, helper)) {
      return { status: 'blocked', wallCode: 'editor_not_ready', detail: 'visible_editor_missing' }
    }
    return { status: 'ready', ...(accountHint ? { accountHint } : {}) }
  }

  const CocoGeminiWebCards = {
    createInteractiveCardRegistry,
    detectPageRecoveryState
  }

  globalThis.CocoGeminiWebCards = CocoGeminiWebCards
  if (typeof module === 'object' && module !== null && module.exports) {
    module.exports = CocoGeminiWebCards
  }
})()
