// Local-only MV3 WebSocket bridge service worker (zero external requests, zero auto-click).
const PROTOCOL_VERSION = 1
const DEFAULT_HEARTBEAT_MS = 20000
const KEEPALIVE_ALARM = 'coco-gemini-web-keepalive'
const KEY_TOKEN = 'cocoGeminiReconnectToken'
const KEY_SESSION = 'cocoGeminiSessionId'

let bootstrap = null
let oneTimeToken = null
let socket = null
let authenticated = false
let sessionId = ''
let seq = 0
let heartbeatTimer = null
let reconnectTimer = null
let reconnectAttempt = 0
let connecting = false

const makeReqId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `req-${Date.now()}-${++seq}`

async function loadBootstrap() {
  if (bootstrap) {
    return bootstrap
  }
  const res = await fetch(chrome.runtime.getURL('bootstrap.json'))
  if (!res.ok) {
    throw new Error(`bootstrap.json load failed: ${res.status}`)
  }
  const data = await res.json()
  oneTimeToken = typeof data.token === 'string' ? data.token : null
  bootstrap = {
    port: Number(data.port),
    protocolVersion: Number(data.protocolVersion || PROTOCOL_VERSION),
    heartbeatIntervalMs: Math.max(2000, Number(data.heartbeatIntervalMs || DEFAULT_HEARTBEAT_MS))
  }
  return bootstrap
}

async function readSession() {
  try {
    const s = await chrome.storage.session.get([KEY_TOKEN, KEY_SESSION])
    return {
      token: typeof s[KEY_TOKEN] === 'string' ? s[KEY_TOKEN] : null,
      sessionId: typeof s[KEY_SESSION] === 'string' ? s[KEY_SESSION] : ''
    }
  } catch {
    return { token: null, sessionId: '' }
  }
}

async function writeSession(token, sid) {
  try {
    await chrome.storage.session.set({ [KEY_TOKEN]: token, [KEY_SESSION]: sid })
  } catch {
    // Ignore transient session storage errors.
  }
}

function sendFrame(type, payload, requestId = makeReqId()) {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    return false
  }
  socket.send(JSON.stringify({ requestId, sessionId, seq: ++seq, type, payload: payload || {} }))
  return true
}

function clearTimers() {
  if (heartbeatTimer !== null) {
    clearTimeout(heartbeatTimer)
    heartbeatTimer = null
  }
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
}

function scheduleHeartbeat() {
  if (heartbeatTimer !== null) {
    clearTimeout(heartbeatTimer)
    heartbeatTimer = null
  }
  if (!authenticated || !bootstrap) {
    return
  }
  heartbeatTimer = setTimeout(() => {
    heartbeatTimer = null
    if (!authenticated || !socket || socket.readyState !== WebSocket.OPEN) {
      return
    }
    sendFrame('HEARTBEAT', { now: Date.now() })
    scheduleHeartbeat()
  }, bootstrap.heartbeatIntervalMs)
}

function ensureAlarm() {
  // MV3 alarm fallback keeps local-only heartbeat/reconnect alive if worker suspends.
  chrome.alarms?.create?.(KEEPALIVE_ALARM, { periodInMinutes: 0.5 })
}

function scheduleReconnect() {
  if (reconnectTimer !== null) {
    return
  }
  const delayMs = Math.min(15000, 1000 * 2 ** Math.min(reconnectAttempt++, 4))
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    void connect()
  }, delayMs)
}

const TAB_FORWARDED_COMMANDS = new Set([
  'PAGE_INSPECT',
  'SEND_PROMPT',
  'STOP_GENERATION',
  'LIST_CONTROLS',
  'SELECT_MODEL',
  'TOGGLE_DEEP_RESEARCH',
  'SET_MODE',
  'UPLOAD_CHUNK',
  'UPLOAD_COMMIT',
  'WAIT_ATTACHMENTS_READY',
  'SCAN_CARDS',
  'CLICK_CARD',
  'CHECK_RECOVERY'
])
const CONTENT_PUSH_EVENTS = new Set([
  'SEND_SUBMITTED',
  'STREAM_DELTA',
  'STREAM_REPLACE',
  'STREAM_DONE',
  'STREAM_INCOMPLETE',
  'SAFETY_WALL',
  'INTERACTIVE_CARDS',
  'PAGE_RECOVERY',
  'RATE_LIMIT_BANNER'
])

const ALLOWED_IMAGE_HOSTS = [
  'lh3.googleusercontent.com',
  'googleusercontent.com',
  'ggpht.com',
  'gstatic.com'
]
const MAX_REGISTERED_IMAGE_URLS = 64
const DEFAULT_MAX_IMAGE_BYTES = 25 * 1024 * 1024
const MAX_IMAGE_REDIRECTS = 2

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

function bytesToBase64(bytes) {
  if (typeof Buffer === 'function') {
    return Buffer.from(bytes).toString('base64')
  }
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

async function readResponseBytesWithLimit(res, maxBytes) {
  const contentLengthHeader = res.headers?.get?.('content-length')
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader)
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      return { ok: false, errorCode: 'image_too_large' }
    }
  }
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader()
    const chunks = []
    let totalBytes = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (!value) {
        continue
      }
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value)
      totalBytes += chunk.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined)
        return { ok: false, errorCode: 'image_too_large' }
      }
      chunks.push(chunk)
    }
    const merged = new Uint8Array(totalBytes)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.byteLength
    }
    return { ok: true, bytes: merged }
  }
  const buf = await res.arrayBuffer()
  const bytes = new Uint8Array(buf)
  if (bytes.byteLength > maxBytes) {
    return { ok: false, errorCode: 'image_too_large' }
  }
  return { ok: true, bytes }
}

