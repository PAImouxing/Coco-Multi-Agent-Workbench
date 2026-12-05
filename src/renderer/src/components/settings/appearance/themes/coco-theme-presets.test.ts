import { existsSync, readFileSync, statSync } from 'node:fs'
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
  readStoredCocoThemeId,
  shouldRunCocoBootSequence,
  writeCocoBootMode,
  writeCocoThemeCustomAssets,
  writeCocoThemeFxSettings,
  writeStoredCocoThemeId
} from './coco-theme-presets'
import { playCocoUiSfx } from './coco-boot-audio'

const EXPECTED_SIX_THEMES = ['unit00', 'rhine', 'unit01', 'lucy', 'miku', 'raiden']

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

describe('coco flagship 6-theme workbench v4 (single-mode locked, high-contrast UI, interactive boot)', () => {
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

  it('ships exactly 6 curated flagship themes with lockedMode, unique interactive boot game and distinct chrome/surface', () => {
    expect(DEFAULT_COCO_THEME_ID).toBe('unit00')
    expect(COCO_THEME_PRESETS.map((item) => item.id)).toEqual(EXPECTED_SIX_THEMES)

    const chromeStyles = new Set<string>()
    const surfaceStyles = new Set<string>()
    const bootGames = new Set<string>()

    for (const preset of COCO_THEME_PRESETS) {
      expect(['light', 'dark']).toContain(preset.lockedMode)
      expect(preset.palette.canvas).toMatch(/^#/)
      expect(preset.palette.text).toMatch(/^#/)
      expect(preset.styleProfile.statusBadge.length).toBeGreaterThan(0)
      chromeStyles.add(preset.styleProfile.chromeStyle)
      surfaceStyles.add(preset.styleProfile.surfaceStyle)
      bootGames.add(preset.styleProfile.interactiveBootKind)
    }

    expect(chromeStyles.size).toBe(6)
    expect(surfaceStyles.size).toBe(6)
    expect(bootGames.size).toBe(6)
  })

  it('bundles built-in WebP artwork for every curated theme and never overlays backdrop above UI text', () => {
    const assetsDir = resolve(__dirname, '../../../../assets/coco-themes')
    for (const preset of COCO_THEME_PRESETS) {
      const filePath = resolve(assetsDir, `${preset.id}.webp`)
      expect(existsSync(filePath)).toBe(true)
      expect(statSync(filePath).size).toBeGreaterThan(8 * 1024)
    }

    const css = readFileSync(resolve(__dirname, '../../../../assets/coco-mecha-theme.css'), 'utf8')
    // Must never put backdrop overlay above foreground app content or apply grey haze scrim over text
    expect(css).not.toMatch(/\.coco-theme-artwork-backdrop\s*\{[^}]*z-index:\s*1[0-9]/s)
    expect(css).not.toContain('.coco-theme-content-scrim')
    // Must style real internal UI cards per theme
    expect(css).toContain('data-coco-surface')
    expect(css).toContain('.bg-card')
  })

  it('locks dark/light document class automatically when selecting a single-mode theme', () => {
    writeStoredCocoThemeId('unit00')
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('unit00')
    expect(fakeDoc.documentElement.classList.contains('dark')).toBe(false)
    expect(fakeDoc.documentElement.style.getPropertyValue('--radius')).toBe('0.2rem')

    writeStoredCocoThemeId('lucy')
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('lucy')
    expect(fakeDoc.documentElement.classList.contains('dark')).toBe(true)
    expect(fakeDoc.documentElement.dataset.cocoSurface).toBe('cyber-chamfer')
    expect(fakeDoc.documentElement.style.getPropertyValue('--radius')).toBe('0.125rem')
  })

  it('migrates retired theme ids cleanly to unit00', () => {
    window.localStorage.setItem('coco:theme-active-id', 'frieren')
    expect(readStoredCocoThemeId()).toBe('unit00')
  })

  it('defaults boot mode to first-run so each newly selected theme triggers interactive boot once without annoying repeats', () => {
    expect(readCocoBootMode()).toBe('first-run')
    expect(shouldRunCocoBootSequence('first-run', false)).toBe(true)
    markCocoBootSequencePlayed('miku')
    expect(shouldRunCocoBootSequence('first-run', true)).toBe(false)
    writeCocoBootMode('always')
    expect(shouldRunCocoBootSequence('always', true)).toBe(true)
  })

  it('persists fx settings, uiSfxEnabled and per-theme custom overrides cleanly', () => {
    expect(readCocoThemeFxSettings().uiSfxEnabled).toBe(true)
    writeCocoThemeFxSettings({ uiSfxEnabled: false, voiceEnabled: false })
    expect(readCocoThemeFxSettings().uiSfxEnabled).toBe(false)
    expect(() => playCocoUiSfx('miku', 'select')).not.toThrow()

    writeCocoThemeCustomAssets('raiden', { artworkDataUrl: 'data:image/png;base64,AAA' })
    expect(readCocoThemeCustomAssets('raiden').artworkDataUrl).toBe('data:image/png;base64,AAA')
    clearCocoThemeCustomAssets('raiden')
    expect(readCocoThemeCustomAssets('raiden').artworkDataUrl).toBeUndefined()
  })
})
