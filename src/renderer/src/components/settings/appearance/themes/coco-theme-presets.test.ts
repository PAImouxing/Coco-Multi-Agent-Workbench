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
import { playCocoTactileSfx } from './coco-tactile-sfx'

const EXPECTED_THEMES = ['asuka', 'miku', 'isekai', 'lucy', 'madoka', 'sora']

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

describe('coco 6-theme video workbench presets, migration & boot session state', () => {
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

  it('locks 3 light + 3 dark curated themes and migrates legacy theme ids safely', () => {
    expect(DEFAULT_COCO_THEME_ID).toBe('asuka')
    expect(COCO_THEME_PRESETS.map((item) => item.id)).toEqual(EXPECTED_THEMES)
    expect(
      COCO_THEME_PRESETS.filter((item) => item.lockedMode === 'light').map((i) => i.id)
    ).toEqual(['asuka', 'miku', 'isekai'])
    expect(
      COCO_THEME_PRESETS.filter((item) => item.lockedMode === 'dark').map((i) => i.id)
    ).toEqual(['lucy', 'madoka', 'sora'])

    window.localStorage.setItem('coco:theme-active-id', 'unit00')
    expect(readStoredCocoThemeId()).toBe('isekai')
    window.localStorage.setItem('coco:theme-active-id', 'raiden')
    expect(readStoredCocoThemeId()).toBe('madoka')
    window.localStorage.setItem('coco:theme-active-id', 'rhine')
    expect(readStoredCocoThemeId()).toBe('asuka')

    writeStoredCocoThemeId('sora')
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('sora')
    expect(fakeDoc.documentElement.classList.contains('dark')).toBe(true)

    writeStoredCocoThemeId('isekai')
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.classList.contains('dark')).toBe(false)
  })

  it('auto-matches all 6 desktop MP4 filenames to their corresponding theme ids', () => {
    expect(matchDesktopVideoToThemeId('EVA 明日香·兰格雷.mp4')).toBe('asuka')
    expect(matchDesktopVideoToThemeId('【初音】虚与实.mp4')).toBe('miku')
    expect(matchDesktopVideoToThemeId('情绪-异世界.mp4')).toBe('isekai')
    expect(matchDesktopVideoToThemeId('露西(2).mp4')).toBe('lucy')
    expect(matchDesktopVideoToThemeId('魔法少女小圆 4K.mp4')).toBe('madoka')
    expect(matchDesktopVideoToThemeId('SORA觉醒-WALLHACK.mp4')).toBe('sora')
    expect(matchDesktopVideoToThemeId('unrelated-clip.mp4')).toBeNull()
  })

  it('defaults boot mode to always (once per app session) and persists glass/aurora settings', () => {
    expect(readCocoBootMode()).toBe('always')
    expect(shouldRunCocoBootSequence('always', true, false)).toBe(true)
    expect(shouldRunCocoBootSequence('always', true, true)).toBe(false)
    expect(shouldRunCocoBootSequence('first-run', false, false)).toBe(true)
    expect(shouldRunCocoBootSequence('first-run', true, false)).toBe(false)
    expect(shouldRunCocoBootSequence('off', false, false)).toBe(false)

    writeCocoThemeFxSettings({ auroraRainEnabled: false, glassBlur: 20, singleVideoDualUse: false })
    const fx = readCocoThemeFxSettings()
    expect(fx.auroraRainEnabled).toBe(false)
    expect(fx.glassBlur).toBe(20)
    expect(fx.singleVideoDualUse).toBe(false)
    expect(() => playCocoTactileSfx('sora', 'confirm')).not.toThrow()
  })
})