function createImageFetcher(options = {}) {
  const fetchFn = options.fetch || options.fetchImpl || globalThis.fetch
  const maxRegisteredUrls =
    typeof options.maxRegisteredUrls === 'number' && options.maxRegisteredUrls > 0
      ? Math.floor(options.maxRegisteredUrls)
      : MAX_REGISTERED_IMAGE_URLS
  const defaultMaxBytes =
    typeof options.defaultMaxBytes === 'number' && options.defaultMaxBytes > 0
      ? Math.floor(options.defaultMaxBytes)
      : DEFAULT_MAX_IMAGE_BYTES
  const maxRedirects =
    typeof options.maxRedirects === 'number' && options.maxRedirects >= 0
      ? Math.floor(options.maxRedirects)
      : MAX_IMAGE_REDIRECTS
  // FIFO set of recently reported DOM generated image URLs for this session.
  const registeredUrls = new Set()

  function registerUrls(urls) {
    if (!Array.isArray(urls)) {
      return 0
    }
    let added = 0
    for (const rawUrl of urls) {
      if (!isAllowedGeneratedImageUrl(rawUrl)) {
        continue
      }
      const normalized = new URL(rawUrl.trim()).href
      if (!registeredUrls.has(normalized)) {
        registeredUrls.add(normalized)
        added += 1
        while (registeredUrls.size > maxRegisteredUrls) {
          const oldest = registeredUrls.values().next().value
          if (oldest === undefined) {
            break
          }
          registeredUrls.delete(oldest)
        }
      }
    }
    return added
  }

  function hasRegisteredUrl(rawUrl) {
    if (!isAllowedGeneratedImageUrl(rawUrl)) {
      return false
    }
    return registeredUrls.has(new URL(rawUrl.trim()).href)
  }

  function clear() {
    registeredUrls.clear()
  }

  async function fetchGeneratedImage(payload = {}) {
    const rawUrl = typeof payload.url === 'string' ? payload.url.trim() : ''
    if (!isAllowedGeneratedImageUrl(rawUrl)) {
      return { ok: false, errorCode: 'image_url_not_allowed' }
    }
    let currentUrl = new URL(rawUrl).href
    if (!registeredUrls.has(currentUrl)) {
      return { ok: false, errorCode: 'image_url_not_allowed' }
    }
    if (typeof fetchFn !== 'function') {
      return { ok: false, errorCode: 'image_fetch_failed', detail: 'fetch_unavailable' }
    }
    const maxBytes =
      typeof payload.maxBytes === 'number' &&
      Number.isFinite(payload.maxBytes) &&
      payload.maxBytes > 0
        ? Math.floor(payload.maxBytes)
        : defaultMaxBytes

    try {
      for (let hop = 0; hop <= maxRedirects; hop += 1) {
        const res = await fetchFn(currentUrl, { credentials: 'include', redirect: 'manual' })
        if (res.status >= 300 && res.status < 400) {
          if (hop >= maxRedirects) {
            return { ok: false, errorCode: 'image_redirect_blocked' }
          }
          const location = res.headers?.get?.('location') || ''
          if (!location) {
            return { ok: false, errorCode: 'image_redirect_blocked' }
          }
          let nextUrl = ''
          try {
            nextUrl = new URL(location, currentUrl).href
          } catch {
            return { ok: false, errorCode: 'image_redirect_blocked' }
          }
          if (!isAllowedGeneratedImageUrl(nextUrl)) {
            return { ok: false, errorCode: 'image_redirect_blocked' }
          }
          currentUrl = nextUrl
          continue
        }
        if (!res.ok) {
          return { ok: false, errorCode: 'image_fetch_failed', status: res.status }
        }
        const readResult = await readResponseBytesWithLimit(res, maxBytes)
        if (!readResult.ok) {
          return readResult
        }
        const rawContentType = res.headers?.get?.('content-type') || 'application/octet-stream'
        const mimeType = rawContentType.split(';')[0].trim() || 'application/octet-stream'
        return {
          ok: true,
          dataBase64: bytesToBase64(readResult.bytes),
          mimeType,
          byteLength: readResult.bytes.byteLength,
          finalUrl: currentUrl
        }
      }
      return { ok: false, errorCode: 'image_redirect_blocked' }
    } catch (err) {
      return {
        ok: false,
        errorCode: 'image_fetch_failed',
        detail: err instanceof Error ? err.message : String(err)
      }
    }
  }

  return {
    registerUrls,
    hasRegisteredUrl,
    clear,
    fetchGeneratedImage
  }
}

const GEMINI_USAGE_URL = 'https://gemini.google.com/usage'
const GEMINI_APP_URL = 'https://gemini.google.com/app'
const DEFAULT_USAGE_TAB_LOAD_TIMEOUT_MS = 12000
const DEFAULT_USAGE_MESSAGE_TIMEOUT_MS = 10000
const DEFAULT_USAGE_MESSAGE_RETRY_MS = 150
const DEFAULT_USAGE_MESSAGE_MAX_ATTEMPTS = 6

