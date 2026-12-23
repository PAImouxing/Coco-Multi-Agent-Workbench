// @vitest-environment happy-dom
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'

type UsageTierItem = {
  label: string
  usedPercent: number | null
  remainingPercent: number | null
  resetsAt: number | null
  resetText: string | null
  detailText?: string
}

type ParsedUsage = {
  status: 'ok' | 'limited' | 'text_only' | 'unavailable'
  summaryText?: string
  usedPercent: number | null
  remainingPercent: number | null
  resetsAt: number | null
  resetText: string | null
  items: UsageTierItem[]
}

type DetectedBanner = {
  bannerText: string
  resetText: string | null
  resetsAt: number | null
}

type BannerPushEvent = {
  type: 'RATE_LIMIT_BANNER'
  payload: {
    bannerText: string
    resetText: string | null
    resetsAt: number | null
    detectedAt: number
  }
}

type ContentUsageModule = {
  parseUsageDocument: (
    doc: Document,
    options?: { url?: string; now?: () => number; nowMs?: number }
  ) => ParsedUsage
  navigateToUsageLimits: (
    doc: Document,
    options?: { timeoutMs?: number; pollIntervalMs?: number; now?: () => number }
  ) => Promise<ParsedUsage>
  detectRateLimitBanner: (
    doc: Document,
    options?: { now?: () => number; nowMs?: number }
  ) => DetectedBanner | null
  createRateLimitBannerObserver: (options?: {
    doc?: Document
    now?: () => number
    debounceMs?: number
    onBanner?: (event: BannerPushEvent) => void
  }) => {
    start: () => () => void
    stop: () => void
    scan: () => BannerPushEvent | null
  }
}

type MockTab = {
  id: number
  url?: string
  active?: boolean
  status?: string
}

type MockTabsApi = {
  create: (props: { url: string; active: boolean }) => Promise<MockTab>
  remove: (tabId: number) => Promise<void>
  get?: (tabId: number) => Promise<MockTab>
  sendMessage: (tabId: number, message: Record<string, unknown>) => Promise<unknown>
}

type UsageFetchResult = {
  ok: boolean
  status?: string
  sourcePath?: string
  cancelled?: boolean
  errorCode?: string
  usedPercent?: number | null
  remainingPercent?: number | null
}

type BackgroundModule = {
  CONTENT_PUSH_EVENTS: Set<string>
  createUsageTabFetcher: (options?: {
    tabsApi?: MockTabsApi
    tabLoadTimeoutMs?: number
    messageTimeoutMs?: number
    messageRetryMs?: number
    messageMaxAttempts?: number
  }) => {
    fetchUsage: (payload?: { preferredPath?: string }) => Promise<UsageFetchResult>
    cancel: (reason?: string) => { ok: boolean; cancelled: boolean; reason?: string }
    isUsageTab: (tabId: number) => boolean
  }
}

