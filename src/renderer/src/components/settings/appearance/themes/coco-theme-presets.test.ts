import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  COCO_THEME_PRESETS,
  DEFAULT_COCO_THEME_ID,
  applyActiveCocoThemePreset,
  clearCocoThemeCustomAssets,
  markCocoBootSequencePlayed,
  readCocoBootMode,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  readStoredCocoThemePreset,
  shouldRunCocoBootSequence,
  writeCocoBootMode,
  writeCocoThemeCustomAssets,
  writeCocoThemeFxSettings,
  writeStoredCocoThemePreset
} from './coco-theme-presets'
import { playCocoUiSfx } from './coco-boot-audio'

const EXPECTED_FLAGSHIP_THEME_IDS = [
  'unit00',
  'miku',
  'unit02',
  'unit01',
  'frieren',
  'lucy',
  'gojo',
  'raiden',
  'rhine'
]

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length(): number {
      return store.size
    },
    clear(): void {
      store.clear()
    },
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string): void {
      store.delete(key)
    },
    setItem(key: string, value: string): void {
      store.set(key, value)
    }
  }
}

function createFakeDocument(): {
  documentElement: {
    classList: {
      contains: (cls: string) => boolean
      toggle: (cls: string, force?: boolean) => void
    }
    dataset: Record<string, string | undefined>
    style: {
      values: Map<string, string>
      setProperty: (k: string, v: string) => void
      removeProperty: (k: string) => void
      getPropertyValue: (k: string) => string
    }
  }
} {
  const classes = new Set<string>()
  const values = new Map<string, string>()
  return {
    documentElement: {
      classList: {
        contains: (cls: string) => classes.has(cls),
        toggle: (cls: string, force?: boolean) => {
          if (force === true) {
            classes.add(cls)
          } else if (force === false) {
            classes.delete(cls)
          } else if (classes.has(cls)) {
            classes.delete(cls)
          } else {
            classes.add(cls)
          }
        }
      },
      dataset: {},
      style: {
        values,
        setProperty: (k: string, v: string) => {
          values.set(k, v)
        },
        removeProperty: (k: string) => {
          values.delete(k)
        },
        getPropertyValue: (k: string) => values.get(k) ?? ''
      }
    }
  }
}