function createUsageTabFetcher(options = {}) {
  const getTabsApi = () => options.tabsApi || globalThis.chrome?.tabs
  const usageUrl = typeof options.usageUrl === 'string' ? options.usageUrl : GEMINI_USAGE_URL
  const appUrl = typeof options.appUrl === 'string' ? options.appUrl : GEMINI_APP_URL
  const tabLoadTimeoutMs =
    typeof options.tabLoadTimeoutMs === 'number' && options.tabLoadTimeoutMs > 0
      ? options.tabLoadTimeoutMs
      : DEFAULT_USAGE_TAB_LOAD_TIMEOUT_MS
  const messageTimeoutMs =
    typeof options.messageTimeoutMs === 'number' && options.messageTimeoutMs > 0
      ? options.messageTimeoutMs
      : DEFAULT_USAGE_MESSAGE_TIMEOUT_MS
  const messageRetryMs =
    typeof options.messageRetryMs === 'number' && options.messageRetryMs >= 0
      ? options.messageRetryMs
      : DEFAULT_USAGE_MESSAGE_RETRY_MS
  const messageMaxAttempts =
    typeof options.messageMaxAttempts === 'number' && options.messageMaxAttempts >= 1
      ? Math.floor(options.messageMaxAttempts)
      : DEFAULT_USAGE_MESSAGE_MAX_ATTEMPTS

  // Tracks active temporary usage-fetch tabs so chat routing never targets them.
  const activeTabIds = new Set()
  let currentRun = null
  let runSeq = 0

  function isUsageTab(tabId) {
    return typeof tabId === 'number' && activeTabIds.has(tabId)
  }

  async function safeCloseTab(tabId) {
    if (typeof tabId !== 'number') {
      return
    }
    const tabsApi = getTabsApi()
    try {
      if (tabsApi && typeof tabsApi.remove === 'function') {
        await tabsApi.remove(tabId)
      }
    } catch {
      // Ignore errors if the temporary tab was already closed.
    } finally {
      activeTabIds.delete(tabId)
    }
  }

  function cancel(reason = 'cancelled') {
    if (!currentRun) {
      return { ok: true, cancelled: false }
    }
    const run = currentRun
    run.cancelled = true
    run.cancelReason = reason
    for (const wake of Array.from(run.abortResolvers)) {
      wake()
    }
    run.abortResolvers.clear()
    if (typeof run.tabId === 'number') {
      const tabToClose = run.tabId
      run.tabId = null
      void safeCloseTab(tabToClose)
    }
    return { ok: true, cancelled: true, reason }
  }

  function waitAbortable(ms, run) {
    return new Promise((resolve) => {
      if (run.cancelled) {
        resolve(false)
        return
      }
      const onAbort = () => {
        clearTimeout(timer)
        run.abortResolvers.delete(onAbort)
        resolve(false)
      }
      const timer = setTimeout(() => {
        run.abortResolvers.delete(onAbort)
        resolve(true)
      }, ms)
      run.abortResolvers.add(onAbort)
    })
  }

  async function waitForTabComplete(tabId, run, tabsApi) {
    if (run.cancelled) {
      return false
    }
    if (typeof tabsApi.get === 'function') {
      try {
        const info = await tabsApi.get(tabId)
        if (info && info.status === 'complete') {
          return true
        }
      } catch {
        // Fall through to onUpdated listener or proceed directly.
      }
    }
    if (!tabsApi.onUpdated || typeof tabsApi.onUpdated.addListener !== 'function') {
      return !run.cancelled
    }
    return new Promise((resolve) => {
      let settled = false
      const finish = (ok) => {
        if (settled) {
          return
        }
        settled = true
        clearTimeout(timer)
        run.abortResolvers.delete(onAbort)
        tabsApi.onUpdated.removeListener?.(onUpdated)
        tabsApi.onRemoved?.removeListener?.(onRemoved)
        resolve(ok)
      }
      const onAbort = () => finish(false)
      const onUpdated = (updatedTabId, changeInfo) => {
        if (updatedTabId === tabId && changeInfo && changeInfo.status === 'complete') {
          finish(true)
        }
      }
      const onRemoved = (removedTabId) => {
        if (removedTabId === tabId) {
          finish(false)
        }
      }
      const timer = setTimeout(() => finish(false), tabLoadTimeoutMs)
      run.abortResolvers.add(onAbort)
      tabsApi.onUpdated.addListener(onUpdated)
      tabsApi.onRemoved?.addListener?.(onRemoved)
    })
  }

  async function sendTabMessageWithRetry(tabId, message, run, tabsApi) {
    let lastError = null
    for (let attempt = 0; attempt < messageMaxAttempts; attempt += 1) {
      if (run.cancelled) {
        return { cancelled: true }
      }
      try {
        const response = await new Promise((resolve, reject) => {
          let settled = false
          const onAbort = () => {
            if (!settled) {
              settled = true
              clearTimeout(timer)
              resolve({ cancelled: true })
            }
          }
          const timer = setTimeout(() => {
            if (!settled) {
              settled = true
              run.abortResolvers.delete(onAbort)
              reject(new Error('usage_message_timeout'))
            }
          }, messageTimeoutMs)
          run.abortResolvers.add(onAbort)
          Promise.resolve(tabsApi.sendMessage(tabId, message)).then(
            (res) => {
              if (!settled) {
                settled = true
                clearTimeout(timer)
                run.abortResolvers.delete(onAbort)
                resolve({ cancelled: false, response: res })
              }
            },
            (err) => {
              if (!settled) {
                settled = true
                clearTimeout(timer)
                run.abortResolvers.delete(onAbort)
                reject(err)
              }
            }
          )
        })
        if (response.cancelled || run.cancelled) {
          return { cancelled: true }
        }
        return { cancelled: false, response: response.response }
      } catch (err) {
        lastError = err
        const msg = err instanceof Error ? err.message : String(err)
        const isTransient = /receiving end does not exist|could not establish connection/i.test(msg)
        if (!isTransient || attempt + 1 >= messageMaxAttempts) {
          break
        }
        const waited = await waitAbortable(messageRetryMs, run)
        if (!waited) {
          return { cancelled: true }
        }
      }
    }
    throw lastError || new Error('usage_message_failed')
  }

  async function probePath(sourcePath, url, commandType, payload, run) {
    if (run.cancelled) {
      return { ok: false, cancelled: true, errorCode: 'usage_fetch_cancelled', sourcePath }
    }
    const tabsApi = getTabsApi()
    if (!tabsApi || typeof tabsApi.create !== 'function') {
      return {
        ok: false,
        status: 'unavailable',
        errorCode: 'tabs_api_unavailable',
        sourcePath
      }
    }
    let tabId = null
    try {
      const tab = await tabsApi.create({ url, active: false })
      tabId = tab && typeof tab.id === 'number' ? tab.id : null
      if (tabId === null) {
        return { ok: false, status: 'unavailable', errorCode: 'tab_create_failed', sourcePath }
      }
      activeTabIds.add(tabId)
      run.tabId = tabId
      if (run.cancelled) {
        return { ok: false, cancelled: true, errorCode: 'usage_fetch_cancelled', sourcePath }
      }
      const loaded = await waitForTabComplete(tabId, run, tabsApi)
      if (run.cancelled) {
        return { ok: false, cancelled: true, errorCode: 'usage_fetch_cancelled', sourcePath }
      }
      if (!loaded) {
        return { ok: false, status: 'unavailable', errorCode: 'usage_tab_timeout', sourcePath }
      }
      const sendResult = await sendTabMessageWithRetry(
        tabId,
        { type: commandType, payload },
        run,
        tabsApi
      )
      if (sendResult.cancelled || run.cancelled) {
        return { ok: false, cancelled: true, errorCode: 'usage_fetch_cancelled', sourcePath }
      }
      const resp = sendResult.response
      if (resp && typeof resp === 'object') {
        const status = typeof resp.status === 'string' ? resp.status : 'unavailable'
        return {
          ...resp,
          ok: status !== 'unavailable' && resp.ok !== false,
          status,
          sourcePath
        }
      }
      return { ok: false, status: 'unavailable', errorCode: 'usage_parse_failed', sourcePath }
    } catch (err) {
      if (run.cancelled) {
        return { ok: false, cancelled: true, errorCode: 'usage_fetch_cancelled', sourcePath }
      }
      return {
        ok: false,
        status: 'unavailable',
        errorCode: 'usage_fetch_failed',
        detail: err instanceof Error ? err.message : String(err),
        sourcePath
      }
    } finally {
      if (tabId !== null) {
        if (run.tabId === tabId) {
          run.tabId = null
        }
        await safeCloseTab(tabId)
      }
    }
  }

  async function fetchUsage(payload = {}) {
    if (currentRun) {
      cancel('superseded')
    }
    const run = {
      runId: ++runSeq,
      cancelled: false,
      cancelReason: null,
      tabId: null,
      abortResolvers: new Set()
    }
    currentRun = run
    const preferredPath =
      payload && payload.preferredPath === 'settings_usage_limits'
        ? 'settings_usage_limits'
        : '/usage'
    try {
      if (preferredPath === 'settings_usage_limits') {
        return await probePath(
          'settings_usage_limits',
          appUrl,
          'NAVIGATE_USAGE_LIMITS',
          payload,
          run
        )
      }
      const first = await probePath('/usage', usageUrl, 'READ_USAGE_PAGE', payload, run)
      if (run.cancelled || first.cancelled) {
        return {
          ok: false,
          cancelled: true,
          errorCode: 'usage_fetch_cancelled',
          sourcePath: '/usage'
        }
      }
      if (first.status && first.status !== 'unavailable') {
        return { ...first, ok: true, sourcePath: '/usage' }
      }
      return await probePath('settings_usage_limits', appUrl, 'NAVIGATE_USAGE_LIMITS', payload, run)
    } finally {
      if (currentRun === run) {
        currentRun = null
      }
      if (typeof run.tabId === 'number') {
        const leftover = run.tabId
        run.tabId = null
        await safeCloseTab(leftover)
      }
    }
  }

  return {
    fetchUsage,
    cancel,
    isUsageTab
  }
}

