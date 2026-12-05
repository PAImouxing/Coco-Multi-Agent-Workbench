import { afterEach, describe, expect, it, vi } from 'vitest'
import { extractImageContourPoints } from './coco-contour-trace-engine'
import {
  clearCocoThemeMedia,
  hasCocoThemeMedia,
  loadCocoThemeMedia,
  resolveEffectiveMediaSlots,
  saveCocoThemeMedia
} from './coco-theme-media-store'

afterEach(() => vi.unstubAllGlobals())

describe('effective media slot isolation and reuse', () => {
  it.each([
    [false, false, false, null, null],
    [true, false, false, 'bootVideo', null],
    [false, true, false, null, 'wallpaper'],
    [true, true, false, 'bootVideo', 'wallpaper'],
    [false, false, true, null, null],
    [true, false, true, 'bootVideo', 'bootVideo'],
    [false, true, true, 'wallpaper', 'wallpaper'],
    [true, true, true, 'bootVideo', 'wallpaper']
  ] as const)(
    'boot=%s wallpaper=%s dualUse=%s preserves explicit slots and fills only missing slots',
    (hasBootVideo, hasWallpaper, dualUse, bootSource, wallpaperSource) => {
      expect(resolveEffectiveMediaSlots({ hasBootVideo, hasWallpaper }, dualUse)).toEqual({
        bootSource,
        wallpaperSource
      })
    }
  )
})

describe('media storage without IndexedDB', () => {
  it('resolves every operation safely when browser storage is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const blob = new Blob(['video'], { type: 'video/mp4' })
    await expect(saveCocoThemeMedia('theme-a', 'bootVideo', blob)).resolves.toBe(false)
    await expect(loadCocoThemeMedia('theme-a', 'bootVideo')).resolves.toBeNull()
    await expect(loadCocoThemeMedia('theme-b', 'wallpaper')).resolves.toBeNull()
    await expect(clearCocoThemeMedia('theme-a', 'bootVideo')).resolves.toBeUndefined()
    await expect(clearCocoThemeMedia('theme-b', 'wallpaper')).resolves.toBeUndefined()
    await expect(hasCocoThemeMedia('theme-a', 'wallpaper')).resolves.toEqual({
      hasBootVideo: false,
      hasWallpaper: false
    })
  })

  it('rejects empty identities and empty media without opening storage', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new DOMException('Storage is disabled', 'SecurityError')
      }
    })
    await expect(saveCocoThemeMedia('', 'bootVideo', new Blob(['video']))).resolves.toBe(false)
    await expect(saveCocoThemeMedia('theme-a', 'wallpaper', new Blob())).resolves.toBe(false)
    await expect(loadCocoThemeMedia('', 'bootVideo')).resolves.toBeNull()
    await expect(clearCocoThemeMedia('', 'wallpaper')).resolves.toBeUndefined()
    await expect(saveCocoThemeMedia('theme-a', 'bootVideo', new Blob(['video']))).resolves.toBe(
      false
    )
    await expect(loadCocoThemeMedia('theme-a', 'bootVideo')).resolves.toBeNull()
    await expect(clearCocoThemeMedia('theme-a', 'wallpaper')).resolves.toBeUndefined()
  })
})

function stubImage(naturalWidth: number, naturalHeight: number): HTMLImageElement {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: isolated unit test shim for HTMLImageElement dimensions
  return { naturalWidth, naturalHeight } as HTMLImageElement
}

describe('contour extraction without a usable image or canvas', () => {
  it('returns an empty point set without browser globals', () => {
    vi.stubGlobal('document', undefined)
    expect(extractImageContourPoints(stubImage(32, 32))).toEqual(new Float32Array(0))
  })

  it('returns an empty point set for absent or unloaded images', () => {
    vi.stubGlobal('document', {})
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: intentionally testing nullish runtime guard
    expect(extractImageContourPoints(undefined as unknown as HTMLImageElement)).toEqual(
      new Float32Array(0)
    )
    expect(extractImageContourPoints(stubImage(0, 0))).toEqual(new Float32Array(0))
  })

  it('degrades safely when cross-origin pixels cannot be read', () => {
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          drawImage: () => {},
          getImageData: () => {
            throw new DOMException('Canvas is tainted', 'SecurityError')
          }
        })
      })
    })
    expect(extractImageContourPoints(stubImage(32, 32))).toEqual(new Float32Array(0))
  })
})
