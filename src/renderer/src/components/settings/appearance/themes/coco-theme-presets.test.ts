import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  COCO_THEME_PRESETS,
  DEFAULT_COCO_THEME_ID,
  applyActiveCocoThemePreset,
  readCocoThemeFxSettings,
  readStoredCocoThemeId,
  writeCocoThemeFxSettings,
  writeStoredCocoThemeId
} from './coco-theme-presets'
import { playCocoTactileSfx } from './coco-tactile-sfx'

const EXPECTED_MODULE_A_THEMES = ['unit00', 'asuka', 'rhine', 'miku', 'lucy', 'raiden']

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

describe('coco EVA-02 Asuka 1:1 cinematic workbench & 3-act boot sequence', () => {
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

  it('ships 6 curated themes with EVA-02 Asuka cinematic lineart & avatar assets bundled', () => {
    expect(DEFAULT_COCO_THEME_ID).toBe('unit00')
    expect(COCO_THEME_PRESETS.map((item) => item.id)).toEqual(EXPECTED_MODULE_A_THEMES)

    const assetsDir = resolve(__dirname, '../../../../assets/coco-themes')
    const asukaLineart = resolve(assetsDir, 'asuka-lineart.webp')
    const asukaAvatar = resolve(assetsDir, 'asuka-avatar.webp')
    expect(existsSync(asukaLineart)).toBe(true)
    expect(statSync(asukaLineart).size).toBeGreaterThan(10 * 1024)
    expect(existsSync(asukaAvatar)).toBe(true)
    expect(statSync(asukaAvatar).size).toBeGreaterThan(4 * 1024)

    const asuka = COCO_THEME_PRESETS.find((item) => item.id === 'asuka')
    expect(asuka?.styleProfile.avatarUrl).toBeTruthy()
    expect(asuka?.styleProfile.lineartUrl).toBeTruthy()
  })

  it('defines 1:1 EVA-02 cinematic 3-act boot styles (hex warnings, outer hazard edge, golden sync ring)', () => {
    const css = readFileSync(resolve(__dirname, '../../../../assets/coco-mecha-theme.css'), 'utf8')
    expect(css).toContain('.coco-eva-hex')
    expect(css).toContain('.coco-eva-hazard-frame')
    expect(css).toContain('.coco-eva-sync-ring')
    expect(css).toContain('cubic-bezier(0.22, 1, 0.36, 1)')
    expect(css).toContain('.coco-click-spark')
    expect(css).toContain('data-coco-paused')
  })

  it('locks single-mode dark/light document state and migrates legacy unit01/unit02 to asuka', () => {
    window.localStorage.setItem('coco:theme-active-id', 'unit02')
    expect(readStoredCocoThemeId()).toBe('asuka')

    writeStoredCocoThemeId('asuka')
    applyActiveCocoThemePreset()
    expect(fakeDoc.documentElement.dataset.cocoTheme).toBe('asuka')
    expect(fakeDoc.documentElement.classList.contains('dark')).toBe(true)
  })

  it('persists clickSparkEnabled and uiSfxEnabled cleanly and safely runs ASMR tactile SFX', () => {
    expect(readCocoThemeFxSettings().clickSparkEnabled).toBe(true)
    expect(readCocoThemeFxSettings().uiSfxEnabled).toBe(true)
    writeCocoThemeFxSettings({ clickSparkEnabled: false, uiSfxEnabled: false })
    expect(readCocoThemeFxSettings().clickSparkEnabled).toBe(false)
    expect(readCocoThemeFxSettings().uiSfxEnabled).toBe(false)

    expect(() => playCocoTactileSfx('asuka', 'click')).not.toThrow()
    expect(() => playCocoTactileSfx('asuka', 'confirm')).not.toThrow()
  })
})