const STREAM_ONLY_PUSH_EVENTS = new Set([
  'SEND_SUBMITTED',
  'STREAM_DELTA',
  'STREAM_REPLACE',
  'STREAM_DONE',
  'STREAM_INCOMPLETE'
])

const SCOPED_PUSH_EVENTS = new Set([
  'SEND_SUBMITTED',
  'STREAM_DELTA',
  'STREAM_REPLACE',
  'STREAM_DONE',
  'STREAM_INCOMPLETE',
  'INTERACTIVE_CARDS',
  'SAFETY_WALL',
  'RATE_LIMIT_BANNER'
])

function isUsagePageUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false
  }
  try {
    const parsed = new URL(rawUrl)
    if (!/(?:^|\.)gemini\.google\.com$/i.test(parsed.hostname)) {
      return false
    }
    return /^\/(?:u\/\d+\/)?usage(?:\/|$)/i.test(parsed.pathname)
  } catch {
    return false
  }
}

const MAX_ENDED_REQUEST_IDS = 64

function createTabStreamRouter(options = {}) {
  const isUsageTab = typeof options.isUsageTab === 'function' ? options.isUsageTab : () => false
  const sessionTabMap = new Map()
  const confirmedSessions = new Set()
  const endedRequestIds = new Set()
  let activeStream = null

  function bindSessionTab(sid, tabId, options = {}) {
    if (typeof sid === 'string' && sid && typeof tabId === 'number') {
      sessionTabMap.set(sid, tabId)
      if (options.confirmed === true) {
        confirmedSessions.add(sid)
      }
    }
  }

  function confirmSessionTab(sid) {
    if (typeof sid === 'string' && sid && sessionTabMap.has(sid)) {
      confirmedSessions.add(sid)
    }
  }

  function unbindSessionTab(sid) {
    if (typeof sid === 'string' && sid) {
      sessionTabMap.delete(sid)
      confirmedSessions.delete(sid)
    }
  }

  function unbindProvisionalSessionTab(sid) {
    if (typeof sid === 'string' && sid && !confirmedSessions.has(sid)) {
      sessionTabMap.delete(sid)
    }
  }

  function getBoundTabId(sid) {
    return typeof sid === 'string' && sid ? sessionTabMap.get(sid) : undefined
  }

  function getOtherBoundTabIds(excludeSid) {
    const ids = new Set()
    for (const [mappedSid, tabId] of sessionTabMap.entries()) {
      if (mappedSid !== excludeSid) {
        ids.add(tabId)
      }
    }
    return ids
  }

  function beginStream({ tabId, sessionId: sid, requestId }) {
    const normalizedReqId = typeof requestId === 'string' ? requestId : ''
    if (normalizedReqId) {
      endedRequestIds.delete(normalizedReqId)
    }
    activeStream = {
      tabId,
      sessionId: typeof sid === 'string' ? sid : '',
      requestId: normalizedReqId,
      submitted: false
    }
    bindSessionTab(sid, tabId)
  }

  function markActiveStreamSubmitted(sid, requestId) {
    if (!activeStream) {
      return
    }
    if (
      (!sid || !activeStream.sessionId || activeStream.sessionId === sid) &&
      (!requestId || !activeStream.requestId || activeStream.requestId === requestId)
    ) {
      activeStream.submitted = true
      confirmSessionTab(activeStream.sessionId)
    }
  }

  function wasActiveStreamSubmitted(requestId) {
    if (!activeStream) {
      return false
    }
    if (requestId && activeStream.requestId && activeStream.requestId !== requestId) {
      return false
    }
    return activeStream.submitted === true
  }

  function endStream(requestId) {
    if (!activeStream) {
      return
    }
    if (!requestId || activeStream.requestId === requestId) {
      const endedId = activeStream.requestId || (typeof requestId === 'string' ? requestId : '')
      activeStream = null
      if (endedId) {
        endedRequestIds.delete(endedId)
        endedRequestIds.add(endedId)
        while (endedRequestIds.size > MAX_ENDED_REQUEST_IDS) {
          const oldest = endedRequestIds.values().next().value
          endedRequestIds.delete(oldest)
        }
      }
    }
  }

  function shouldForwardEvent(eventType, payload, senderTabId, senderTabUrl) {
    if (isUsageTab(senderTabId) || isUsagePageUrl(senderTabUrl)) {
      return false
    }
    if (!SCOPED_PUSH_EVENTS.has(eventType)) {
      return true
    }
    const p = payload && typeof payload === 'object' ? payload : {}
    if (activeStream) {
      if (typeof senderTabId === 'number' && senderTabId !== activeStream.tabId) {
        return false
      }
      if (
        typeof p.sessionId === 'string' &&
        p.sessionId &&
        activeStream.sessionId &&
        p.sessionId !== activeStream.sessionId
      ) {
        return false
      }
      if (
        typeof p.requestId === 'string' &&
        p.requestId &&
        activeStream.requestId &&
        p.requestId !== activeStream.requestId
      ) {
        return false
      }
      return true
    }
    if (STREAM_ONLY_PUSH_EVENTS.has(eventType)) {
      return false
    }
    if (typeof p.requestId === 'string' && p.requestId && endedRequestIds.has(p.requestId)) {
      return false
    }
    return true
  }

  return {
    bindSessionTab,
    confirmSessionTab,
    unbindSessionTab,
    unbindProvisionalSessionTab,
    getBoundTabId,
    getOtherBoundTabIds,
    beginStream,
    markActiveStreamSubmitted,
    wasActiveStreamSubmitted,
    endStream,
    shouldForwardEvent
  }
}

function extractConversationIdFromUrl(url) {
  const match = /\/(?:app|gem\/[^/]+)\/([A-Za-z0-9_-]+)/.exec(String(url || ''))
  return match ? match[1] : undefined
}

const imageFetcher = createImageFetcher()
const usageTabFetcher = createUsageTabFetcher()
const tabStreamRouter = createTabStreamRouter({
  isUsageTab: (tabId) => usageTabFetcher.isUsageTab(tabId)
})

