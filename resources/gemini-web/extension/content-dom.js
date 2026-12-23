// Pure DOM parsing & safety-wall helpers for the Coco Gemini Web MV3 content script.
const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template'])
const BLOCK_TAGS = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'main'])
const INLINE_WRAP = { strong: '**', b: '**', em: '*', i: '*' }
const THOUGHT_SELECTOR = '[data-test-id*="thought"], .thought-content, model-thoughts'
const SOURCE_LINK_SELECTOR = [
  '[data-test-id*="source"] a[href], [data-test-id*="citation"] a[href]',
  '.search-sources a[href], .grounding-sources a[href]',
  '.sources-list a[href], source-footnote a[href]'
].join(', ')
const EDITOR_SELECTOR = '[contenteditable="true"], textarea, rich-textarea'
const CHAT_CONTENT_EXCLUDE_SELECTOR = [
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
const ACCOUNT_BUTTON_SELECTOR = [
  'a[aria-label*="Google Account"]',
  'button[aria-label*="Google Account"]',
  'a[aria-label*="Google 账号"]',
  'button[aria-label*="Google 账号"]',
  'a[aria-label*="Google 帐号"]',
  'button[aria-label*="Google 帐号"]',
  'a[href*="accounts.google.com/SignOutOptions"]',
  '[data-ogsr-up] a[aria-label]',
  '[data-ogsr-up] button[aria-label]'
].join(', ')
const CAPTCHA_URL_RE = /sorry\/index|recaptcha|challenge\/recaptcha/i
const CAPTCHA_TEXT_RE =
  /\brecaptcha\b|verify you are human|confirm you(?:'re| are) not a robot|人机验证|验证码/i
const RATE_LIMIT_TEXT_RE =
  /reached your (?:usage |message |prompt |chat )?limit|you(?:'ve| have) reached .*?limit|usage limit reached|out of (?:pro|thinking|deep research|free) (?:prompts|messages|requests)|try again later|too many requests|rate limit|temporarily limited|已达到.*?(?:使用|用量|对话|消息|请求)?上限|已达.*?(?:上限|限额)|用量已达上限|使用次数已达上限|额度已用完|请求过多|稍后再试/i
const AUTH_URL_RE = /^https?:\/\/accounts\.google\.com\b/i
const AUTH_TEXT_RE =
  /sign in to continue|sign in with google|please sign in|log in to continue|登录以继续|请先登录|使用\s*google\s*账号登录/i

function isHiddenByStyleOrAttr(el) {
  if (
    el.hidden === true ||
    el.hasAttribute?.('hidden') ||
    el.getAttribute?.('aria-hidden') === 'true'
  ) {
    return true
  }
  const view = el.ownerDocument?.defaultView || globalThis
  const style = typeof view?.getComputedStyle === 'function' ? view.getComputedStyle(el) : el.style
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

function isElementVisibleOffscreen(el) {
  if (!el || el.nodeType !== 1) {
    return false
  }
  for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
    if (isHiddenByStyleOrAttr(cur)) {
      return false
    }
  }
  // Offscreen windows report negative x/y (e.g. -32000), so check non-zero dimensions only.
  const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null
  if ((rect && (rect.width > 0 || rect.height > 0)) || el.offsetWidth > 0 || el.offsetHeight > 0) {
    return true
  }
  return String(el.textContent || '').trim().length > 0
}

function sanitizeHref(rawHref) {
  const trimmed = String(rawHref || '').trim()
  if (/^(?:https?:|mailto:)/i.test(trimmed) || /^(?:\/|#|\.\.?\/)/.test(trimmed)) {
    return trimmed
  }
  return null
}

function extractCodeLanguage(codeEl, preEl) {
  for (const node of [codeEl, preEl]) {
    if (!node || typeof node.getAttribute !== 'function') {
      continue
    }
    const langAttr = node.getAttribute('data-lang') || node.getAttribute('data-language') || ''
    if (langAttr.trim()) {
      return langAttr.trim()
    }
    const match = /\blanguage-([a-z0-9_+#.-]+)/i.exec(node.getAttribute('class') || '')
    if (match) {
      return match[1]
    }
  }
  return ''
}

function normalizeMarkdown(raw) {
  return String(raw || '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function renderTable(tableEl) {
  const rows = Array.from(tableEl.querySelectorAll('tr'))
    .map((row) =>
      Array.from(row.children || [])
        .filter((cell) => /^(?:th|td)$/i.test(cell.tagName || ''))
        .map((cell) => renderChildren(cell, 0).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'))
    )
    .filter((cells) => cells.length > 0)
  if (rows.length === 0) {
    return ''
  }
  const colCount = Math.max(...rows.map((row) => row.length))
  const formatRow = (row) =>
    `| ${Array.from({ length: colCount }, (_, idx) => row[idx] || '').join(' | ')} |`
  const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`
  return `\n\n${[formatRow(rows[0]), sep, ...rows.slice(1).map(formatRow)].join('\n')}\n\n`
}

function renderList(listEl, ordered, listDepth) {
  const items = Array.from(listEl.children || []).filter((el) => /^li$/i.test(el.tagName || ''))
  if (items.length === 0) {
    return ''
  }
  const indent = '  '.repeat(listDepth)
  const lines = items.map((item, idx) => {
    const marker = ordered ? `${idx + 1}. ` : '- '
    const inlineParts = []
    const nestedParts = []
    for (const child of Array.from(item.childNodes || [])) {
      const tag = child.nodeType === 1 ? (child.tagName || '').toLowerCase() : ''
      if (tag === 'ul' || tag === 'ol') {
        const block = renderList(child, tag === 'ol', listDepth + 1)
        if (block) {
          nestedParts.push(block)
        }
      } else {
        inlineParts.push(renderNode(child, listDepth + 1))
      }
    }
    const head = `${indent}${marker}${inlineParts.join('').replace(/\s+/g, ' ').trim()}`.trimEnd()
    return nestedParts.length > 0 ? `${head}\n${nestedParts.join('\n')}` : head
  })
  const joined = lines.join('\n')
  return listDepth === 0 ? `\n\n${joined}\n\n` : joined
}

function renderChildren(node, listDepth) {
  return Array.from(node.childNodes || [])
    .map((child) => renderNode(child, listDepth))
    .join('')
}

function renderNode(node, listDepth) {
  if (!node) {
    return ''
  }
  if (node.nodeType === 3) {
    return String(node.nodeValue || '').replace(/[ \t\r\n]+/g, ' ')
  }
  if (node.nodeType !== 1) {
    return ''
  }
  const tag = (node.tagName || '').toLowerCase()
  if (SKIP_TAGS.has(tag) || isHiddenByStyleOrAttr(node)) {
    return ''
  }
  if (/^h[1-6]$/.test(tag)) {
    const heading = renderChildren(node, listDepth).trim()
    return heading ? `\n\n${'#'.repeat(Number(tag.slice(1)))} ${heading}\n\n` : ''
  }
  switch (tag) {
    case 'br':
      return '\n'
    case 'hr':
      return '\n\n---\n\n'
    case 'pre': {
      const codeEl = node.querySelector?.('code') || null
      const lang = extractCodeLanguage(codeEl, node)
      const raw = String((codeEl || node).textContent || '')
        .replace(/\r\n/g, '\n')
        .replace(/\n$/, '')
      const fence = raw.includes('```') ? '````' : '```'
      return `\n\n${fence}${lang}\n${raw}\n${fence}\n\n`
    }
    case 'code': {
      const text = String(node.textContent || '').replace(/\r?\n/g, ' ')
      const ticks = text.includes('`') ? '``' : '`'
      return `${ticks}${text}${ticks}`
    }
    case 'a': {
      const label = renderChildren(node, listDepth).trim()
      const href = sanitizeHref(node.getAttribute?.('href'))
      return href ? `[${label || href}](${href})` : label
    }
    case 'blockquote': {
      const inner = normalizeMarkdown(renderChildren(node, listDepth))
      if (!inner) {
        return ''
      }
      const quoted = inner
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n')
      return `\n\n${quoted}\n\n`
    }
    case 'ul':
    case 'ol':
      return renderList(node, tag === 'ol', listDepth)
    case 'table':
      return renderTable(node)
    default: {
      if (Object.hasOwn(INLINE_WRAP, tag)) {
        const text = renderChildren(node, listDepth).trim()
        const wrap = INLINE_WRAP[tag]
        return text ? `${wrap}${text}${wrap}` : ''
      }
      const inner = renderChildren(node, listDepth)
      return BLOCK_TAGS.has(tag) ? (inner.trim() ? `\n\n${inner.trim()}\n\n` : '') : inner
    }
  }
}

function domToMarkdown(root) {
  return root ? normalizeMarkdown(renderNode(root, 0)) : ''
}

function extractThoughtSummary(container) {
  if (!container || typeof container.querySelectorAll !== 'function') {
    return undefined
  }
  const matched = Array.from(container.querySelectorAll(THOUGHT_SELECTOR))
  const topLevel = matched.filter(
    (node) => !matched.some((other) => other !== node && other.contains?.(node))
  )
  const summaries = []
  for (const node of topLevel) {
    const text = domToMarkdown(node)
    if (text && !summaries.includes(text)) {
      summaries.push(text)
    }
  }
  return summaries.length > 0 ? summaries.join('\n\n') : undefined
}

function extractSearchSources(container) {
  if (!container || typeof container.querySelectorAll !== 'function') {
    return []
  }
  const scoped = Array.from(container.querySelectorAll(SOURCE_LINK_SELECTOR))
  const links = scoped.length > 0 ? scoped : Array.from(container.querySelectorAll('a[href]'))
  const seenUrls = new Set()
  const sources = []
  for (const link of links) {
    const rawHref = String(link.getAttribute?.('href') || '').trim()
    let normalizedUrl
    try {
      const parsed = new URL(rawHref)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        continue
      }
      normalizedUrl = parsed.href
    } catch {
      continue
    }
    if (seenUrls.has(normalizedUrl)) {
      continue
    }
    seenUrls.add(normalizedUrl)
    const rawTitle =
      link.getAttribute?.('title') || link.getAttribute?.('aria-label') || link.textContent || ''
    sources.push({ title: String(rawTitle).trim() || normalizedUrl, url: normalizedUrl })
  }
  return sources
}

function hashNonSensitiveText(input) {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  const text = String(input || '')
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i)
    h1 ^= ch
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= ch + i
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

function isExcludedChatElement(node) {
  if (!node || node.nodeType !== 1) {
    return false
  }
  return typeof node.matches === 'function' && node.matches(CHAT_CONTENT_EXCLUDE_SELECTOR)
}

function collectNonChatText(node, parts) {
  if (!node) {
    return
  }
  if (node.nodeType === 3) {
    const text = String(node.nodeValue || '').trim()
    if (text) {
      parts.push(text)
    }
    return
  }
  if (node.nodeType !== 1) {
    return
  }
  const tag = (node.tagName || '').toLowerCase()
  if (SKIP_TAGS.has(tag) || isHiddenByStyleOrAttr(node) || isExcludedChatElement(node)) {
    return
  }
  for (const child of Array.from(node.childNodes || [])) {
    collectNonChatText(child, parts)
  }
}

function extractNonChatVisibleText(doc) {
  const bodyEl = doc?.body || doc?.documentElement
  if (!bodyEl) {
    return ''
  }
  if (bodyEl.childNodes && bodyEl.childNodes.length > 0) {
    const parts = []
    collectNonChatText(bodyEl, parts)
    return parts.join('\n')
  }
  return String(bodyEl.innerText ?? bodyEl.textContent ?? '')
}

function detectNonSensitiveAccountHint(doc, url) {
  const currentUrl = String(url || doc?.location?.href || '')
  let slot = ''
  try {
    const pathname = new URL(currentUrl).pathname
    const slotMatch = /\/u\/(\d+)(?:\/|$)/.exec(pathname)
    if (slotMatch) {
      slot = `u${slotMatch[1]}`
    }
  } catch {
    // Ignore malformed URLs.
  }
  const accountNodes = Array.from(doc?.querySelectorAll?.(ACCOUNT_BUTTON_SELECTOR) || [])
  for (const node of accountNodes) {
    if (!isElementVisibleOffscreen(node) || node.closest?.(CHAT_CONTENT_EXCLUDE_SELECTOR)) {
      continue
    }
    const rawLabel = String(node.getAttribute?.('aria-label') || node.getAttribute?.('title') || '')
      .replace(/\s+/g, ' ')
      .trim()
    if (rawLabel) {
      const seed = slot ? `${slot}|${rawLabel.toLowerCase()}` : rawLabel.toLowerCase()
      return `acct:${hashNonSensitiveText(seed)}`
    }
  }
  return slot ? `slot:${slot}` : null
}

function detectSafetyWall(doc, url) {
  const currentUrl = String(url || doc?.location?.href || '')
  const visibleText = extractNonChatVisibleText(doc)
  const captchaNodes = Array.from(
    doc?.querySelectorAll?.('iframe[src*="recaptcha"], .g-recaptcha, [data-sitekey]') || []
  )
  const hasVisibleCaptchaNode = captchaNodes.some(
    (node) => isElementVisibleOffscreen(node) && !node.closest?.(CHAT_CONTENT_EXCLUDE_SELECTOR)
  )
  if (
    CAPTCHA_URL_RE.test(currentUrl) ||
    hasVisibleCaptchaNode ||
    CAPTCHA_TEXT_RE.test(visibleText)
  ) {
    return 'captcha'
  }
  if (RATE_LIMIT_TEXT_RE.test(visibleText)) {
    return 'rate_limited'
  }
  if (AUTH_URL_RE.test(currentUrl)) {
    return 'auth_wall'
  }
  const editor = doc?.querySelector?.(EDITOR_SELECTOR)
  const hasVisibleEditor = Boolean(editor && isElementVisibleOffscreen(editor))
  if (!hasVisibleEditor && AUTH_TEXT_RE.test(visibleText)) {
    return 'auth_wall'
  }
  return null
}

function computeStreamDiff(prevText, nextText) {
  const prev = typeof prevText === 'string' ? prevText : ''
  const next = typeof nextText === 'string' ? nextText : ''
  if (next === prev) {
    return null
  }
  if (next.startsWith(prev)) {
    return { type: 'STREAM_DELTA', delta: next.slice(prev.length) }
  }
  return { type: 'STREAM_REPLACE', text: next }
}

const CocoGeminiWebDom = {
  CHAT_CONTENT_EXCLUDE_SELECTOR,
  isElementVisibleOffscreen,
  domToMarkdown,
  extractThoughtSummary,
  extractSearchSources,
  extractNonChatVisibleText,
  detectNonSensitiveAccountHint,
  detectSafetyWall,
  computeStreamDiff
}

globalThis.CocoGeminiWebDom = CocoGeminiWebDom
if (typeof module === 'object' && module !== null && module.exports) {
  module.exports = CocoGeminiWebDom
}
