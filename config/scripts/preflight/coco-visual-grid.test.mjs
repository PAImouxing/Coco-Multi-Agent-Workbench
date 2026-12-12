import { describe, expect, it } from 'vitest'
import {
  VISUAL_PRESETS,
  buildGridDocumentHtml,
  buildStateUrl,
  parseVisualGridArgs,
  resolveTargetUrl
} from './coco-visual-grid.mjs'

describe('coco-visual-grid', () => {
  it('parses presets, custom states, and rejects invalid arguments', () => {
    const presetRun = parseVisualGridArgs(['--preset=bot-team', '--width=1280', '--cols=2'])
    expect(presetRun.states).toEqual(VISUAL_PRESETS['bot-team'])
    expect(presetRun.width).toBe(1280)
    expect(presetRun.cols).toBe(2)

    const customRun = parseVisualGridArgs(['--states=home,collab,settings', '--images=a.png,b.png'])
    expect(customRun.states).toEqual(['home', 'collab', 'settings'])
    expect(customRun.images).toEqual(['a.png', 'b.png'])

    expect(() => parseVisualGridArgs(['--preset=missing'])).toThrow(/Unknown --preset/)
    expect(() => parseVisualGridArgs(['--cols=9'])).toThrow(/Invalid --cols/)
    expect(() => parseVisualGridArgs(['--bogus'])).toThrow(/Unknown option/)
  })

  it('builds clean hash URLs without doubling hashes or adding #home', () => {
    const fileUrl = resolveTargetUrl('D:/软件/豆包/下载/Coco/coco-t3-prototype.html')
    expect(fileUrl.startsWith('file:///')).toBe(true)
    expect(buildStateUrl(`${fileUrl}#old`, 'home')).toBe(fileUrl)
    expect(buildStateUrl(fileUrl, 'bot-team')).toBe(`${fileUrl}#bot-team`)
    expect(buildStateUrl(fileUrl, '#collab')).toBe(`${fileUrl}#collab`)
  })

  it('escapes tile labels and renders grid CSS for requested column count', () => {
    const html = buildGridDocumentHtml(
      [
        { label: 'bot<team>', dataUrl: 'data:image/jpeg;base64,AAA' },
        { label: 'settings', dataUrl: 'data:image/jpeg;base64,BBB' }
      ],
      2
    )
    expect(html).toContain('repeat(2,minmax(0,1fr))')
    expect(html).toContain('1. bot&lt;team&gt;')
    expect(html).toContain('2. settings')
  })
})