function resolveTargetTab({
  geminiTabs,
  preferredTabId,
  matchedTab = null,
  activeFallbackTab = null,
  geminiOnly = false,
  otherBoundTabIds,
  expectedConversationId,
  requireNewConversation = false,
  forbiddenConversationIds,
  allowReuseBoundTab = true
}) {
  const expectedConv =
    typeof expectedConversationId === 'string' && expectedConversationId.trim()
      ? expectedConversationId.trim()
      : undefined
  if (expectedConv) {
    const convMatches = geminiTabs.filter(
      (tab) => extractConversationIdFromUrl(tab.url) === expectedConv
    )
    if (convMatches.length > 0) {
      if (typeof preferredTabId === 'number') {
        const preferredMatch = convMatches.find((tab) => tab.id === preferredTabId)
        if (preferredMatch) {
          return preferredMatch
        }
      }
      return convMatches.find((tab) => tab.active) || convMatches[0]
    }
    if (typeof preferredTabId === 'number') {
      // Never fall back to another session's tab once a session has bound to a specific tab.
      return geminiTabs.find((tab) => tab.id === preferredTabId) || null
    }
    if (geminiTabs.length > 0) {
      return geminiTabs.find((tab) => tab.active) || geminiTabs[0]
    }
    return geminiOnly ? null : activeFallbackTab || null
  }
  if (typeof preferredTabId === 'number') {
    // Never fall back to another session's tab once a session has bound to a specific tab.
    return geminiTabs.find((tab) => tab.id === preferredTabId) || null
  }
  if (matchedTab) {
    return matchedTab
  }
  if (geminiTabs.length > 0) {
    const boundByOthers = otherBoundTabIds instanceof Set ? otherBoundTabIds : null
    const forbidden = new Set(
      Array.isArray(forbiddenConversationIds)
        ? forbiddenConversationIds.filter((item) => typeof item === 'string' && item.trim())
        : []
    )
    const unbound = geminiTabs.filter((tab) => {
      if (boundByOthers && boundByOthers.has(tab.id)) {
        return false
      }
      const convId = extractConversationIdFromUrl(tab.url)
      if (convId && forbidden.has(convId)) {
        return false
      }
      return true
    })
    if (unbound.length > 0) {
      if (requireNewConversation) {
        const cleanTab = unbound.find((tab) => !extractConversationIdFromUrl(tab.url))
        if (cleanTab) {
          return cleanTab
        }
        if (!allowReuseBoundTab) {
          return null
        }
      }
      return unbound.find((tab) => tab.active) || unbound[0]
    }
    if (!allowReuseBoundTab) {
      return null
    }
    return geminiTabs.find((tab) => tab.active) || geminiTabs[0]
  }
  if (geminiOnly) {
    return null
  }
  return activeFallbackTab || null
}

const unreadyCreatedTabIds = new Set()

function trackUnreadyCreatedTab(tabId) {
  if (typeof tabId !== 'number') {
    return
  }
  unreadyCreatedTabIds.add(tabId)
  while (unreadyCreatedTabIds.size > 64) {
    const oldest = unreadyCreatedTabIds.values().next().value
    if (oldest === undefined) {
      break
    }
    unreadyCreatedTabIds.delete(oldest)
  }
}

async function findTargetTab(
  urlPattern,
  geminiOnly = false,
  preferredTabId,
  otherBoundTabIds,
  extra = {}
) {
  const isNotUsageTab = (tab) =>
    Boolean(
      tab &&
      typeof tab.id === 'number' &&
      !usageTabFetcher.isUsageTab(tab.id) &&
      !unreadyCreatedTabIds.has(tab.id)
    )
  const geminiTabs = (await chrome.tabs.query({ url: 'https://gemini.google.com/*' })).filter(
    isNotUsageTab
  )
  const expectedConversationId = extra.expectedConversationId
  if (typeof preferredTabId === 'number' && !expectedConversationId) {
    return resolveTargetTab({ geminiTabs, preferredTabId, geminiOnly })
  }
  let matchedTab = null
  if (typeof urlPattern === 'string' && urlPattern) {
    matchedTab = (await chrome.tabs.query({ url: urlPattern })).find(isNotUsageTab) || null
  }
  let activeFallbackTab = null
  if (!geminiOnly && !matchedTab && geminiTabs.length === 0) {
    activeFallbackTab =
      (await chrome.tabs.query({ active: true, lastFocusedWindow: true })).find(isNotUsageTab) ||
      null
  }
  return resolveTargetTab({
    geminiTabs,
    preferredTabId,
    matchedTab,
    activeFallbackTab,
    geminiOnly,
    otherBoundTabIds,
    expectedConversationId,
    requireNewConversation: extra.requireNewConversation === true,
    forbiddenConversationIds: extra.forbiddenConversationIds,
    allowReuseBoundTab: extra.allowReuseBoundTab !== false
  })
}

function resolveStreamRequestId(msg) {
  const payloadReqId = msg?.payload?.requestId
  if (typeof payloadReqId === 'string' && payloadReqId) {
    return payloadReqId
  }
  return typeof msg?.requestId === 'string' && msg.requestId ? msg.requestId : ''
}

const SESSION_SCOPED_COMMANDS = new Set([
  'SEND_PROMPT',
  'UPLOAD_CHUNK',
  'UPLOAD_COMMIT',
  'WAIT_ATTACHMENTS_READY'
])
const DEFAULT_TAB_READY_TIMEOUT_MS = 12_000
const TAB_READY_POLL_MS = 60

function hasSessionAnchorFields(payload) {
  return Boolean(
    (typeof payload.expectedConversationId === 'string' &&
      payload.expectedConversationId.trim().length > 0) ||
    payload.requireNewConversation === true ||
    (Array.isArray(payload.forbiddenConversationIds) && payload.forbiddenConversationIds.length > 0)
  )
}

function resolveTabReadyTimeoutMs(timeoutMs) {
  return typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
    ? timeoutMs
    : DEFAULT_TAB_READY_TIMEOUT_MS
}

