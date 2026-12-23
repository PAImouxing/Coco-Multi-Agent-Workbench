// Official Gemini Web usage page parser, Settings -> Usage limits navigator, and passive rate-limit banner observer.
;(() => {
  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template'])
  const EDITOR_SELECTOR = '[contenteditable="true"], textarea, rich-textarea'
  const AUTH_URL_RE = /^https?:\/\/accounts\.google\.com\b/i
  const AUTH_TEXT_RE =
    /sign in to continue|sign in with google|please sign in|log in to continue|登录以继续|请先登录|使用\s*google\s*账号登录/i
  const NOT_FOUND_TEXT_RE =
    /\b404\b|page not found|cannot find that page|that[’']s an error|页面不存在|找不到页面|无法找到该页面/i
  const USAGE_SIGNAL_RE =
    /usage\s*limits?|plan\s*usage|your\s*usage|quota|daily\s*limit|monthly\s*limit|remaining\s*usage|用量限制|使用限额|使用量|用量与限额|配额|额度|已使用|剩余额度/i
  const LIMITED_SIGNAL_RE =
    /reached your (?:usage |message |prompt |chat )?limit|limit reached|quota exceeded|no remaining|out of (?:pro|thinking|deep research|free) (?:prompts|messages|requests)|已达到.*?(?:上限|限额)|已达.*?(?:上限|限额)|额度已用完|用量已达上限|使用次数已达上限|超出限额/i
  const RATE_LIMIT_BANNER_RE =
    /reached your (?:usage |message |prompt |chat )?limit|you(?:'ve| have) reached .*?limit|usage limit reached|out of (?:pro|thinking|deep research|free) (?:prompts|messages|requests)|try again (?:later|in|at|after)|too many requests|temporarily limited|已达到.*?(?:使用|用量|对话|消息|请求)?上限|已达.*?(?:上限|限额)|用量已达上限|使用次数已达上限|额度已用完|请求过多|暂时受限|请.*?(?:后再试|稍后再试)/i

  const SETTINGS_EXACT_RE = /^(?:settings|settings\s*&\s*help|设置|设置与帮助|设置和帮助)$/i
  const SETTINGS_LOOSE_RE = /\bsettings\b|设置/i
  const USAGE_LIMITS_MENU_RE = /usage\s*limits?|plan\s*usage|用量限制|使用限额|使用量|用量与限额/i

  const INTERACTIVE_SELECTOR =
    'button, a, [role="button"], [role="menuitem"], [role="tab"], [role="option"], [tabindex]'
  const BANNER_CANDIDATE_SELECTOR = [
    '[role="alert"]',
    '[role="status"]',
    '[aria-live]',
    '[data-test-id*="limit"]',
    '[data-test-id*="banner"]',
    '[data-test-id*="quota"]',
    '[data-test-id*="toast"]',
    '[data-test-id*="snackbar"]',
    '[class*="banner"]',
    '[class*="alert"]',
    '[class*="toast"]',
    '[class*="snackbar"]',
    '[class*="limit"]',
    '[class*="notice"]',
    'aside'
  ].join(', ')
  const CHAT_MESSAGE_ANCESTOR_SELECTOR = [
    'model-response',
    '.model-response',
    '.model-response-text',
    '.response-container',
    '.response-content',
    '[data-test-id*="response"]',
    '[data-message-author-role="model"]',
    '[data-message-author-role="user"]',
    'message-content',
    '.message-content',
    'user-query',
    '.user-query',
    '[data-test-id*="user-query"]',
    '[contenteditable="true"]',
    'textarea',
    'rich-textarea',
    'input'
  ].join(', ')

  const MONTH_MAP = {
    jan: 0,
    january: 0,
    feb: 1,
    february: 1,
    mar: 2,
    march: 2,
    apr: 3,
    april: 3,
    may: 4,
    jun: 5,
    june: 5,
    jul: 6,
    july: 6,
    aug: 7,
    august: 7,
    sep: 8,
    sept: 8,
    september: 8,
    oct: 9,
    october: 9,
    nov: 10,
    november: 10,
    dec: 11,
    december: 11
  }

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  function normalizeWhitespace(raw) {
    return String(raw || '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function clampPercent(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return null
    }
    const clamped = Math.max(0, Math.min(100, value))
    return Math.round(clamped * 100) / 100
  }

  function resolveDomApi(overrideApi) {
    if (overrideApi && typeof overrideApi === 'object') {
      return overrideApi
    }
    if (globalThis.CocoGeminiWebDom && typeof globalThis.CocoGeminiWebDom === 'object') {
      return globalThis.CocoGeminiWebDom
    }
    return null
  }

  function isHiddenByAttrOrStyle(el) {
    if (
      el.hidden === true ||
      el.hasAttribute?.('hidden') ||
      el.getAttribute?.('aria-hidden') === 'true'
    ) {
      return true
    }
    const view = el.ownerDocument?.defaultView || globalThis
    const style =
      typeof view?.getComputedStyle === 'function' ? view.getComputedStyle(el) : el.style
    if (!style) {
      return false
    }
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse'
    ) {
      return true
    }
    return style.opacity !== '' && style.opacity !== undefined && Number(style.opacity) === 0
  }

  function isVisible(el, domApi) {
    if (!el || el.nodeType !== 1) {
      return false
    }
    if (domApi && typeof domApi.isElementVisibleOffscreen === 'function') {
      return Boolean(domApi.isElementVisibleOffscreen(el))
    }
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
      if (isHiddenByAttrOrStyle(cur)) {
        return false
      }
    }
    return true
  }

  function readVisibleText(root, domApi) {
    if (!root) {
      return ''
    }
    const parts = []
    function walk(node) {
      if (!node) {
        return
      }
      if (node.nodeType === 3) {
        const text = normalizeWhitespace(node.nodeValue || '')
        if (text) {
          parts.push(text)
        }
        return
      }
      if (node.nodeType !== 1) {
        return
      }
      const tag = String(node.tagName || '').toLowerCase()
      if (SKIP_TAGS.has(tag) || !isVisible(node, domApi)) {
        return
      }
      for (const child of Array.from(node.childNodes || [])) {
        walk(child)
      }
    }
    walk(root)
    return normalizeWhitespace(parts.join(' '))
  }

  function extractResetText(text) {
    const normalized = normalizeWhitespace(text)
    if (!normalized) {
      return null
    }
    const enSeg = '(?:[^.,;!\\n]|,(?=\\s*(?:\\d{1,2}:\\d{2}|\\d{4}\\b|at\\s+\\d{1,2}:\\d{2})))'
    const patterns = [
      new RegExp(
        `(?:resets?|renews?|refreshes?|available again|try again)\\s+(?:in\\s+${enSeg}+|at\\s+${enSeg}+|on\\s+${enSeg}+|tomorrow${enSeg}*|today${enSeg}*|after\\s+${enSeg}+)`,
        'i'
      ),
      /(?:重置时间|恢复时间|刷新时间)[：:]\s*[^。；！\n]+/i,
      /(?:将于|将在|预计)?\s*(?:今天|明天|后天|\d{1,2}月\d{1,2}日|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d+\s*(?:小时|分钟|天)(?:\s*\d+\s*分钟)?后?)[^。；！\n]*?(?:重置|恢复|刷新)/i,
      /(?:将于|将在)\s*[^。；！\n]+?(?:重置|恢复|刷新)/i,
      /请(?:在|于)?\s*[^。；！\n]+?(?:后再试|后重试|重试)/i
    ]
    for (const re of patterns) {
      const match = re.exec(normalized)
      if (match && match[0]) {
        return match[0].replace(/[.,;!?。；！？]+$/g, '').trim()
      }
    }
    return null
  }

  function applyAmPm(hour, meridiem) {
    const m = String(meridiem || '').toLowerCase()
    if (m === 'pm' || m === '下午' || m === '晚上') {
      return hour < 12 ? hour + 12 : hour
    }
    if (m === 'am' || m === '上午' || m === '凌晨') {
      return hour === 12 ? 0 : hour
    }
    return hour
  }

  function parseResetTime(resetText, nowMs) {
    const text = normalizeWhitespace(resetText)
    if (!text) {
      return null
    }
    const baseMs = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now()

    // 1. Relative durations: "in 2 hours 30 minutes", "3小时30分钟后", "45 minutes"
    const relDays = /(?:(\d+)\s*(?:days?|d\b|天))/i.exec(text)
    const relHours = /(?:(\d+)\s*(?:hours?|hrs?|h\b|小时))/i.exec(text)
    const relMinutes = /(?:(\d+)\s*(?:minutes?|mins?|m\b|分钟))/i.exec(text)
    if (
      (relDays || relHours || relMinutes) &&
      (/\bin\b|后|after/i.test(text) || !/\d{1,2}:\d{2}/.test(text))
    ) {
      const days = relDays ? Number(relDays[1]) : 0
      const hours = relHours ? Number(relHours[1]) : 0
      const minutes = relMinutes ? Number(relMinutes[1]) : 0
      const totalMs = ((days * 24 + hours) * 60 + minutes) * 60_000
      if (totalMs > 0) {
        return baseMs + totalMs
      }
    }

    // 2. ISO-like YYYY-MM-DD HH:mm
    const isoMatch = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2}))?/.exec(text)
    if (isoMatch) {
      const dt = new Date(
        Number(isoMatch[1]),
        Number(isoMatch[2]) - 1,
        Number(isoMatch[3]),
        isoMatch[4] ? Number(isoMatch[4]) : 0,
        isoMatch[5] ? Number(isoMatch[5]) : 0,
        0,
        0
      )
      if (Number.isFinite(dt.getTime())) {
        return dt.getTime()
      }
    }

    // 3. English Month Day (+ optional year, optional time): "Dec 22, 6:00 PM"
    const enDateMatch =
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:,?\s*(\d{4}))?(?:(?:,?\s*at|,|\s)+(\d{1,2}):(\d{2})\s*(am|pm)?)?/i.exec(
        text
      )
    if (enDateMatch) {
      const monthIdx = MONTH_MAP[enDateMatch[1].toLowerCase()]
      const baseDate = new Date(baseMs)
      const year = enDateMatch[3] ? Number(enDateMatch[3]) : baseDate.getFullYear()
      const day = Number(enDateMatch[2])
      const hour = enDateMatch[4] ? applyAmPm(Number(enDateMatch[4]), enDateMatch[6]) : 0
      const minute = enDateMatch[5] ? Number(enDateMatch[5]) : 0
      const dt = new Date(year, monthIdx, day, hour, minute, 0, 0)
      if (Number.isFinite(dt.getTime())) {
        return dt.getTime()
      }
    }

    // 4. Chinese Month Day (+ optional meridiem + time): "12月22日 18:00"
    const zhDateMatch =
      /(\d{1,2})月(\d{1,2})日(?:\s*(上午|下午|晚上|凌晨)?\s*(\d{1,2}):(\d{2}))?/.exec(text)
    if (zhDateMatch) {
      const baseDate = new Date(baseMs)
      const monthIdx = Number(zhDateMatch[1]) - 1
      const day = Number(zhDateMatch[2])
      const hour = zhDateMatch[4] ? applyAmPm(Number(zhDateMatch[4]), zhDateMatch[3]) : 0
      const minute = zhDateMatch[5] ? Number(zhDateMatch[5]) : 0
      const dt = new Date(baseDate.getFullYear(), monthIdx, day, hour, minute, 0, 0)
      if (Number.isFinite(dt.getTime())) {
        return dt.getTime()
      }
    }

    // 5. Today / Tomorrow / Time-of-day: "tomorrow at 9:30 AM", "明天 18:00", "at 6:00 PM"
    const timeMatch = /(上午|下午|晚上|凌晨)?\s*(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(text)
    if (timeMatch) {
      const meridiem = timeMatch[4] || timeMatch[1] || ''
      const hour = applyAmPm(Number(timeMatch[2]), meridiem)
      const minute = Number(timeMatch[3])
      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
        const dt = new Date(baseMs)
        dt.setSeconds(0, 0)
        dt.setHours(hour, minute, 0, 0)
        if (/tomorrow|明天/i.test(text)) {
          dt.setDate(dt.getDate() + 1)
        } else if (/后天/.test(text)) {
          dt.setDate(dt.getDate() + 2)
        } else if (!/today|今天/i.test(text) && dt.getTime() <= baseMs) {
          dt.setDate(dt.getDate() + 1)
        }
        return dt.getTime()
      }
    }

    return null
  }

  function parseProgressBar(bar) {
    const rawNow = bar.getAttribute?.('aria-valuenow') ?? bar.getAttribute?.('value')
    if (rawNow === null || rawNow === undefined || String(rawNow).trim() === '') {
      return null
    }
    const nowVal = Number(rawNow)
    if (!Number.isFinite(nowVal)) {
      return null
    }
    const rawMax = bar.getAttribute?.('aria-valuemax') ?? bar.getAttribute?.('max')
    const rawMin = bar.getAttribute?.('aria-valuemin') ?? bar.getAttribute?.('min')
    const maxVal =
      rawMax !== null && rawMax !== undefined && String(rawMax).trim() !== '' ? Number(rawMax) : 100
    const minVal =
      rawMin !== null && rawMin !== undefined && String(rawMin).trim() !== '' ? Number(rawMin) : 0
    if (!Number.isFinite(maxVal) || !Number.isFinite(minVal) || maxVal <= minVal) {
      return null
    }
    const pct = clampPercent(((nowVal - minVal) / (maxVal - minVal)) * 100)
    if (pct === null) {
      return null
    }
    const hint = normalizeWhitespace(
      `${bar.getAttribute?.('aria-label') || ''} ${bar.getAttribute?.('aria-valuetext') || ''}`
    )
    const isRemaining = /remaining|left|available|剩余|可用/i.test(hint)
    if (isRemaining) {
      return { usedPercent: clampPercent(100 - pct), remainingPercent: pct }
    }
    return { usedPercent: pct, remainingPercent: clampPercent(100 - pct) }
  }

  function parsePercentFromText(text) {
    const normalized = normalizeWhitespace(text)
    if (!normalized) {
      return { usedPercent: null, remainingPercent: null }
    }
    let usedPercent = null
    let remainingPercent = null

    const usedPatterns = [
      /(\d+(?:\.\d+)?)\s*%\s*(?:used|consumed|of\s+(?:your\s+)?(?:limit|quota))/i,
      /(?:used|usage)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%/i,
      /(?:已使用|已用|用量|使用量)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%/i,
      /(\d+(?:\.\d+)?)\s*%\s*(?:已使用|已用)/i
    ]
    for (const re of usedPatterns) {
      const m = re.exec(normalized)
      if (m) {
        usedPercent = clampPercent(Number(m[1]))
        break
      }
    }

    const remainingPatterns = [
      /(\d+(?:\.\d+)?)\s*%\s*(?:remaining|left|available)/i,
      /(?:remaining|left)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%/i,
      /(?:剩余|还剩|可用)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%/i,
      /(\d+(?:\.\d+)?)\s*%\s*(?:剩余|可用)/i
    ]
    for (const re of remainingPatterns) {
      const m = re.exec(normalized)
      if (m) {
        remainingPercent = clampPercent(Number(m[1]))
        break
      }
    }

    if (usedPercent !== null && remainingPercent === null) {
      remainingPercent = clampPercent(100 - usedPercent)
    } else if (remainingPercent !== null && usedPercent === null) {
      usedPercent = clampPercent(100 - remainingPercent)
    }

    return { usedPercent, remainingPercent }
  }

  function extractItemLabel(container, bar, domApi) {
    const heading = container.querySelector?.(
      'h1, h2, h3, h4, h5, h6, [role="heading"], .label, .title, .tier-name, .model-name, dt, strong'
    )
    if (heading && isVisible(heading, domApi)) {
      const label = normalizeWhitespace(readVisibleText(heading, domApi))
      if (label) {
        return label
      }
    }
    const firstCell =
      container.tagName?.toLowerCase() === 'tr' ? container.querySelector?.('th, td') : null
    if (firstCell && isVisible(firstCell, domApi)) {
      const label = normalizeWhitespace(readVisibleText(firstCell, domApi))
      if (label) {
        return label
      }
    }
    const barLabel = normalizeWhitespace(bar?.getAttribute?.('aria-label') || '')
    if (barLabel) {
      return (
        barLabel.replace(/\s*(?:usage|progress|used|remaining|用量|进度)$/i, '').trim() || barLabel
      )
    }
    const full = readVisibleText(container, domApi)
    const stripped = full
      .replace(/\d+(?:\.\d+)?\s*%.*$/i, '')
      .replace(/(?:resets?|renews?|将于|将在|重置).*$/i, '')
      .trim()
    return stripped.slice(0, 80) || 'Usage'
  }

  function extractUsageItems(root, domApi, nowMs) {
    const candidates = new Set()
    const bars = Array.from(
      root.querySelectorAll?.('[role="progressbar"], progress, meter') || []
    ).filter((el) => isVisible(el, domApi))
    for (const bar of bars) {
      const card =
        bar.closest?.(
          '[data-test-id*="usage-item"], [data-test-id*="tier"], [data-test-id*="quota"], .usage-item, .usage-tier, .usage-row, .quota-item, [role="listitem"], li, tr, section, article'
        ) || bar.parentElement
      if (card && card !== root && root.contains(card) && isVisible(card, domApi)) {
        candidates.add(card)
      }
    }

    const structuredNodes = Array.from(
      root.querySelectorAll?.(
        '[data-test-id*="usage-item"], [data-test-id*="tier"], [data-test-id*="quota"], .usage-item, .usage-tier, .usage-row, .quota-item, [role="listitem"], li, tr'
      ) || []
    ).filter((el) => isVisible(el, domApi))
    for (const node of structuredNodes) {
      const text = readVisibleText(node, domApi)
      if (!text) {
        continue
      }
      const pct = parsePercentFromText(text)
      const hasReset = extractResetText(text) !== null
      const hasBar = Boolean(node.querySelector?.('[role="progressbar"], progress, meter'))
      if (hasBar || pct.usedPercent !== null || pct.remainingPercent !== null || hasReset) {
        candidates.add(node)
      }
    }

    // Drop ancestor containers that wrap another candidate so items are not duplicated.
    const list = Array.from(candidates).filter(
      (node) => !Array.from(candidates).some((other) => other !== node && node.contains(other))
    )

    const items = []
    for (const node of list) {
      const text = readVisibleText(node, domApi)
      if (!text) {
        continue
      }
      const bar = Array.from(
        node.querySelectorAll?.('[role="progressbar"], progress, meter') || []
      ).find((el) => isVisible(el, domApi))
      const barPct = bar ? parseProgressBar(bar) : null
      const textPct = parsePercentFromText(text)
      const usedPercent = barPct ? barPct.usedPercent : textPct.usedPercent
      const remainingPercent = barPct ? barPct.remainingPercent : textPct.remainingPercent
      const resetText = extractResetText(text)
      const resetsAt = parseResetTime(resetText, nowMs)
      const label = extractItemLabel(node, bar, domApi)
      items.push({
        label,
        usedPercent,
        remainingPercent,
        resetsAt,
        resetText,
        ...(text !== label ? { detailText: text } : {})
      })
    }
    return items
  }

  const USAGE_ITEM_TEST_ID_RE = /(?:item|row|tier|card)/i

  function isStandaloneUsageContainer(el) {
    if (!el || typeof el.matches !== 'function') {
      return false
    }
    if (el.matches('[role="dialog"], [aria-modal="true"]')) {
      return true
    }
    if (el.matches('[data-test-id*="usage"]')) {
      const testId = String(el.getAttribute?.('data-test-id') || '')
      return !USAGE_ITEM_TEST_ID_RE.test(testId)
    }
    return false
  }

  function hasNumericProgressBar(container, domApi) {
    return Array.from(
      container.querySelectorAll?.('[role="progressbar"], progress, meter') || []
    ).some((el) => isVisible(el, domApi) && parseProgressBar(el) !== null)
  }

  function resolveUsageRoot(doc, domApi) {
    const dialogs = Array.from(
      doc.querySelectorAll?.('[role="dialog"], [aria-modal="true"]') || []
    ).filter((el) => isVisible(el, domApi))
    for (const dialog of dialogs) {
      const text = readVisibleText(dialog, domApi)
      if (
        hasNumericProgressBar(dialog, domApi) ||
        USAGE_SIGNAL_RE.test(text) ||
        LIMITED_SIGNAL_RE.test(text)
      ) {
        return dialog
      }
    }
    const usageContainers = Array.from(
      doc.querySelectorAll?.('[data-test-id*="usage"]') || []
    ).filter((el) => isVisible(el, domApi) && isStandaloneUsageContainer(el))
    if (usageContainers.length === 1) {
      const container = usageContainers[0]
      const text = readVisibleText(container, domApi)
      if (
        hasNumericProgressBar(container, domApi) ||
        USAGE_SIGNAL_RE.test(text) ||
        LIMITED_SIGNAL_RE.test(text)
      ) {
        return container
      }
    }
    const main = doc.querySelector?.('main, [role="main"]')
    if (main && isVisible(main, domApi)) {
      const mainText = readVisibleText(main, domApi)
      if (
        hasNumericProgressBar(main, domApi) ||
        USAGE_SIGNAL_RE.test(mainText) ||
        LIMITED_SIGNAL_RE.test(mainText)
      ) {
        return main
      }
    }
    return doc.body || doc.documentElement
  }

  function emptyUnavailableResult() {
    return {
      status: 'unavailable',
      usedPercent: null,
      remainingPercent: null,
      resetsAt: null,
      resetText: null,
      items: []
    }
  }

  function parseUsageDocument(doc, options = {}) {
    if (!doc || !(doc.body || doc.documentElement)) {
      return emptyUnavailableResult()
    }
    const domApi = resolveDomApi(options.domApi)
    const nowMs =
      typeof options.now === 'function'
        ? options.now()
        : typeof options.nowMs === 'number'
          ? options.nowMs
          : Date.now()
    const currentUrl = String(options.url || doc.location?.href || '')

    if (AUTH_URL_RE.test(currentUrl)) {
      return emptyUnavailableResult()
    }

    const root = resolveUsageRoot(doc, domApi)
    const rootText = readVisibleText(root, domApi)
    const titleText = normalizeWhitespace(doc.title || '')
    const visibleBars = Array.from(
      root.querySelectorAll?.('[role="progressbar"], progress, meter') || []
    ).filter((el) => isVisible(el, domApi))
    // Ignore indeterminate loading spinners that carry no numeric aria-valuenow.
    const numericBars = visibleBars.filter((bar) => parseProgressBar(bar) !== null)

    const hasUsageSignal =
      numericBars.length > 0 || USAGE_SIGNAL_RE.test(rootText) || LIMITED_SIGNAL_RE.test(rootText)

    if (!hasUsageSignal) {
      return emptyUnavailableResult()
    }

    const bodyText = readVisibleText(doc.body || doc.documentElement, domApi)
    if (NOT_FOUND_TEXT_RE.test(`${titleText} ${bodyText}`) && numericBars.length === 0) {
      return emptyUnavailableResult()
    }
    if (AUTH_TEXT_RE.test(bodyText) && numericBars.length === 0) {
      return emptyUnavailableResult()
    }

    // Guard against redirecting back to the normal chat page with no usage view open.
    const editor = doc.querySelector?.(EDITOR_SELECTOR)
    const hasVisibleEditor = Boolean(editor && isVisible(editor, domApi))
    const isDialogRoot = isStandaloneUsageContainer(root)
    if (hasVisibleEditor && !isDialogRoot && numericBars.length === 0) {
      return emptyUnavailableResult()
    }

    const items = extractUsageItems(root, domApi, nowMs)
    let usedPercent = null
    let remainingPercent = null

    if (items.length === 1) {
      usedPercent = items[0].usedPercent
      remainingPercent = items[0].remainingPercent
    } else if (items.length === 0) {
      const barPct = numericBars.length > 0 ? parseProgressBar(numericBars[0]) : null
      const textPct = parsePercentFromText(rootText)
      usedPercent = barPct ? barPct.usedPercent : textPct.usedPercent
      remainingPercent = barPct ? barPct.remainingPercent : textPct.remainingPercent
    } else {
      // Only populate top-level percentage when a top-level bar sits outside all item containers.
      const topBar = numericBars.find(
        (bar) =>
          !items.some(
            (item) =>
              item.detailText &&
              bar.parentElement &&
              readVisibleText(bar.parentElement, domApi) === item.detailText
          )
      )
      if (topBar && numericBars.length > items.length) {
        const topPct = parseProgressBar(topBar)
        if (topPct) {
          usedPercent = topPct.usedPercent
          remainingPercent = topPct.remainingPercent
        }
      }
    }

    const resetText =
      extractResetText(rootText) || items.find((item) => item.resetText)?.resetText || null
    const resetsAt =
      parseResetTime(resetText, nowMs) ??
      items.find((item) => item.resetsAt !== null)?.resetsAt ??
      null

    const hasNumeric =
      usedPercent !== null ||
      remainingPercent !== null ||
      items.some((item) => item.usedPercent !== null || item.remainingPercent !== null)
    const isLimited =
      LIMITED_SIGNAL_RE.test(rootText) ||
      usedPercent === 100 ||
      remainingPercent === 0 ||
      (items.length > 0 &&
        items.every((item) => item.usedPercent === 100 || item.remainingPercent === 0))

    let status = 'unavailable'
    if (isLimited) {
      status = 'limited'
    } else if (hasNumeric) {
      status = 'ok'
    } else if (rootText) {
      status = 'text_only'
    }

    const accountHint =
      domApi && typeof domApi.detectNonSensitiveAccountHint === 'function'
        ? domApi.detectNonSensitiveAccountHint(doc, currentUrl)
        : null

    return {
      status,
      ...(rootText ? { summaryText: rootText.slice(0, 400) } : {}),
      ...(accountHint ? { accountHint } : {}),
      usedPercent,
      remainingPercent,
      resetsAt,
      resetText,
      items
    }
  }

  function readControlLabel(el, domApi) {
    return normalizeWhitespace(
      el.getAttribute?.('aria-label') ||
        el.getAttribute?.('title') ||
        readVisibleText(el, domApi) ||
        el.textContent ||
        ''
    )
  }

  function findClickableByPattern(doc, exactRe, looseRe, domApi) {
    const nodes = Array.from(doc.querySelectorAll?.(INTERACTIVE_SELECTOR) || []).filter((el) =>
      isVisible(el, domApi)
    )
    let looseMatch = null
    for (const el of nodes) {
      const label = readControlLabel(el, domApi)
      if (!label) {
        continue
      }
      if (exactRe && exactRe.test(label)) {
        return el
      }
      if (!looseMatch && looseRe && looseRe.test(label)) {
        looseMatch = el
      }
    }
    return looseMatch
  }

  async function navigateToUsageLimits(doc, options = {}) {
    if (!doc || !(doc.body || doc.documentElement)) {
      return emptyUnavailableResult()
    }
    const domApi = resolveDomApi(options.domApi)
    const timeoutMs =
      typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 5000
    const pollIntervalMs =
      typeof options.pollIntervalMs === 'number' && options.pollIntervalMs > 0
        ? options.pollIntervalMs
        : 100
    const deadline = Date.now() + timeoutMs

    const initial = parseUsageDocument(doc, options)
    if (initial.status !== 'unavailable') {
      return initial
    }

    let usageMenuItem = findClickableByPattern(doc, null, USAGE_LIMITS_MENU_RE, domApi)
    if (!usageMenuItem) {
      const settingsBtn = findClickableByPattern(doc, SETTINGS_EXACT_RE, SETTINGS_LOOSE_RE, domApi)
      if (!settingsBtn) {
        return emptyUnavailableResult()
      }
      settingsBtn.click()
      while (Date.now() < deadline) {
        usageMenuItem = findClickableByPattern(doc, null, USAGE_LIMITS_MENU_RE, domApi)
        if (usageMenuItem) {
          break
        }
        await delay(pollIntervalMs)
      }
    }

    if (!usageMenuItem) {
      return emptyUnavailableResult()
    }

    usageMenuItem.click()
    while (Date.now() < deadline) {
      const parsed = parseUsageDocument(doc, options)
      if (parsed.status !== 'unavailable') {
        return parsed
      }
      await delay(pollIntervalMs)
    }

    return parseUsageDocument(doc, options)
  }

  function detectRateLimitBanner(doc, options = {}) {
    if (!doc || !(doc.body || doc.documentElement)) {
      return null
    }
    const domApi = resolveDomApi(options.domApi)
    const nowMs =
      typeof options.now === 'function'
        ? options.now()
        : typeof options.nowMs === 'number'
          ? options.nowMs
          : Date.now()

    const excludeSelector =
      typeof domApi?.CHAT_CONTENT_EXCLUDE_SELECTOR === 'string' &&
      domApi.CHAT_CONTENT_EXCLUDE_SELECTOR.trim()
        ? domApi.CHAT_CONTENT_EXCLUDE_SELECTOR
        : CHAT_MESSAGE_ANCESTOR_SELECTOR

    const candidates = Array.from(doc.querySelectorAll?.(BANNER_CANDIDATE_SELECTOR) || []).filter(
      (el) => {
        if (!isVisible(el, domApi)) {
          return false
        }
        // Never treat chat replies, editors, or live regions wrapping them as official rate-limit banners.
        if (el.closest?.(excludeSelector) || el.querySelector?.(excludeSelector)) {
          return false
        }
        return true
      }
    )

    let bestText = null
    for (const el of candidates) {
      const text = readVisibleText(el, domApi)
      if (!text || !RATE_LIMIT_BANNER_RE.test(text)) {
        continue
      }
      if (bestText === null || text.length < bestText.length) {
        bestText = text
      }
    }

    if (!bestText) {
      return null
    }

    const resetText = extractResetText(bestText)
    const resetsAt = parseResetTime(resetText, nowMs)
    return {
      bannerText: bestText,
      resetText,
      resetsAt
    }
  }

  function isUsagePageLocation(doc) {
    const pathname = String(doc?.location?.pathname || '')
    if (/^\/(?:u\/\d+\/)?usage(?:\/|$)/i.test(pathname)) {
      return true
    }
    const rawUrl = String(doc?.location?.href || doc?.URL || '')
    if (!rawUrl) {
      return false
    }
    try {
      const parsed = new URL(rawUrl)
      return /^\/(?:u\/\d+\/)?usage(?:\/|$)/i.test(parsed.pathname)
    } catch {
      return false
    }
  }

  function createRateLimitBannerObserver(options = {}) {
    const doc = options.doc || globalThis.document
    const now = typeof options.now === 'function' ? options.now : () => Date.now()
    const domApi = resolveDomApi(options.domApi)
    const debounceMs =
      typeof options.debounceMs === 'number' && options.debounceMs >= 0 ? options.debounceMs : 150
    const sendEvent =
      typeof options.onBanner === 'function'
        ? options.onBanner
        : typeof options.sendMessage === 'function'
          ? options.sendMessage
          : (event) => {
              try {
                const maybePromise = globalThis.chrome?.runtime?.sendMessage?.(event)
                if (maybePromise && typeof maybePromise.catch === 'function') {
                  maybePromise.catch(() => undefined)
                }
              } catch {
                // Ignore transient extension messaging errors.
              }
            }

    let observer = null
    let debounceTimer = null
    let lastBannerText = null
    let running = false

    function scan() {
      if (isUsagePageLocation(doc)) {
        return null
      }
      const detected = detectRateLimitBanner(doc, { now, domApi })
      if (!detected) {
        lastBannerText = null
        return null
      }
      if (detected.bannerText === lastBannerText) {
        return null
      }
      lastBannerText = detected.bannerText
      const accountHint =
        domApi && typeof domApi.detectNonSensitiveAccountHint === 'function'
          ? domApi.detectNonSensitiveAccountHint(doc, doc?.location?.href || '')
          : null
      const event = {
        type: 'RATE_LIMIT_BANNER',
        payload: {
          bannerText: detected.bannerText,
          resetText: detected.resetText,
          resetsAt: detected.resetsAt,
          detectedAt: now(),
          ...(accountHint ? { accountHint } : {})
        }
      }
      sendEvent(event)
      return event
    }

    function scheduleScan() {
      if (!running) {
        return
      }
      if (debounceMs === 0) {
        scan()
        return
      }
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer)
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        if (running) {
          scan()
        }
      }, debounceMs)
    }

    function start() {
      if (running || !doc) {
        return stop
      }
      running = true
      scan()
      const ObserverCtor = doc.defaultView?.MutationObserver || globalThis.MutationObserver
      const target = doc.body || doc.documentElement
      if (typeof ObserverCtor === 'function' && target) {
        observer = new ObserverCtor(() => {
          scheduleScan()
        })
        observer.observe(target, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['style', 'class', 'hidden', 'aria-hidden']
        })
      }
      return stop
    }

    function stop() {
      running = false
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer)
        debounceTimer = null
      }
      if (observer) {
        observer.disconnect()
        observer = null
      }
    }

    return { start, stop, scan }
  }

  if (globalThis.chrome?.runtime?.onMessage?.addListener) {
    globalThis.chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || typeof msg.type !== 'string') {
        return false
      }
      if (msg.type === 'READ_USAGE_PAGE') {
        Promise.resolve()
          .then(() => parseUsageDocument(globalThis.document, msg.payload || {}))
          .then((result) => {
            sendResponse({ ok: result.status !== 'unavailable', ...result })
          })
          .catch((err) => {
            sendResponse({
              ok: false,
              ...emptyUnavailableResult(),
              errorCode: 'usage_parse_failed',
              detail: err instanceof Error ? err.message : String(err)
            })
          })
        return true
      }
      if (msg.type === 'NAVIGATE_USAGE_LIMITS') {
        navigateToUsageLimits(globalThis.document, msg.payload || {})
          .then((result) => {
            sendResponse({ ok: result.status !== 'unavailable', ...result })
          })
          .catch((err) => {
            sendResponse({
              ok: false,
              ...emptyUnavailableResult(),
              errorCode: 'usage_parse_failed',
              detail: err instanceof Error ? err.message : String(err)
            })
          })
        return true
      }
      return false
    })
  }

  if (
    globalThis.document !== undefined &&
    globalThis.chrome?.runtime?.sendMessage &&
    /(?:^|\.)gemini\.google\.com$/i.test(String(globalThis.location?.hostname || '')) &&
    !isUsagePageLocation(globalThis.document)
  ) {
    const defaultBannerObserver = createRateLimitBannerObserver({ doc: globalThis.document })
    defaultBannerObserver.start()
  }

  const CocoGeminiWebUsage = {
    parseUsageDocument,
    navigateToUsageLimits,
    detectRateLimitBanner,
    createRateLimitBannerObserver,
    parseResetTime
  }

  globalThis.CocoGeminiWebUsage = CocoGeminiWebUsage
  if (typeof module === 'object' && module !== null && module.exports) {
    module.exports = CocoGeminiWebUsage
  }
})()
