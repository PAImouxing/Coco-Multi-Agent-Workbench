import { applyCocoThemeTokensToDocument } from './coco-theme-dom-apply'
import {
  COCO_THEME_PRESETS,
  DEFAULT_COCO_THEME_ID,
  type CocoBackdropPattern,
  type CocoBootExitFx,
  type CocoBootMode,
  type CocoBootStyle,
  type CocoResumeFx,
  type CocoThemeAppearance,
  type CocoThemeCustomAssets,
  type CocoThemeFxSettings,
  type CocoThemeId,
  type CocoThemePreset
} from './coco-theme-preset-data'

export {
  COCO_THEME_PRESETS,
  DEFAULT_COCO_THEME_ID,
  type CocoBackdropPattern,
  type CocoBootCue,
  type CocoBootExitFx,
  type CocoBootMode,
  type CocoBootStyle,
  type CocoChromeStyle,
  type CocoFontTone,
  type CocoResumeFx,
  type CocoSurfaceStyle,
  type CocoSynthPreset,
  type CocoThemeAppearance,
  type CocoThemeBootConfig,
  type CocoThemeCustomAssets,
  type CocoThemeFxSettings,
  type CocoThemeId,
  type CocoThemePaletteColors,
  type CocoThemePreset,
  type CocoThemeStyleProfile,
  type CocoUiSfxKind
} from './coco-theme-preset-data'

export const COCO_THEME_STORAGE_KEYS = {
  light: 'coco:theme-preset-light',
  dark: 'coco:theme-preset-dark',
  fx: 'coco:theme-fx-settings',
  bootMode: 'coco:theme-boot-mode',
  bootPlayedPrefix: 'coco:theme-boot-played:',
  customAssetsPrefix: 'coco:theme-custom-assets:'
} as const

export const COCO_THEME_CHANGED_EVENT = 'coco:theme-preset-changed'
export const COCO_BOOT_REPLAY_EVENT = 'coco:theme-boot-replay'

const DEFAULT_FX_SETTINGS: CocoThemeFxSettings = {
  showArtwork: true,
  showMechaChrome: true,
  voiceEnabled: true,
  uiSfxEnabled: true,
  bootStyle: 'sync',
  bootExitFx: 'doors',
  backdropPattern: 'grid',
  resumeFx: 'scan',
  artworkOpacity: 24,
  artworkBlur: 0,
  contentScrim: 18
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback
  }
  return Math.min(max, Math.max(min, Math.round(value)))
}

function readJsonRecord(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.fromEntries(Object.entries(parsed))
    }
  } catch {
    // Ignore malformed JSON.
  }
  return null
}

function normalizeFxSettings(rec: Record<string, unknown>): CocoThemeFxSettings {
  const bootStyle: CocoBootStyle = rec.bootStyle === 'terminal' ? 'terminal' : 'sync'
  const bootExitFx: CocoBootExitFx =
    rec.bootExitFx === 'decode' || rec.bootExitFx === 'glitch' || rec.bootExitFx === 'iris'
      ? rec.bootExitFx
      : 'doors'
  const backdropPattern: CocoBackdropPattern =
    rec.backdropPattern === 'diagonal' ||
    rec.backdropPattern === 'horizon' ||
    rec.backdropPattern === 'plain'
      ? rec.backdropPattern
      : 'grid'
  const resumeFx: CocoResumeFx =
    rec.resumeFx === 'iris' || rec.resumeFx === 'glitch' || rec.resumeFx === 'off'
      ? rec.resumeFx
      : 'scan'
  return {
    showArtwork: typeof rec.showArtwork === 'boolean' ? rec.showArtwork : true,
    showMechaChrome: typeof rec.showMechaChrome === 'boolean' ? rec.showMechaChrome : true,
    voiceEnabled: typeof rec.voiceEnabled === 'boolean' ? rec.voiceEnabled : true,
    uiSfxEnabled: typeof rec.uiSfxEnabled === 'boolean' ? rec.uiSfxEnabled : true,
    bootStyle,
    bootExitFx,
    backdropPattern,
    resumeFx,
    artworkOpacity: clampNumber(rec.artworkOpacity, DEFAULT_FX_SETTINGS.artworkOpacity, 0, 45),
    artworkBlur: clampNumber(rec.artworkBlur, DEFAULT_FX_SETTINGS.artworkBlur, 0, 12),
    contentScrim: clampNumber(rec.contentScrim, DEFAULT_FX_SETTINGS.contentScrim, 0, 85)
  }
}

export function findCocoThemePreset(id: string | null | undefined): CocoThemePreset {
  const matched = COCO_THEME_PRESETS.find((preset) => preset.id === id)
  return matched ?? COCO_THEME_PRESETS[0]
}

export function readStoredCocoThemePreset(mode: CocoThemeAppearance): CocoThemeId {
  try {
    const stored = window.localStorage.getItem(COCO_THEME_STORAGE_KEYS[mode])
    const matched = COCO_THEME_PRESETS.find((preset) => preset.id === stored)
    if (matched) {
      return matched.id
    }
  } catch {
    // Ignore storage access errors.
  }
  return DEFAULT_COCO_THEME_ID
}

export function writeStoredCocoThemePreset(mode: CocoThemeAppearance, presetId: CocoThemeId): void {
  const validPreset = findCocoThemePreset(presetId)
  try {
    window.localStorage.setItem(COCO_THEME_STORAGE_KEYS[mode], validPreset.id)
  } catch {
    // Ignore storage access errors.
  }
  applyActiveCocoThemePreset()
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
}

