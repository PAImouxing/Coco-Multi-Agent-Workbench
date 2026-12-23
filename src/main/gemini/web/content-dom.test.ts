// @vitest-environment happy-dom
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

type StreamDiffResult =
  | { type: 'STREAM_DELTA'; delta: string }
  | { type: 'STREAM_REPLACE'; text: string }
  | null

type SafetyWallKind = 'auth_wall' | 'captcha' | 'rate_limited' | null

type SearchSource = {
  title: string
  url: string
}

type ContentDomModule = {
  isElementVisibleOffscreen: (el: Element | null) => boolean
  domToMarkdown: (root: Element | null) => string
  extractThoughtSummary: (container: Element | null) => string | undefined
  extractSearchSources: (container: Element | null) => SearchSource[]
  detectSafetyWall: (doc: Document | null, url?: string) => SafetyWallKind
  computeStreamDiff: (prevText: string, nextText: string) => StreamDiffResult
}

const require = createRequire(import.meta.url)
const contentDom: ContentDomModule = require(
  resolve(process.cwd(), 'resources/gemini-web/extension/content-dom.js')
)

function makeRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    toJSON: () => ({})
  }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('content-dom', () => {
  it('exposes CocoGeminiWebDom on globalThis', () => {
    const exposed: unknown = Reflect.get(globalThis, 'CocoGeminiWebDom')
    expect(exposed).toBe(contentDom)
  })

  describe('domToMarkdown', () => {
    it('renders code blocks, lists, GFM tables, formatting, and safe links', () => {
      const root = document.createElement('div')
      root.innerHTML = [
        '<h2>Release Notes</h2>',
        '<p>Use <strong>Coco</strong> with <em>TS</em> and <code>pnpm test</code>.</p>',
        '<blockquote><p>Keep edits minimal.</p></blockquote>',
        '<pre><code class="hljs language-ts">const ok = true\nconsole.log(ok)\n</code></pre>',
        '<ul><li>First item<ul><li>Nested bullet</li></ul></li><li>Second item</li></ul>',
        '<ol><li>Step one</li><li>Step two</li></ol>',
        '<table><thead><tr><th>Name</th><th>Status</th></tr></thead>',
        '<tbody><tr><td>Bridge</td><td>OK | Ready</td></tr></tbody></table>',
        '<p><a href="https://gemini.google.com/app">Gemini</a> ',
        'and <a href="javascript:alert(1)">Unsafe Link</a></p>'
      ].join('')

      const md = contentDom.domToMarkdown(root)
      expect(md).toContain('## Release Notes')
      expect(md).toContain('Use **Coco** with *TS* and `pnpm test`.')
      expect(md).toContain('> Keep edits minimal.')
      expect(md).toContain('```ts\nconst ok = true\nconsole.log(ok)\n```')
      expect(md).toContain('- First item\n  - Nested bullet\n- Second item')
      expect(md).toContain('1. Step one\n2. Step two')
      expect(md).toContain('| Name | Status |\n| --- | --- |\n| Bridge | OK \\| Ready |')
      expect(md).toContain('[Gemini](https://gemini.google.com/app)')
      expect(md).toContain('Unsafe Link')
      expect(md).not.toContain('javascript:')
    })
  })

  describe('extractThoughtSummary and extractSearchSources', () => {
    it('extracts public thought summary and returns undefined when absent', () => {
      const card = document.createElement('div')
      card.innerHTML = [
        '<model-thoughts><div class="thought-content">',
        '<p>Checking API docs</p><p>Drafting reply</p>',
        '</div></model-thoughts>',
        '<div class="answer">Final answer</div>'
      ].join('')
      expect(contentDom.extractThoughtSummary(card)).toBe('Checking API docs\n\nDrafting reply')

      const plainCard = document.createElement('div')
      plainCard.innerHTML = '<p>No thoughts here</p>'
      expect(contentDom.extractThoughtSummary(plainCard)).toBeUndefined()
    })

    it('extracts http/https search sources and deduplicates by URL', () => {
      const card = document.createElement('div')
      card.innerHTML = [
        '<div class="search-sources">',
        '  <a href="https://example.com/a">Example A</a>',
        '  <a href="https://example.com/a">Duplicate A</a>',
        '  <a href="http://docs.example.org/b" title="Docs B">Link</a>',
        '  <a href="javascript:void(0)">Bad JS</a>',
        '  <a href="mailto:test@example.com">Mail</a>',
        '</div>'
      ].join('')

      expect(contentDom.extractSearchSources(card)).toEqual([
        { title: 'Example A', url: 'https://example.com/a' },
        { title: 'Docs B', url: 'http://docs.example.org/b' }
      ])
    })
  })

  describe('isElementVisibleOffscreen', () => {
    it('treats offscreen negative coords (-32000, -32000) as visible', () => {
      const button = document.createElement('button')
      button.textContent = 'Send'
      document.body.append(button)
      vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(makeRect(-32000, -32000, 120, 36))

      expect(contentDom.isElementVisibleOffscreen(button)).toBe(true)
    })

    it('returns false for display:none, opacity:0, aria-hidden, and hidden ancestors', () => {
      const parent = document.createElement('div')
      parent.style.display = 'none'
      const child = document.createElement('span')
      child.textContent = 'Visible text inside hidden parent'
      parent.append(child)
      document.body.append(parent)
      vi.spyOn(child, 'getBoundingClientRect').mockReturnValue(makeRect(-32000, -32000, 80, 20))
      expect(contentDom.isElementVisibleOffscreen(child)).toBe(false)

      const directNone = document.createElement('div')
      directNone.style.display = 'none'
      directNone.textContent = 'Hidden'
      document.body.append(directNone)
      expect(contentDom.isElementVisibleOffscreen(directNone)).toBe(false)

      const ariaHidden = document.createElement('div')
      ariaHidden.setAttribute('aria-hidden', 'true')
      ariaHidden.textContent = 'SR hidden'
      document.body.append(ariaHidden)
      expect(contentDom.isElementVisibleOffscreen(ariaHidden)).toBe(false)

      const transparent = document.createElement('div')
      transparent.style.opacity = '0'
      transparent.textContent = 'Invisible'
      document.body.append(transparent)
      expect(contentDom.isElementVisibleOffscreen(transparent)).toBe(false)
    })
  })

  describe('detectSafetyWall', () => {
    it('detects captcha, auth_wall, rate_limited, and normal Gemini pages', () => {
      document.body.innerHTML = '<p>Please verify you are human to continue.</p>'
      expect(contentDom.detectSafetyWall(document, 'https://gemini.google.com/app')).toBe('captcha')

      document.body.innerHTML = '<p>完成人机验证以继续</p>'
      expect(contentDom.detectSafetyWall(document, 'https://gemini.google.com/app')).toBe('captcha')

      document.body.innerHTML = '<p>You have reached your limit. Please try again later.</p>'
      expect(contentDom.detectSafetyWall(document, 'https://gemini.google.com/app')).toBe(
        'rate_limited'
      )

      document.body.innerHTML = '<p>Choose an account</p>'
      const loginUrl = 'https://accounts.google.com/ServiceLogin'
      expect(contentDom.detectSafetyWall(document, loginUrl)).toBe('auth_wall')

      document.body.innerHTML = '<p>Sign in to continue to Gemini</p>'
      expect(contentDom.detectSafetyWall(document, 'https://gemini.google.com/app')).toBe(
        'auth_wall'
      )

      document.body.innerHTML =
        '<div contenteditable="true">Ask Gemini</div><p>Sign in to continue</p>'
      const editor = document.querySelector<HTMLElement>('[contenteditable="true"]')
      expect(editor).not.toBeNull()
      if (!editor) {
        return
      }
      vi.spyOn(editor, 'getBoundingClientRect').mockReturnValue(makeRect(-32000, -32000, 400, 48))
      expect(contentDom.detectSafetyWall(document, 'https://gemini.google.com/app')).toBeNull()
    })
  })

  describe('computeStreamDiff', () => {
    it('returns STREAM_DELTA on append, null when unchanged, and STREAM_REPLACE on rewrite', () => {
      expect(contentDom.computeStreamDiff('Hello', 'Hello world')).toEqual({
        type: 'STREAM_DELTA',
        delta: ' world'
      })
      expect(contentDom.computeStreamDiff('Hello', 'Hello')).toBeNull()
      expect(contentDom.computeStreamDiff('Hello world', 'Hello Gemini!')).toEqual({
        type: 'STREAM_REPLACE',
        text: 'Hello Gemini!'
      })
    })
  })
})