async function waitForTabContentReady(
  tabId,
  timeoutMs = DEFAULT_TAB_READY_TIMEOUT_MS,
  initialTab = null
) {
  const effectiveTimeout = resolveTabReadyTimeoutMs(timeoutMs)
  const deadline = Date.now() + effectiveTimeout
  let removed = false
  const hasOnRemoved = typeof chrome.tabs?.onRemoved?.addListener === 'function'
  const onRemoved = (removedTabId) => {
    if (removedTabId === tabId) {
      removed = true
    }
  }
  if (hasOnRemoved) {
    chrome.tabs.onRemoved.addListener(onRemoved)
  }
  try {
    const needsCompleteWait =
      initialTab && typeof initialTab.status === 'string' && initialTab.status !== 'complete'
    if (needsCompleteWait) {
      const remaining = deadline - Date.now()
      if (remaining <= 0 || removed) {
        return { ok: false, detail: 'new_tab_not_ready' }
      }
      const loaded = await new Promise((resolve) => {
        let settled = false
        let timer = null
        let pollTimer = null
        const hasOnUpdated = typeof chrome.tabs?.onUpdated?.addListener === 'function'
        const finish = (ok) => {
          if (settled) {
            return
          }
          settled = true
          if (timer !== null) {
            clearTimeout(timer)
          }
          if (pollTimer !== null) {
            clearTimeout(pollTimer)
          }
          if (hasOnUpdated) {
            chrome.tabs.onUpdated.removeListener(onUpdated)
          }
          if (hasOnRemoved) {
            chrome.tabs.onRemoved.removeListener(onRemovedWait)
          }
          resolve(ok)
        }
        const onUpdated = (updatedTabId, changeInfo) => {
          if (updatedTabId === tabId && changeInfo?.status === 'complete') {
            finish(true)
          }
        }
        const onRemovedWait = (removedTabId) => {
          if (removedTabId === tabId) {
            removed = true
            finish(false)
          }
        }
        if (hasOnRemoved) {
          chrome.tabs.onRemoved.addListener(onRemovedWait)
        }
        if (hasOnUpdated) {
          chrome.tabs.onUpdated.addListener(onUpdated)
        } else if (typeof chrome.tabs?.get === 'function') {
          const pollGet = async () => {
            if (settled || removed || Date.now() >= deadline) {
              finish(false)
              return
            }
            try {
              const latest = await chrome.tabs.get(tabId)
              if (latest?.status === 'complete') {
                finish(true)
                return
              }
            } catch {
              finish(false)
              return
            }
            pollTimer = setTimeout(() => void pollGet(), TAB_READY_POLL_MS)
          }
          pollTimer = setTimeout(() => void pollGet(), TAB_READY_POLL_MS)
        } else {
          // Mock provides status without onUpdated/get; proceed directly to content-script readiness probe.
          finish(true)
        }
        timer = setTimeout(() => finish(false), remaining)
      })
      if (!loaded || removed) {
        return { ok: false, detail: 'new_tab_not_ready' }
      }
    }

    while (Date.now() < deadline) {
      if (removed) {
        return { ok: false, detail: 'new_tab_not_ready' }
      }
      const remainingMs = Math.max(1, deadline - Date.now())
      let probeTimer = null
      try {
        const probe = await Promise.race([
          chrome.tabs.sendMessage(tabId, {
            type: 'PAGE_INSPECT',
            requestId: `ready-probe-${tabId}-${Date.now()}`,
            payload: { waitReadyProbe: true }
          }),
          new Promise((resolve) => {
            probeTimer = setTimeout(() => resolve(null), remainingMs)
          })
        ])
        if (removed || Date.now() >= deadline) {
          return { ok: false, detail: 'new_tab_not_ready' }
        }
        if (probe && typeof probe === 'object') {
          if (probe.safetyWall) {
            return { ok: true }
          }
          if (probe.ok === true && probe.pageReady !== false) {
            return { ok: true }
          }
        }
      } catch {
        // Content script may still be attaching; retry until deadline.
      } finally {
        if (probeTimer !== null) {
          clearTimeout(probeTimer)
        }
      }
      const waitMs = Math.min(TAB_READY_POLL_MS, deadline - Date.now())
      if (waitMs <= 0) {
        break
      }
      await new Promise((resolve) => setTimeout(resolve, waitMs))
    }
    return { ok: false, detail: 'new_tab_not_ready' }
  } finally {
    if (hasOnRemoved) {
      chrome.tabs.onRemoved.removeListener(onRemoved)
    }
  }
}

const sessionTabSelectLocks = new Map()

async function withSessionTabSelectionLock(sid, fn) {
  if (typeof sid !== 'string' || !sid) {
    return fn()
  }
  const prev = sessionTabSelectLocks.get(sid) || Promise.resolve()
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const tail = prev.then(() => gate)
  sessionTabSelectLocks.set(sid, tail)
  await prev
  try {
    return await fn()
  } finally {
    release()
    if (sessionTabSelectLocks.get(sid) === tail) {
      sessionTabSelectLocks.delete(sid)
    }
  }
}