export function getActiveCocoThemeMode(): CocoThemeAppearance {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark'
  }
  return 'light'
}

export function getActiveCocoThemePreset(): CocoThemePreset {
  return findCocoThemePreset(readStoredCocoThemePreset(getActiveCocoThemeMode()))
}

export function readCocoThemeFxSettings(): CocoThemeFxSettings {
  try {
    const raw = window.localStorage.getItem(COCO_THEME_STORAGE_KEYS.fx)
    const rec = raw ? readJsonRecord(raw) : null
    if (rec) {
      return normalizeFxSettings(rec)
    }
  } catch {
    // Fallback to defaults.
  }
  return DEFAULT_FX_SETTINGS
}

export function writeCocoThemeFxSettings(next: Partial<CocoThemeFxSettings>): CocoThemeFxSettings {
  const merged = normalizeFxSettings({ ...readCocoThemeFxSettings(), ...next })
  try {
    window.localStorage.setItem(COCO_THEME_STORAGE_KEYS.fx, JSON.stringify(merged))
  } catch {
    // Ignore storage errors.
  }
  applyActiveCocoThemePreset()
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
  return merged
}

export function readCocoBootMode(): CocoBootMode {
  try {
    const stored = window.localStorage.getItem(COCO_THEME_STORAGE_KEYS.bootMode)
    if (stored === 'always' || stored === 'first-run' || stored === 'off') {
      return stored
    }
  } catch {
    // Ignore storage errors.
  }
  return 'always'
}

export function writeCocoBootMode(mode: CocoBootMode): void {
  try {
    window.localStorage.setItem(COCO_THEME_STORAGE_KEYS.bootMode, mode)
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
}

export function hasCocoBootSequencePlayed(themeId: CocoThemeId): boolean {
  try {
    return (
      window.localStorage.getItem(`${COCO_THEME_STORAGE_KEYS.bootPlayedPrefix}${themeId}`) === '1'
    )
  } catch {
    return false
  }
}

export function markCocoBootSequencePlayed(themeId: CocoThemeId): void {
  try {
    window.localStorage.setItem(`${COCO_THEME_STORAGE_KEYS.bootPlayedPrefix}${themeId}`, '1')
  } catch {
    // Ignore storage errors.
  }
}

export function shouldRunCocoBootSequence(mode: CocoBootMode, alreadyPlayed: boolean): boolean {
  if (mode === 'off') {
    return false
  }
  if (mode === 'first-run') {
    return !alreadyPlayed
  }
  return true
}

export function requestCocoBootReplay(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COCO_BOOT_REPLAY_EVENT))
  }
}

export function readCocoThemeCustomAssets(themeId: CocoThemeId): CocoThemeCustomAssets {
  try {
    const raw = window.localStorage.getItem(
      `${COCO_THEME_STORAGE_KEYS.customAssetsPrefix}${themeId}`
    )
    const rec = raw ? readJsonRecord(raw) : null
    if (rec) {
      const out: { artworkDataUrl?: string; avatarDataUrl?: string; audioDataUrl?: string } = {}
      if (typeof rec.artworkDataUrl === 'string' && rec.artworkDataUrl.length > 0) {
        out.artworkDataUrl = rec.artworkDataUrl
      }
      if (typeof rec.avatarDataUrl === 'string' && rec.avatarDataUrl.length > 0) {
        out.avatarDataUrl = rec.avatarDataUrl
      }
      if (typeof rec.audioDataUrl === 'string' && rec.audioDataUrl.length > 0) {
        out.audioDataUrl = rec.audioDataUrl
      }
      return out
    }
  } catch {
    // Ignore parse errors.
  }
  return {}
}

export function writeCocoThemeCustomAssets(
  themeId: CocoThemeId,
  patch: Partial<CocoThemeCustomAssets>
): CocoThemeCustomAssets {
  const merged = { ...readCocoThemeCustomAssets(themeId), ...patch }
  try {
    window.localStorage.setItem(
      `${COCO_THEME_STORAGE_KEYS.customAssetsPrefix}${themeId}`,
      JSON.stringify(merged)
    )
  } catch {
    // Ignore quota errors.
  }
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
  return merged
}

export function clearCocoThemeCustomAssets(themeId: CocoThemeId): void {
  try {
    window.localStorage.removeItem(`${COCO_THEME_STORAGE_KEYS.customAssetsPrefix}${themeId}`)
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
}

export function applyActiveCocoThemePreset(): void {
  if (typeof document === 'undefined') {
    return
  }
  const mode = getActiveCocoThemeMode()
  const preset = findCocoThemePreset(readStoredCocoThemePreset(mode))
  const fx = readCocoThemeFxSettings()
  applyCocoThemeTokensToDocument(preset, mode, fx)
}

let themeSyncInstalled = false

export function ensureCocoThemePresetSync(): void {
  if (themeSyncInstalled || typeof window === 'undefined' || typeof document === 'undefined') {
    return
  }
  themeSyncInstalled = true
  applyActiveCocoThemePreset()
  window.addEventListener(COCO_THEME_CHANGED_EVENT, applyActiveCocoThemePreset)
  const syncPause = (): void => {
    document.documentElement.dataset.cocoPaused = document.hidden ? 'true' : 'false'
  }
  document.addEventListener('visibilitychange', syncPause)
  const observer = new MutationObserver(() => {
    applyActiveCocoThemePreset()
  })
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  })
}
