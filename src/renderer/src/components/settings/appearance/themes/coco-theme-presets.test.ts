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

const EXPECTED_THEME_IDS = [
  'unit00',
  'miku',
  'unit02',
  'unit01',
  'frieren',
  'zerotwo',
  'rem',
  'lucy',
  'gojo',
  'rhine',
  'prism',
  'raiden'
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

describe('coco anime mecha theme workbench v2', () => {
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

  it('ships 12 themes including rhine, prism, and raiden with complete boot metadata', () => {
    expect(DEFAULT_COCO_THEME_ID).toBe('unit00')
    expect(COCO_THEME_PRESETS.map((item) => item.id)).toEqual(EXPECTED_THEME_IDS)
    for (const preset of COCO_THEME_PRESETS) {
      expect(preset.codeName.length).toBeGreaterThan(0)
      expect(preset.watermarkText.length).toBeGreaterThan(0)
      expect(preset.boot.cues).toHaveLength(6)
      expect(preset.boot.voice.pitch).toBeGreaterThan(0.5)
      expect(preset.boot.voice.rate).toBeGreaterThan(0.5)
    }
  })

  it('migrates legacy stored theme ids cleanly to unit00', () => {
    window.localStorage.setItem('coco:theme-preset-light', 'sakura')
    window.localStorage.setItem('coco:theme-preset-dark', 'default')
    expect(readStoredCocoThemePreset('light')).toBe('unit00')
    expect(readStoredCocoThemePreset('dark')).toBe('unit00')
  })

  it('applies full-app UI tokens (primary, sidebar, tab-bar, chat, editor) for light and dark modes', () => {
    writeStoredCocoThemePreset('light', 'rhine')
    writeStoredCocoThemePreset('dark', 'prism')

    applyActiveCocoThemePreset()
    const style = fakeDoc.documentElement.style
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('rhine')
    expect(style.getPropertyValue('--primary')).toBe('#e86a24')
    expect(style.getPropertyValue('--sidebar')).toBeTruthy()
    expect(style.getPropertyValue('--tab-bar')).toBeTruthy()
    expect(style.getPropertyValue('--tab-active-indicator')).toBeTruthy()
    expect(style.getPropertyValue('--editor-surface')).toBeTruthy()
    expect(style.getPropertyValue('--chat-user-message')).toBeTruthy()
    expect(style.getPropertyValue('--text-link')).toBeTruthy()

    fakeDoc.documentElement.classList.toggle('dark', true)
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('prism')
    expect(style.getPropertyValue('--primary')).toBe('#60a5fa')
  })

  it('persists v2 fx settings (bootStyle, bootExitFx, backdropPattern, resumeFx, sliders) with safe clamping', () => {
    const saved = writeCocoThemeFxSettings({
      bootStyle: 'terminal',
      bootExitFx: 'iris',
      backdropPattern: 'horizon',
      resumeFx: 'scan',
      artworkOpacity: 99,
      artworkBlur: -5,
      contentScrim: 120
    })
    expect(saved.bootStyle).toBe('terminal')
    expect(saved.bootExitFx).toBe('iris')
    expect(saved.backdropPattern).toBe('horizon')
    expect(saved.resumeFx).toBe('scan')
    expect(saved.artworkOpacity).toBeLessThanOrEqual(45)
    expect(saved.artworkBlur).toBeGreaterThanOrEqual(0)
    expect(saved.contentScrim).toBeLessThanOrEqual(85)

    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoPattern).toBe('horizon')
    expect(fakeDoc.documentElement.style.getPropertyValue('--coco-artwork-opacity')).toBe('0.45')
    expect(fakeDoc.documentElement.style.getPropertyValue('--coco-artwork-blur')).toBe('0px')
  })

  it('isolates custom assets per theme and evaluates boot sequence modes', () => {
    writeCocoThemeCustomAssets('rhine', { artworkDataUrl: 'data:image/png;base64,rhine-art' })
    writeCocoThemeCustomAssets('miku', { audioDataUrl: 'data:audio/wav;base64,miku-voice' })

    expect(readCocoThemeCustomAssets('rhine').artworkDataUrl).toBe(
      'data:image/png;base64,rhine-art'
    )
    expect(readCocoThemeCustomAssets('miku').audioDataUrl).toBe('data:audio/wav;base64,miku-voice')
    clearCocoThemeCustomAssets('rhine')
    expect(readCocoThemeCustomAssets('rhine')).toEqual({})

    writeCocoBootMode('first-run')
    expect(readCocoBootMode()).toBe('first-run')
    expect(shouldRunCocoBootSequence('first-run', false)).toBe(true)
    markCocoBootSequencePlayed('rhine')
    expect(shouldRunCocoBootSequence('first-run', true)).toBe(false)
    expect(readCocoThemeFxSettings().bootStyle).toBe('sync')
  })
})