async function handleTabCommand(msg, sendReply = sendFrame) {
  const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {}
  const resultType = `${msg.type}_RESULT`
  const sid =
    typeof payload.sessionId === 'string' && payload.sessionId
      ? payload.sessionId
      : typeof msg.sessionId === 'string' && msg.sessionId
        ? msg.sessionId
        : sessionId
  const streamRequestId = resolveStreamRequestId(msg)
  const expectedConversationId =
    typeof payload.expectedConversationId === 'string' && payload.expectedConversationId.trim()
      ? payload.expectedConversationId.trim()
      : undefined
  const expectedTabId =
    typeof payload.expectedTabId === 'number' && Number.isFinite(payload.expectedTabId)
      ? payload.expectedTabId
      : undefined
  const forbiddenConversationIds = Array.isArray(payload.forbiddenConversationIds)
    ? payload.forbiddenConversationIds
    : undefined
  const isSessionScopedCommand =
    SESSION_SCOPED_COMMANDS.has(msg.type) ||
    (msg.type === 'PAGE_INSPECT' &&
      typeof payload.sessionId === 'string' &&
      payload.sessionId.trim().length > 0 &&
      hasSessionAnchorFields(payload))
  let effectivePayload = payload
  let tab = null
  const tabSelectDeadline = Date.now() + resolveTabReadyTimeoutMs(payload.tabReadyTimeoutMs)
  const deadlineExpiredReply = {
    errorReply: { ok: false, errorCode: 'dom_mismatch', detail: 'new_tab_not_ready' }
  }
  try {
    const selected = await withSessionTabSelectionLock(
      isSessionScopedCommand ? sid : '',
      async () => {
        if (isSessionScopedCommand && Date.now() >= tabSelectDeadline) {
          return deadlineExpiredReply
        }
        if (expectedTabId !== undefined) {
          const isNotUsageTab = (t) =>
            Boolean(t && typeof t.id === 'number' && !usageTabFetcher.isUsageTab(t.id))
          const geminiTabs = (
            await chrome.tabs.query({ url: 'https://gemini.google.com/*' })
          ).filter(isNotUsageTab)
          const exactTab = geminiTabs.find((t) => t.id === expectedTabId) || null
          if (!exactTab) {
            return {
              errorReply: {
                ok: false,
                errorCode: 'no_target_tab',
                detail: 'attachment_tab_closed'
              }
            }
          }
          if (isSessionScopedCommand && Date.now() >= tabSelectDeadline) {
            return deadlineExpiredReply
          }
          if (isSessionScopedCommand) {
            tabStreamRouter.bindSessionTab(sid, exactTab.id, {
              confirmed: Boolean(expectedConversationId)
            })
          }
          return { tab: exactTab, effectivePayload: payload }
        }
        const preferredTabId = tabStreamRouter.getBoundTabId(sid)
        const otherBoundTabIds = tabStreamRouter.getOtherBoundTabIds(sid)
        const isNewSessionRequest =
          isSessionScopedCommand &&
          !expectedConversationId &&
          typeof preferredTabId !== 'number' &&
          (payload.requireNewConversation === true || otherBoundTabIds.size > 0)
        let nextPayload = payload
        let resolvedTab = await findTargetTab(
          payload.urlPattern,
          true,
          preferredTabId,
          otherBoundTabIds,
          {
            expectedConversationId,
            requireNewConversation: isNewSessionRequest,
            forbiddenConversationIds,
            allowReuseBoundTab: !isNewSessionRequest
          }
        )
        if (!resolvedTab && isNewSessionRequest) {
          if (Date.now() >= tabSelectDeadline) {
            return deadlineExpiredReply
          }
          if (typeof chrome.tabs?.create === 'function') {
            let created = null
            try {
              created = await chrome.tabs.create({ url: GEMINI_APP_URL, active: false })
            } catch {
              // Fall back to explicit requireNewConversation enforcement inside existing tab.
            }
            if (created && typeof created.id === 'number') {
              const remainingTabReadyMs = tabSelectDeadline - Date.now()
              const ready =
                remainingTabReadyMs <= 0
                  ? { ok: false, detail: 'new_tab_not_ready' }
                  : await waitForTabContentReady(
                      created.id,
                      Math.max(1, remainingTabReadyMs),
                      created
                    )
              if (!ready.ok) {
                trackUnreadyCreatedTab(created.id)
                if (typeof chrome.tabs?.remove === 'function') {
                  try {
                    void Promise.resolve(chrome.tabs.remove(created.id)).catch(() => undefined)
                  } catch {
                    // Ignore sync remove errors; unreadyCreatedTabIds still blocks reuse.
                  }
                }
                return {
                  errorReply: {
                    ok: false,
                    errorCode: 'dom_mismatch',
                    detail: 'new_tab_not_ready',
                    tabId: created.id
                  }
                }
              }
              resolvedTab = created
            }
          }
          if (!resolvedTab) {
            resolvedTab = await findTargetTab(
              payload.urlPattern,
              true,
              preferredTabId,
              otherBoundTabIds,
              {
                expectedConversationId,
                requireNewConversation: true,
                forbiddenConversationIds,
                allowReuseBoundTab: true
              }
            )
          }
          nextPayload = { ...payload, requireNewConversation: true }
        }
        if (!resolvedTab || typeof resolvedTab.id !== 'number') {
          return {
            errorReply: {
              ok: false,
              errorCode: 'no_target_tab',
              ...(msg.type === 'STOP_GENERATION' ? { confirmedStopped: false } : {})
            }
          }
        }
        if (isSessionScopedCommand && Date.now() >= tabSelectDeadline) {
          return deadlineExpiredReply
        }
        if (isSessionScopedCommand) {
          tabStreamRouter.bindSessionTab(sid, resolvedTab.id, {
            confirmed: Boolean(expectedConversationId)
          })
        }
        return { tab: resolvedTab, effectivePayload: nextPayload }
      }
    )
    if (selected.errorReply) {
      if (isSessionScopedCommand) {
        tabStreamRouter.unbindProvisionalSessionTab(sid)
      }
      sendReply(resultType, selected.errorReply, msg.requestId)
      return
    }
    tab = selected.tab
    effectivePayload = selected.effectivePayload
    if (msg.type === 'SEND_PROMPT') {
      // Use business streamRequestId (payload.requestId) so content.js stream events match; outer msg.requestId resolves ws-server pending map.
      tabStreamRouter.beginStream({ tabId: tab.id, sessionId: sid, requestId: streamRequestId })
    }
    let resp
    let submittedBeforeEnd = false
    try {
      resp = await chrome.tabs.sendMessage(tab.id, {
        type: msg.type,
        requestId: msg.requestId,
        sessionId: sid,
        payload: effectivePayload
      })
    } finally {
      if (msg.type === 'SEND_PROMPT') {
        submittedBeforeEnd = tabStreamRouter.wasActiveStreamSubmitted(streamRequestId)
        tabStreamRouter.endStream(streamRequestId)
      }
    }
    const respObj = resp && typeof resp === 'object' ? resp : null
    if (msg.type === 'SEND_PROMPT') {
      if (respObj && respObj.ok !== false) {
        tabStreamRouter.confirmSessionTab(sid)
      } else if (
        !submittedBeforeEnd &&
        (!respObj || (respObj.errorCode !== 'unknown_send_result' && respObj.incomplete !== true))
      ) {
        tabStreamRouter.unbindProvisionalSessionTab(sid)
      }
    } else if (isSessionScopedCommand && respObj && respObj.ok === false) {
      tabStreamRouter.unbindProvisionalSessionTab(sid)
    }
    if (msg.type === 'SEND_PROMPT' && respObj && Array.isArray(respObj.generatedImageUrls)) {
      imageFetcher.registerUrls(respObj.generatedImageUrls)
    }
    const body = respObj
      ? { ...respObj, tabId: tab.id }
      : { ok: false, errorCode: 'dom_mismatch', tabId: tab.id }
    sendReply(resultType, body, msg.requestId)
  } catch (err) {
    if (isSessionScopedCommand && msg.type !== 'SEND_PROMPT') {
      tabStreamRouter.unbindProvisionalSessionTab(sid)
    }
    const detail = err instanceof Error ? err.message : String(err)
    if (msg.type === 'SEND_PROMPT') {
      // Never downgrade mid-generation tab disconnect/refresh to dom_mismatch; preserve partial output and freeze session.
      sendReply(
        resultType,
        {
          ok: false,
          errorCode: 'unknown_send_result',
          incomplete: true,
          ...(typeof tab?.id === 'number' ? { tabId: tab.id } : {}),
          detail
        },
        msg.requestId
      )
      return
    }
    sendReply(
      resultType,
      {
        ok: false,
        errorCode: 'dom_mismatch',
        detail
      },
      msg.requestId
    )
  }
}

async function handleProbeEcho(msg) {
  const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {}
  try {
    const tab = await findTargetTab(payload.urlPattern)
    if (!tab || typeof tab.id !== 'number') {
      sendFrame('PROBE_ECHO_RESULT', { ok: false, error: 'no_target_tab' }, msg.requestId)
      return
    }
    const resp = await chrome.tabs.sendMessage(tab.id, { type: 'PROBE_PING', echo: payload.echo })
    const body =
      resp && typeof resp === 'object' ? { ...resp, tabId: tab.id } : { ok: true, tabId: tab.id }
    sendFrame('PROBE_ECHO_RESULT', body, msg.requestId)
  } catch (err) {
    sendFrame(
      'PROBE_ECHO_RESULT',
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      msg.requestId
    )
  }
}

