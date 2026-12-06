import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  COCO_THEME_PRESETS,
  DEFAULT_COCO_THEME_ID,
  applyActiveCocoThemePreset,
  matchDesktopVideoToThemeId,
  readCocoBootMode,
  readCocoThemeFxSettings,
  readStoredCocoThemeId,
  shouldRunCocoBootSequence,
  writeCocoThemeFxSettings,
  writeStoredCocoThemeId
} from './coco-theme-presets'
import { shouldCocoBgmPlay } from './coco-theme-bgm-state'
import { playCocoTactileSfx } from './coco-tactile-sfx'

const EXPECTED_THEMES = [
  'whale-fantasy',
  'rainy-night',
  'xinghai-heart',
  'whale-senren',
  'shorekeeper',
  'cyber-neon',
  'silver-glass'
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

describe('coco 7-theme pure-dynamic workbench presets, migration & BGM state', () => {
  const originalWindow = globalThis.window
  const originalDocument = globalThis.document
  let fakeDoc: ReturnType<typeof createFakeDocument>

  beforeEach(() => {
    const localStorage = createMemoryStorage()
    const sessionStorage = createMemoryStorage()
    fakeDoc = createFakeDocument()
    const fakeWindow = {
      localStorage,
      sessionStorage,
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

  it('registers all 7 curated dynamic themes with BGM tracks and migrates legacy ids safely', () => {
    expect(DEFAULT_COCO_THEME_ID).toBe('whale-fantasy')
    expect(COCO_THEME_PRESETS.map((item) => item.id)).toEqual(EXPECTED_THEMES)
    for (const preset of COCO_THEME_PRESETS) {
      expect(preset.styleProfile.defaultVideoUrl).toBeTruthy()
      expect(preset.styleProfile.bgmUrl).toBeTruthy()
      expect(preset.palette.accentSecondary).toBeTruthy()
    }

    window.localStorage.setItem('coco:theme-active-id', 'asuka')
    expect(readStoredCocoThemeId()).toBe('whale-fantasy')
    window.localStorage.setItem('coco:theme-active-id', 'lucy')
    expect(readStoredCocoThemeId()).toBe('cyber-neon')
    window.localStorage.setItem('coco:theme-active-id', 'raiden')
    expect(readStoredCocoThemeId()).toBe('shorekeeper')

    writeStoredCocoThemeId('cyber-neon')
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('cyber-neon')
    expect(fakeDoc.documentElement.classList.contains('dark')).toBe(true)
    expect(fakeDoc.documentElement.style.getPropertyValue('--coco-theme-accent-2')).toBe('#e879f9')

    writeStoredCocoThemeId('silver-glass')
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('silver-glass')
    expect(fakeDoc.documentElement.dataset.cocoMode).toBe('light')
    expect(fakeDoc.documentElement.classList.contains('dark')).toBe(false)
    expect(fakeDoc.documentElement.style.getPropertyValue('--coco-theme-accent')).toBe('#e11d48')
  })

  it('auto-matches dynamic video filenames to their corresponding theme ids', () => {
    expect(matchDesktopVideoToThemeId('whale-fantasy-loop.mp4')).toBe('whale-fantasy')
    expect(matchDesktopVideoToThemeId('雨夜透明伞.mp4')).toBe('rainy-night')
    expect(matchDesktopVideoToThemeId('xinghai-heart.mp4')).toBe('xinghai-heart')
    expect(matchDesktopVideoToThemeId('senren-2k.mp4')).toBe('whale-senren')
    expect(matchDesktopVideoToThemeId('鸣潮守岸人.mp4')).toBe('shorekeeper')
    expect(matchDesktopVideoToThemeId('cyber-neon.mp4')).toBe('cyber-neon')
    expect(matchDesktopVideoToThemeId('银发琉璃.mp4')).toBe('silver-glass')
    expect(matchDesktopVideoToThemeId('unrelated-clip.mp4')).toBeNull()
  })

  it('pauses BGM when minimized, unfocused (other app), muted, or during boot video', () => {
    const active = {
      bgmEnabled: true,
      isDocumentVisible: true,
      isWindowFocused: true,
      isBootPlaying: false,
      hasTrackUrl: true
    }
    expect(shouldCocoBgmPlay(active)).toBe(true)
    expect(shouldCocoBgmPlay({ ...active, bgmEnabled: false })).toBe(false)
    expect(shouldCocoBgmPlay({ ...active, isDocumentVisible: false })).toBe(false)
    expect(shouldCocoBgmPlay({ ...active, isWindowFocused: false })).toBe(false)
    expect(shouldCocoBgmPlay({ ...active, isBootPlaying: true })).toBe(false)
    expect(shouldCocoBgmPlay({ ...active, hasTrackUrl: false })).toBe(false)
  })

  it('defaults boot mode to always and persists bgmEnabled & glass settings', () => {
    expect(readCocoBootMode()).toBe('always')
    expect(shouldRunCocoBootSequence('always', true, false)).toBe(true)
    expect(shouldRunCocoBootSequence('always', true, true)).toBe(false)
    expect(shouldRunCocoBootSequence('off', false, false)).toBe(false)

    expect(readCocoThemeFxSettings().bgmEnabled).toBe(true)
    writeCocoThemeFxSettings({ bgmEnabled: false, glassBlur: 16 })
    const fx = readCocoThemeFxSettings()
    expect(fx.bgmEnabled).toBe(false)
    expect(fx.glassBlur).toBe(16)
    expect(() => playCocoTactileSfx('whale-fantasy', 'confirm')).not.toThrow()
  })
})
