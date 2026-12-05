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
  'gojo'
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

describe('coco anime mecha theme presets', () => {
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

  it('replaces legacy presets with 9 character themes and complete boot/voice metadata', () => {
    expect(DEFAULT_COCO_THEME_ID).toBe('unit00')
    expect(COCO_THEME_PRESETS.map((item) => item.id)).toEqual(EXPECTED_THEME_IDS)
    for (const legacyId of ['default', 'sakura', 'grove', 'ocean', 'ember', 'iris']) {
      expect(COCO_THEME_PRESETS.some((item) => item.id === legacyId)).toBe(false)
    }

    for (const preset of COCO_THEME_PRESETS) {
      expect(preset.codeName.length).toBeGreaterThan(0)
      expect(preset.boot.cues).toHaveLength(6)
      expect(preset.boot.targetSyncLabel.length).toBeGreaterThan(0)
      expect(preset.boot.voice.pitch).toBeGreaterThan(0.5)
      expect(preset.boot.voice.rate).toBeGreaterThan(0.5)
      for (const cue of preset.boot.cues) {
        expect(cue.ja.length).toBeGreaterThan(0)
        expect(cue.zh.length).toBeGreaterThan(0)
      }
    }
  })

  it('migrates legacy or unknown stored theme ids cleanly to unit00', () => {
    window.localStorage.setItem('coco:theme-preset-light', 'sakura')
    window.localStorage.setItem('coco:theme-preset-dark', 'default')
    expect(readStoredCocoThemePreset('light')).toBe('unit00')
    expect(readStoredCocoThemePreset('dark')).toBe('unit00')
  })

  it('applies character CSS tokens and dataset attributes for light and dark modes', () => {
    writeStoredCocoThemePreset('light', 'miku')
    writeStoredCocoThemePreset('dark', 'gojo')

    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('miku')
    expect(fakeDoc.documentElement.dataset.cocoFx).toBe('on')
    expect(fakeDoc.documentElement.style.getPropertyValue('--coco-theme-accent')).toBe('#39c5bb')
    expect(fakeDoc.documentElement.style.getPropertyValue('--coco-sidebar-gradient')).toContain(
      'linear-gradient'
    )

    fakeDoc.documentElement.classList.toggle('dark', true)
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('gojo')
    expect(fakeDoc.documentElement.style.getPropertyValue('--coco-theme-accent')).toBe('#60a5fa')
  })

  it('isolates custom artwork, avatar, and audio assets per character theme', () => {
    writeCocoThemeCustomAssets('unit00', {
      artworkDataUrl: 'data:image/png;base64,rei-art',
      audioDataUrl: 'data:audio/wav;base64,rei-voice'
    })
    writeCocoThemeCustomAssets('miku', {
      artworkDataUrl: 'data:image/png;base64,miku-art',
      avatarDataUrl: 'data:image/png;base64,miku-avatar'
    })

    expect(readCocoThemeCustomAssets('unit00').artworkDataUrl).toBe('data:image/png;base64,rei-art')
    expect(readCocoThemeCustomAssets('unit00').audioDataUrl).toBe('data:audio/wav;base64,rei-voice')
    expect(readCocoThemeCustomAssets('miku').artworkDataUrl).toBe('data:image/png;base64,miku-art')
    expect(readCocoThemeCustomAssets('miku').avatarDataUrl).toBe(
      'data:image/png;base64,miku-avatar'
    )

    clearCocoThemeCustomAssets('unit00')
    expect(readCocoThemeCustomAssets('unit00')).toEqual({})
    expect(readCocoThemeCustomAssets('miku').artworkDataUrl).toBe('data:image/png;base64,miku-art')
  })

  it('persists fx settings and evaluates boot sequence modes accurately', () => {
    writeCocoThemeFxSettings({ showArtwork: false, showMechaChrome: false, voiceEnabled: false })
    expect(readCocoThemeFxSettings()).toEqual({
      showArtwork: false,
      showMechaChrome: false,
      voiceEnabled: false
    })
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoFx).toBe('off')

    writeCocoBootMode('off')
    expect(readCocoBootMode()).toBe('off')
    expect(shouldRunCocoBootSequence('off', false)).toBe(false)

    writeCocoBootMode('always')
    expect(shouldRunCocoBootSequence('always', true)).toBe(true)

    writeCocoBootMode('first-run')
    expect(shouldRunCocoBootSequence('first-run', false)).toBe(true)
    markCocoBootSequencePlayed('unit00')
    expect(shouldRunCocoBootSequence('first-run', true)).toBe(false)
  })
})