describe('coco flagship character themes v3 (built-in packs & distinct UI skeletons)', () => {
  const originalWindow = globalThis.window
  const originalDocument = globalThis.document
  let fakeDoc: ReturnType<typeof createFakeDocument>

  beforeEach(() => {
    const localStorage = createMemoryStorage()
    fakeDoc = createFakeDocument()
    const fakeWindow = {
      localStorage,
      dispatchEvent: () => true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: isolated unit test shim for browser globals
    globalThis.window = fakeWindow as unknown as Window & typeof globalThis
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: isolated unit test shim for documentElement
    globalThis.document = fakeDoc as unknown as Document
  })

  afterEach(() => {
    globalThis.window = originalWindow
    globalThis.document = originalDocument
  })

  it('ships exactly 9 flagship themes with distinct styleProfiles and complete boot metadata', () => {
    expect(DEFAULT_COCO_THEME_ID).toBe('unit00')
    expect(COCO_THEME_PRESETS.map((item) => item.id)).toEqual(EXPECTED_FLAGSHIP_THEME_IDS)

    const chromeStyles = new Set<string>()
    const surfaceStyles = new Set<string>()
    const radii = new Set<string>()

    for (const preset of COCO_THEME_PRESETS) {
      expect(preset.codeName.length).toBeGreaterThan(0)
      expect(preset.watermarkText.length).toBeGreaterThan(0)
      expect(preset.boot.cues).toHaveLength(6)
      expect(preset.boot.voice.pitch).toBeGreaterThan(0.5)
      expect(preset.boot.voice.rate).toBeGreaterThan(0.5)
      expect(preset.styleProfile.radius).toMatch(/rem$/)
      expect(preset.styleProfile.chromeStyle.length).toBeGreaterThan(0)
      expect(preset.styleProfile.surfaceStyle.length).toBeGreaterThan(0)
      expect(preset.styleProfile.fontTone.length).toBeGreaterThan(0)
      chromeStyles.add(preset.styleProfile.chromeStyle)
      surfaceStyles.add(preset.styleProfile.surfaceStyle)
      radii.add(preset.styleProfile.radius)
    }

    // All 9 flagship themes must have unique chrome visual languages and diverse surfaces/radii
    expect(chromeStyles.size).toBe(9)
    expect(surfaceStyles.size).toBeGreaterThanOrEqual(7)
    expect(radii.size).toBeGreaterThanOrEqual(6)
  })

  it('bundles a real non-empty built-in WebP backdrop artwork file for every flagship theme', () => {
    const assetsDir = resolve(__dirname, '../../../../assets/coco-themes')
    for (const preset of COCO_THEME_PRESETS) {
      const filePath = resolve(assetsDir, `${preset.id}.webp`)
      expect(existsSync(filePath)).toBe(true)
      expect(statSync(filePath).size).toBeGreaterThan(8 * 1024)
    }
  })

  it('migrates legacy and retired theme ids cleanly to unit00', () => {
    window.localStorage.setItem('coco:theme-preset-light', 'prism')
    window.localStorage.setItem('coco:theme-preset-dark', 'zerotwo')
    expect(readStoredCocoThemePreset('light')).toBe('unit00')
    expect(readStoredCocoThemePreset('dark')).toBe('unit00')
  })

  it('injects character-specific skeleton tokens (--radius, chrome, surface, font) alongside 48 color tokens', () => {
    writeStoredCocoThemePreset('light', 'frieren')
    writeStoredCocoThemePreset('dark', 'lucy')

    applyActiveCocoThemePreset()
    const style = fakeDoc.documentElement.style
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('frieren')
    expect(fakeDoc.documentElement.dataset.cocoChrome).toBe('arcane-circle')
    expect(fakeDoc.documentElement.dataset.cocoSurface).toBe('arcane')
    expect(fakeDoc.documentElement.dataset.cocoFont).toBe('serif-arcane')
    expect(style.getPropertyValue('--radius')).toBe('0.95rem')
    expect(style.getPropertyValue('--primary')).toBeTruthy()
    expect(style.getPropertyValue('--sidebar')).toBeTruthy()
    expect(style.getPropertyValue('--tab-bar')).toBeTruthy()

    fakeDoc.documentElement.classList.toggle('dark', true)
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('lucy')
    expect(fakeDoc.documentElement.dataset.cocoChrome).toBe('cyber-scan')
    expect(fakeDoc.documentElement.dataset.cocoSurface).toBe('cyber-chamfer')
    expect(style.getPropertyValue('--radius')).toBe('0.125rem')
  })

  it('persists fx settings including uiSfxEnabled and safely invokes UI SFX without AudioContext crash', () => {
    expect(readCocoThemeFxSettings().uiSfxEnabled).toBe(true)
    writeCocoThemeFxSettings({
      uiSfxEnabled: false,
      bootStyle: 'terminal',
      bootExitFx: 'glitch',
      backdropPattern: 'horizon',
      resumeFx: 'iris',
      artworkOpacity: 28,
      artworkBlur: 4,
      contentScrim: 35
    })
    const fx = readCocoThemeFxSettings()
    expect(fx.uiSfxEnabled).toBe(false)
    expect(fx.bootStyle).toBe('terminal')
    expect(fx.artworkOpacity).toBe(28)

    expect(() => playCocoUiSfx('miku', 'select')).not.toThrow()
    expect(() => playCocoUiSfx('raiden', 'click')).not.toThrow()
  })

  it('tracks boot mode and per-theme custom asset overrides cleanly', () => {
    expect(readCocoBootMode()).toBe('always')
    expect(shouldRunCocoBootSequence('always', true)).toBe(true)
    writeCocoBootMode('first-run')
    expect(shouldRunCocoBootSequence('first-run', false)).toBe(true)
    markCocoBootSequencePlayed('gojo')
    expect(shouldRunCocoBootSequence('first-run', true)).toBe(false)

    writeCocoThemeCustomAssets('gojo', { artworkDataUrl: 'data:image/png;base64,AAA' })
    expect(readCocoThemeCustomAssets('gojo').artworkDataUrl).toBe('data:image/png;base64,AAA')
    clearCocoThemeCustomAssets('gojo')
    expect(readCocoThemeCustomAssets('gojo').artworkDataUrl).toBeUndefined()
  })
})