async function handleFetchGeneratedImage(msg) {
  const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {}
  const result = await imageFetcher.fetchGeneratedImage(payload)
  sendFrame('FETCH_GENERATED_IMAGE_RESULT', result, msg.requestId)
}

async function handleFetchUsage(msg) {
  const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {}
  const result = await usageTabFetcher.fetchUsage(payload)
  sendFrame('FETCH_USAGE_RESULT', result, msg.requestId)
}

function handleCancelUsageFetch(msg) {
  const result = usageTabFetcher.cancel('cancelled_by_host')
  sendFrame('CANCEL_USAGE_FETCH_RESULT', result, msg.requestId)
}

async function handleMessage(rawData) {
  let msg
  try {
    msg = JSON.parse(typeof rawData === 'string' ? rawData : String(rawData))
  } catch {
    return
  }
  if (!msg || typeof msg.type !== 'string') {
    return
  }

  if (msg.type === 'AUTH_OK') {
    authenticated = true
    reconnectAttempt = 0
    oneTimeToken = null
    if (typeof msg.sessionId === 'string') {
      sessionId = msg.sessionId
    }
    const nextToken =
      msg.payload && typeof msg.payload.reconnectToken === 'string'
        ? msg.payload.reconnectToken
        : null
    if (nextToken) {
      await writeSession(nextToken, sessionId)
    }
    ensureAlarm()
    scheduleHeartbeat()
    return
  }

  if (!authenticated) {
    return
  }
  if (msg.type === 'PING') {
    const echo = msg.payload && typeof msg.payload === 'object' ? msg.payload.echo : undefined
    sendFrame('PONG', { ok: true, now: Date.now(), echo }, msg.requestId)
  } else if (msg.type === 'PROBE_ECHO') {
    await handleProbeEcho(msg)
  } else if (msg.type === 'FETCH_GENERATED_IMAGE') {
    await handleFetchGeneratedImage(msg)
  } else if (msg.type === 'FETCH_USAGE') {
    await handleFetchUsage(msg)
  } else if (msg.type === 'CANCEL_USAGE_FETCH') {
    handleCancelUsageFetch(msg)
  } else if (TAB_FORWARDED_COMMANDS.has(msg.type)) {
    if (msg.type === 'SEND_PROMPT') {
      // User prompt sending preempts any in-flight usage tab fetch without blocking.
      usageTabFetcher.cancel('send_prompt_preempt')
    }
    await handleTabCommand(msg)
  }
}

async function connect() {
  if (connecting) {
    return
  }
  if (
    socket &&
    (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
  ) {
    return
  }
  connecting = true
  try {
    const cfg = await loadBootstrap()
    if (!Number.isInteger(cfg.port) || cfg.port <= 0) {
      return
    }
    const saved = await readSession()
    const authToken = saved.token || oneTimeToken
    if (!authToken) {
      return
    }
    if (saved.sessionId) {
      sessionId = saved.sessionId
    }

    const ws = new WebSocket(`ws://127.0.0.1:${cfg.port}`)
    socket = ws
    authenticated = false
    ws.addEventListener('open', () => {
      connecting = false
      sendFrame('AUTH', {
        token: authToken,
        protocolVersion: cfg.protocolVersion,
        extensionOrigin: chrome.runtime.getURL('')
      })
    })
    ws.addEventListener('message', (ev) => {
      void handleMessage(ev.data)
    })
    ws.addEventListener('close', () => {
      connecting = false
      authenticated = false
      if (socket === ws) {
        socket = null
      }
      clearTimers()
      usageTabFetcher.cancel('ws_closed')
      scheduleReconnect()
    })
    ws.addEventListener('error', () => {
      connecting = false
    })
  } catch {
    connecting = false
    scheduleReconnect()
  }
}

if (
  globalThis.chrome?.runtime?.onMessage &&
  typeof globalThis.chrome?.runtime?.getURL === 'function'
) {
  chrome.alarms?.onAlarm?.addListener((alarm) => {
    if (alarm.name !== KEEPALIVE_ALARM) {
      return
    }
    if (authenticated && socket && socket.readyState === WebSocket.OPEN) {
      sendFrame('HEARTBEAT', { now: Date.now(), source: 'alarm' })
    } else {
      void connect()
    }
  })
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (!msg || typeof msg.type !== 'string' || !CONTENT_PUSH_EVENTS.has(msg.type)) {
      return false
    }
    const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {}
    const senderTabId = typeof sender?.tab?.id === 'number' ? sender.tab.id : undefined
    const senderTabUrl =
      typeof sender?.tab?.url === 'string'
        ? sender.tab.url
        : typeof sender?.url === 'string'
          ? sender.url
          : ''
    if (!tabStreamRouter.shouldForwardEvent(msg.type, payload, senderTabId, senderTabUrl)) {
      return false
    }
    if (msg.type === 'SEND_SUBMITTED') {
      tabStreamRouter.markActiveStreamSubmitted(
        typeof payload.sessionId === 'string' ? payload.sessionId : '',
        typeof payload.requestId === 'string' ? payload.requestId : ''
      )
    }
    if (
      (msg.type === 'STREAM_DONE' || msg.type === 'STREAM_INCOMPLETE') &&
      Array.isArray(payload.generatedImageUrls)
    ) {
      imageFetcher.registerUrls(payload.generatedImageUrls)
    }
    if (!authenticated) {
      return false
    }
    // Use a fresh outer requestId so WS server routes stream/safety events to onEvent instead of resolving SEND_PROMPT.
    sendFrame(msg.type, senderTabId !== undefined ? { ...payload, tabId: senderTabId } : payload)
    return false
  })
  chrome.tabs?.onRemoved?.addListener((removedTabId) => {
    unreadyCreatedTabIds.delete(removedTabId)
  })
  chrome.runtime.onStartup?.addListener(() => {
    ensureAlarm()
    void connect()
  })
  chrome.runtime.onInstalled?.addListener(() => {
    ensureAlarm()
    void connect()
  })
  ensureAlarm()
  void connect()
}

if (typeof module === 'object' && module !== null && module.exports) {
  module.exports = {
    isAllowedGeneratedImageUrl,
    isUsagePageUrl,
    createImageFetcher,
    createUsageTabFetcher,
    createTabStreamRouter,
    resolveStreamRequestId,
    resolveTargetTab,
    findTargetTab,
    handleTabCommand,
    waitForTabContentReady,
    CONTENT_PUSH_EVENTS
  }
}