type ExtensionManifest = {
  content_scripts: {
    matches: string[]
    js: string[]
  }[]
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

const contentUsage = loadExt<ContentUsageModule>('content-usage.js')
const backgroundMod = loadExt<BackgroundModule>('background.js')

const FIXED_NOW = Date.UTC(2026, 11, 22, 10, 0, 0)

afterEach(() => {
  document.body.innerHTML = ''
  document.title = ''
  vi.restoreAllMocks()
})

describe('manifest & background wiring', () => {
  it('registers content-usage.js before content.js in manifest.json and includes RATE_LIMIT_BANNER', async () => {
    const manifestPath = resolve(process.cwd(), 'resources/gemini-web/extension/manifest.json')
    const manifest: ExtensionManifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const scripts = manifest.content_scripts[0]?.js ?? []
    const usageIdx = scripts.indexOf('content-usage.js')
    const contentIdx = scripts.indexOf('content.js')

    expect(usageIdx).toBeGreaterThanOrEqual(0)
    expect(contentIdx).toBeGreaterThan(usageIdx)
    expect(backgroundMod.CONTENT_PUSH_EVENTS.has('RATE_LIMIT_BANNER')).toBe(true)
    expect(Reflect.get(globalThis, 'CocoGeminiWebUsage')).toBe(contentUsage)
  })

  it('loads content-dom.js and content-usage.js sequentially in one shared VM context without SyntaxError', async () => {
    const extDir = resolve(process.cwd(), 'resources/gemini-web/extension')
    const [domSrc, usageSrc] = await Promise.all([
      readFile(resolve(extDir, 'content-dom.js'), 'utf8'),
      readFile(resolve(extDir, 'content-usage.js'), 'utf8')
    ])
    const sandbox: Record<string, unknown> = {
      setTimeout,
      clearTimeout,
      URL
    }
    sandbox.globalThis = sandbox
    expect(() => {
      runInNewContext(domSrc, sandbox, { filename: 'content-dom.js' })
      runInNewContext(usageSrc, sandbox, { filename: 'content-usage.js' })
    }).not.toThrow()
    expect(sandbox.CocoGeminiWebDom).toBeDefined()
    expect(sandbox.CocoGeminiWebUsage).toBeDefined()
  })
})

describe('content-usage parseUsageDocument', () => {
  it('parses English /usage progressbar and relative reset time', () => {
    document.body.innerHTML = [
      '<main>',
      '  <h1>Usage limits</h1>',
      '  <div class="usage-item">',
      '    <h2>Gemini 2.5 Pro</h2>',
      '    <div role="progressbar" aria-label="Gemini 2.5 Pro usage" aria-valuenow="75" aria-valuemax="100"></div>',
      '    <p>75% used · Resets in 2 hours 30 minutes</p>',
      '  </div>',
      '</main>'
    ].join('')

    const result = contentUsage.parseUsageDocument(document, {
      url: 'https://gemini.google.com/usage',
      now: () => FIXED_NOW
    })

    expect(result.status).toBe('ok')
    expect(result.usedPercent).toBe(75)
    expect(result.remainingPercent).toBe(25)
    expect(result.resetText).toBe('Resets in 2 hours 30 minutes')
    expect(result.resetsAt).toBe(FIXED_NOW + 150 * 60_000)
    expect(result.items).toHaveLength(1)
    expect(result.items[0]?.label).toBe('Gemini 2.5 Pro')
  })

  it('parses Chinese multi-tier usage items accurately', () => {
    document.body.innerHTML = [
      '<main>',
      '  <h1>用量限制</h1>',
      '  <ul>',
      '    <li class="usage-tier">',
      '      <strong>Gemini 2.5 Pro</strong>',
      '      <span>已使用 80%</span>',
      '      <span>3小时后重置</span>',
      '    </li>',
      '    <li class="usage-tier">',
      '      <strong>Deep Research</strong>',
      '      <span>剩余 60%</span>',
      '      <span>将于 2026-12-23 09:00 重置</span>',
      '    </li>',
      '  </ul>',
      '</main>'
    ].join('')

    const result = contentUsage.parseUsageDocument(document, {
      url: 'https://gemini.google.com/usage',
      now: () => FIXED_NOW
    })

    expect(result.status).toBe('ok')
    expect(result.items).toHaveLength(2)
    expect(result.items[0]).toMatchObject({
      label: 'Gemini 2.5 Pro',
      usedPercent: 80,
      remainingPercent: 20,
      resetsAt: FIXED_NOW + 3 * 60 * 60_000
    })
    expect(result.items[1]).toMatchObject({
      label: 'Deep Research',
      usedPercent: 40,
      remainingPercent: 60
    })
    expect(result.items[1]?.resetsAt).toBe(new Date(2026, 11, 23, 9, 0, 0, 0).getTime())
  })

  it('returns text_only without fabricating percentages when only text is shown', () => {
    document.body.innerHTML = [
      '<main>',
      '  <h1>Usage limits</h1>',
      '  <p>You are on Google AI Pro. Usage limits vary based on demand.</p>',
      '</main>'
    ].join('')

    const result = contentUsage.parseUsageDocument(document, {
      url: 'https://gemini.google.com/usage',
      now: () => FIXED_NOW
    })

    expect(result.status).toBe('text_only')
    expect(result.usedPercent).toBeNull()
    expect(result.remainingPercent).toBeNull()
    expect(result.summaryText).toContain('Usage limits vary based on demand')
  })

  it('returns unavailable for 404, login walls, and normal chat pages', () => {
    document.title = 'Error 404 (Not Found)'
    document.body.innerHTML = '<main><h1>404. That’s an error.</h1><p>Page not found.</p></main>'
    expect(
      contentUsage.parseUsageDocument(document, { url: 'https://gemini.google.com/usage' }).status
    ).toBe('unavailable')

    document.title = 'Sign in'
    document.body.innerHTML = '<main><p>Sign in to continue to Gemini</p></main>'
    expect(
      contentUsage.parseUsageDocument(document, { url: 'https://accounts.google.com/ServiceLogin' })
        .status
    ).toBe('unavailable')

    document.title = 'Gemini'
    document.body.innerHTML = [
      '<main>',
      '  <div contenteditable="true" role="textbox"></div>',
      '  <p>Hello, how can I help you today?</p>',
      '</main>'
    ].join('')
    expect(
      contentUsage.parseUsageDocument(document, { url: 'https://gemini.google.com/app' }).status
    ).toBe('unavailable')
  })

  it('returns unavailable on normal chat pages with an indeterminate loading progressbar', () => {
    document.body.innerHTML = [
      '<main>',
      '  <div contenteditable="true" role="textbox"></div>',
      '  <div role="progressbar" aria-label="Loading"></div>',
      '  <p>Loading</p>',
      '</main>'
    ].join('')

    expect(
      contentUsage.parseUsageDocument(document, {
        url: 'https://gemini.google.com/app',
        now: () => FIXED_NOW
      }).status
    ).toBe('unavailable')
  })

  it('does not truncate sibling data-test-id="usage-item" cards or mark account limited when only one tier is 100%', () => {
    document.body.innerHTML = [
      '<main>',
      '  <h1>Usage limits</h1>',
      '  <div data-test-id="usage-item">',
      '    <h2>Gemini 2.5 Pro</h2>',
      '    <div role="progressbar" aria-valuenow="100" aria-valuemax="100"></div>',
      '    <span>100% used</span>',
      '  </div>',
      '  <div data-test-id="usage-item">',
      '    <h2>Deep Research</h2>',
      '    <div role="progressbar" aria-valuenow="20" aria-valuemax="100"></div>',
      '    <span>20% used</span>',
      '  </div>',
      '</main>'
    ].join('')

    const result = contentUsage.parseUsageDocument(document, {
      url: 'https://gemini.google.com/usage',
      now: () => FIXED_NOW
    })

    expect(result.status).toBe('ok')
    expect(result.items).toHaveLength(2)
    expect(result.items[0]?.usedPercent).toBe(100)
    expect(result.items[1]?.usedPercent).toBe(20)
  })

  it('preserves comma-separated time in English reset text like Resets on Dec 22, 6:00 PM', () => {
    const fixedLocalMorning = new Date(2026, 11, 22, 10, 0, 0, 0).getTime()
    document.body.innerHTML = [
      '<main>',
      '  <h1>Usage limits</h1>',
      '  <div class="usage-item">',
      '    <h2>Gemini Pro</h2>',
      '    <div role="progressbar" aria-valuenow="50" aria-valuemax="100"></div>',
      '    <p>50% used · Resets on Dec 22, 6:00 PM.</p>',
      '  </div>',
      '</main>'
    ].join('')

    const result = contentUsage.parseUsageDocument(document, {
      url: 'https://gemini.google.com/usage',
      now: () => fixedLocalMorning
    })

    expect(result.resetText).toContain('6:00 PM')
    expect(result.resetsAt).toBe(new Date(2026, 11, 22, 18, 0, 0, 0).getTime())
  })
})

describe('content-usage navigateToUsageLimits', () => {
  it('clicks Settings then Usage limits and parses the rendered dialog', async () => {
    document.body.innerHTML = [
      '<div contenteditable="true" role="textbox"></div>',
      '<button id="settings-btn" aria-label="设置">设置</button>',
      '<div id="menu-host"></div>',
      '<div id="dialog-host"></div>'
    ].join('')

    const settingsBtn = requireElement(document, '#settings-btn', HTMLButtonElement)
    settingsBtn.addEventListener('click', () => {
      const menuHost = requireElement(document, '#menu-host', HTMLElement)
      menuHost.innerHTML = '<button id="usage-menu-item" role="menuitem">用量限制</button>'
      const usageItem = requireElement(document, '#usage-menu-item', HTMLButtonElement)
      usageItem.addEventListener('click', () => {
        const dialogHost = requireElement(document, '#dialog-host', HTMLElement)
        dialogHost.innerHTML = [
          '<div role="dialog" aria-modal="true">',
          '  <h2>用量限制</h2>',
          '  <div class="usage-item">',
          '    <span>Gemini Pro</span>',
          '    <div role="progressbar" aria-valuenow="40" aria-valuemax="100"></div>',
          '    <span>已使用 40%，2小时后重置</span>',
          '  </div>',
          '</div>'
        ].join('')
      })
    })

    const result = await contentUsage.navigateToUsageLimits(document, {
      timeoutMs: 1000,
      pollIntervalMs: 10,
      now: () => FIXED_NOW
    })

    expect(result.status).toBe('ok')
    expect(result.usedPercent).toBe(40)
    expect(result.remainingPercent).toBe(60)
    expect(result.resetsAt).toBe(FIXED_NOW + 2 * 60 * 60_000)
  })

  it('returns unavailable on /app chat pages mentioning quota/用量限制 and still navigates via Settings', async () => {
    document.body.innerHTML = [
      '<main>',
      '  <div contenteditable="true" role="textbox"></div>',
      '  <p>How does Gemini API quota and 用量限制 work?</p>',
      '  <aside><button id="settings-btn" aria-label="Settings">Settings</button></aside>',
      '  <div id="menu-host"></div>',
      '  <div id="dialog-host"></div>',
      '</main>'
    ].join('')

    expect(
      contentUsage.parseUsageDocument(document, {
        url: 'https://gemini.google.com/app',
        now: () => FIXED_NOW
      }).status
    ).toBe('unavailable')

    const clicked: string[] = []
    const settingsBtn = requireElement(document, '#settings-btn', HTMLButtonElement)
    settingsBtn.addEventListener('click', () => {
      clicked.push('settings')
      const menuHost = requireElement(document, '#menu-host', HTMLElement)
      menuHost.innerHTML = '<button id="usage-menu-item" role="menuitem">Usage limits</button>'
      const usageItem = requireElement(document, '#usage-menu-item', HTMLButtonElement)
      usageItem.addEventListener('click', () => {
        clicked.push('usage_limits')
        const dialogHost = requireElement(document, '#dialog-host', HTMLElement)
        dialogHost.innerHTML = [
          '<div role="dialog" aria-modal="true">',
          '  <h2>Usage limits</h2>',
          '  <div class="usage-item">',
          '    <span>Gemini Pro</span>',
          '    <div role="progressbar" aria-valuenow="30" aria-valuemax="100"></div>',
          '    <span>30% used</span>',
          '  </div>',
          '</div>'
        ].join('')
      })
    })

    const result = await contentUsage.navigateToUsageLimits(document, {
      timeoutMs: 1000,
      pollIntervalMs: 10,
      now: () => FIXED_NOW
    })

    expect(clicked).toEqual(['settings', 'usage_limits'])
    expect(result.status).toBe('ok')
    expect(result.usedPercent).toBe(30)
    expect(result.remainingPercent).toBe(70)
  })
})

describe('content-usage passive rate limit banner observer', () => {
  it('ignores hidden banners and chat replies, extracts visible banner, and deduplicates pushes', () => {
    document.body.innerHTML = [
      '<div role="alert" style="display: none">You reached your limit. Try again in 1 hour.</div>',
      '<model-response><div class="notice">You reached your limit in this example.</div></model-response>'
    ].join('')

    expect(contentUsage.detectRateLimitBanner(document, { now: () => FIXED_NOW })).toBeNull()

    const banner = document.createElement('div')
    banner.setAttribute('role', 'alert')
    banner.textContent = '您已达到使用上限，请 45分钟后再试。'
    document.body.append(banner)

    const emitted: BannerPushEvent[] = []
    const observer = contentUsage.createRateLimitBannerObserver({
      doc: document,
      now: () => FIXED_NOW,
      debounceMs: 0,
      onBanner: (ev) => {
        emitted.push(ev)
      }
    })

    observer.start()
    // Repeated scan of the same banner must be deduplicated.
    expect(observer.scan()).toBeNull()
    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toEqual({
      type: 'RATE_LIMIT_BANNER',
      payload: {
        bannerText: '您已达到使用上限，请 45分钟后再试。',
        resetText: '请 45分钟后再试',
        resetsAt: FIXED_NOW + 45 * 60_000,
        detectedAt: FIXED_NOW
      }
    })
    observer.stop()
  })

  it('ignores aria-live wrappers around model-response and role="alert" inside model-response', () => {
    document.body.innerHTML =
      '<div aria-live="polite"><model-response><p>Try again later</p></model-response></div>'
    expect(contentUsage.detectRateLimitBanner(document, { now: () => FIXED_NOW })).toBeNull()

    document.body.innerHTML =
      '<model-response><div role="alert">Too many requests</div></model-response>'
    expect(contentUsage.detectRateLimitBanner(document, { now: () => FIXED_NOW })).toBeNull()
  })
})

describe('background createUsageTabFetcher', () => {
  it('creates an inactive background tab, falls back from /usage to /app, and always closes temp tabs', async () => {
    let nextTabId = 100
    const created: { id: number; url: string; active: boolean }[] = []
    const removed: number[] = []
    const sentCommands: { tabId: number; type: string }[] = []

    const tabsApi: MockTabsApi = {
      create: vi.fn(async ({ url, active }) => {
        const id = ++nextTabId
        created.push({ id, url, active })
        return { id, url, active, status: 'complete' }
      }),
      remove: vi.fn(async (tabId) => {
        removed.push(tabId)
        if (tabId === 101) {
          // Simulate already-closed tab error to verify finally swallows it cleanly.
          throw new Error('No tab with id: 101')
        }
      }),
      get: vi.fn(async (tabId) => ({ id: tabId, status: 'complete' })),
      sendMessage: vi.fn(async (tabId, message) => {
        sentCommands.push({ tabId, type: String(message.type) })
        if (message.type === 'READ_USAGE_PAGE') {
          return { ok: false, status: 'unavailable', usedPercent: null, remainingPercent: null }
        }
        return { ok: true, status: 'ok', usedPercent: 55, remainingPercent: 45 }
      })
    }

    const fetcher = backgroundMod.createUsageTabFetcher({ tabsApi })
    const result = await fetcher.fetchUsage()

    expect(created).toEqual([
      { id: 101, url: 'https://gemini.google.com/usage', active: false },
      { id: 102, url: 'https://gemini.google.com/app', active: false }
    ])
    expect(sentCommands).toEqual([
      { tabId: 101, type: 'READ_USAGE_PAGE' },
      { tabId: 102, type: 'NAVIGATE_USAGE_LIMITS' }
    ])
    expect(result).toMatchObject({
      ok: true,
      status: 'ok',
      sourcePath: 'settings_usage_limits',
      usedPercent: 55,
      remainingPercent: 45
    })
    expect(removed).toEqual([101, 102])
    expect(fetcher.isUsageTab(101)).toBe(false)
    expect(fetcher.isUsageTab(102)).toBe(false)
  })

  it('uses preferredPath settings_usage_limits directly without probing /usage', async () => {
    const createdUrls: string[] = []
    const tabsApi: MockTabsApi = {
      create: vi.fn(async ({ url, active }) => {
        createdUrls.push(url)
        return { id: 201, url, active, status: 'complete' }
      }),
      remove: vi.fn(async () => undefined),
      get: vi.fn(async (tabId) => ({ id: tabId, status: 'complete' })),
      sendMessage: vi.fn(async () => ({
        ok: true,
        status: 'ok',
        usedPercent: 20,
        remainingPercent: 80
      }))
    }

    const fetcher = backgroundMod.createUsageTabFetcher({ tabsApi })
    const result = await fetcher.fetchUsage({ preferredPath: 'settings_usage_limits' })

    expect(createdUrls).toEqual(['https://gemini.google.com/app'])
    expect(result.sourcePath).toBe('settings_usage_limits')
    expect(result.ok).toBe(true)
    expect(tabsApi.remove).toHaveBeenCalledWith(201)
  })

  it('preempts in-flight usage fetch immediately on cancel/SEND_PROMPT and isolates usage tab id', async () => {
    const removed: number[] = []
    const releaseHolder: { fn: (() => void) | null } = { fn: null }

    const tabsApi: MockTabsApi = {
      create: vi.fn(async ({ url, active }) => ({ id: 301, url, active, status: 'complete' })),
      remove: vi.fn(async (tabId) => {
        removed.push(tabId)
      }),
      get: vi.fn(async (tabId) => ({ id: tabId, status: 'complete' })),
      sendMessage: vi.fn(
        () =>
          new Promise((resolve) => {
            releaseHolder.fn = () => resolve({ ok: true, status: 'ok', usedPercent: 10 })
          })
      )
    }

    const fetcher = backgroundMod.createUsageTabFetcher({ tabsApi })
    const fetchPromise = fetcher.fetchUsage()

    // Wait a tick for tab creation and sendMessage to start.
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(fetcher.isUsageTab(301)).toBe(true)
    expect(fetcher.isUsageTab(999)).toBe(false)

    // Preempt as SEND_PROMPT does: synchronous cancel must not wait for releaseMessage.
    const cancelRes = fetcher.cancel('send_prompt_preempt')
    expect(cancelRes).toEqual({ ok: true, cancelled: true, reason: 'send_prompt_preempt' })

    const fetchRes = await fetchPromise
    expect(fetchRes).toMatchObject({
      ok: false,
      cancelled: true,
      errorCode: 'usage_fetch_cancelled'
    })
    expect(removed).toContain(301)
    expect(fetcher.isUsageTab(301)).toBe(false)

    releaseHolder.fn?.()
  })
})
