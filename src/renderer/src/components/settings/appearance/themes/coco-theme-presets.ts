import { applyCocoThemeTokensToDocument, migrateLegacyGlassBlur } from './coco-theme-dom-apply'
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
  matchDesktopVideoToThemeId
} from './coco-theme-preset-data'
export type * from './coco-theme-types'

export const COCO_THEME_STORAGE_KEYS = {
  active: 'coco:theme-active-id',
  legacyLight: 'coco:theme-preset-light',
  legacyDark: 'coco:theme-preset-dark',
  fx: 'coco:theme-fx-settings',
  bootMode: 'coco:theme-boot-mode',
  bootPlayedPrefix: 'coco:theme-boot-played:',
  bootSessionPlayed: 'coco:theme-boot-session-played',
  customAssetsPrefix: 'coco:theme-custom-assets:'
} as const

export const COCO_THEME_CHANGED_EVENT = 'coco:theme-preset-changed'
export const COCO_BOOT_REPLAY_EVENT = 'coco:theme-boot-replay'
export const COCO_BOOT_ACTIVE_EVENT = 'coco:theme-boot-active'

const DEFAULT_FX_SETTINGS: CocoThemeFxSettings = {
  showArtwork: true,
  showMechaChrome: true,
  bgmEnabled: true,
  voiceEnabled: true,
  uiSfxEnabled: true,
  clickSparkEnabled: true,
  auroraRainEnabled: false,
  singleVideoDualUse: true,
  bootStyle: 'sync',
  bootExitFx: 'iris',
  backdropPattern: 'plain',
  resumeFx: 'off',
  artworkOpacity: 100,
  artworkBlur: 0,
  glassBlur: 2
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && !Number.isNaN(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback
}

function readJsonRecord(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? Object.fromEntries(Object.entries(parsed))
      : null
  } catch {
    return null
  }
}

function normalizeFxSettings(rec: Record<string, unknown>): CocoThemeFxSettings {
  const bootStyle: CocoBootStyle = rec.bootStyle === 'terminal' ? 'terminal' : 'sync'
  const bootExitFx: CocoBootExitFx =
    rec.bootExitFx === 'decode' || rec.bootExitFx === 'glitch' || rec.bootExitFx === 'doors'
      ? rec.bootExitFx
      : 'iris'
  const backdropPattern: CocoBackdropPattern =
    rec.backdropPattern === 'diagonal' ||
    rec.backdropPattern === 'horizon' ||
    rec.backdropPattern === 'grid'
      ? rec.backdropPattern
      : 'plain'
  const resumeFx: CocoResumeFx =
    rec.resumeFx === 'iris' || rec.resumeFx === 'glitch' || rec.resumeFx === 'scan'
      ? rec.resumeFx
      : 'off'
  return {
    showArtwork: typeof rec.showArtwork === 'boolean' ? rec.showArtwork : true,
    showMechaChrome: typeof rec.showMechaChrome === 'boolean' ? rec.showMechaChrome : true,
    bgmEnabled: typeof rec.bgmEnabled === 'boolean' ? rec.bgmEnabled : true,
    voiceEnabled: typeof rec.voiceEnabled === 'boolean' ? rec.voiceEnabled : true,
    uiSfxEnabled: typeof rec.uiSfxEnabled === 'boolean' ? rec.uiSfxEnabled : true,
    clickSparkEnabled: typeof rec.clickSparkEnabled === 'boolean' ? rec.clickSparkEnabled : true,
    auroraRainEnabled: typeof rec.auroraRainEnabled === 'boolean' ? rec.auroraRainEnabled : false,
    singleVideoDualUse: typeof rec.singleVideoDualUse === 'boolean' ? rec.singleVideoDualUse : true,
    bootStyle,
    bootExitFx,
    backdropPattern,
    resumeFx,
    artworkOpacity: clampNumber(rec.artworkOpacity, DEFAULT_FX_SETTINGS.artworkOpacity, 0, 100),
    artworkBlur: clampNumber(rec.artworkBlur, DEFAULT_FX_SETTINGS.artworkBlur, 0, 12),
    glassBlur: clampNumber(rec.glassBlur, DEFAULT_FX_SETTINGS.glassBlur, 0, 28)
  }
}

export function findCocoThemePreset(id: string | null | undefined): CocoThemePreset {
  const matched = COCO_THEME_PRESETS.find((preset) => preset.id === id)
  return matched ?? COCO_THEME_PRESETS[0]
}

const LEGACY_THEME_MAP: Readonly<Record<string, CocoThemeId>> = {
  asuka: 'whale-fantasy',
  unit01: 'whale-fantasy',
  unit02: 'whale-fantasy',
  rhine: 'whale-fantasy',
  miku: 'whale-senren',
  isekai: 'silver-glass',
  unit00: 'silver-glass',
  lucy: 'cyber-neon',
  madoka: 'rainy-night',
  raiden: 'shorekeeper',
  sora: 'xinghai-heart'
}

export function readStoredCocoThemeId(): CocoThemeId {
  try {
    const stored =
      window.localStorage.getItem(COCO_THEME_STORAGE_KEYS.active) ??
      window.localStorage.getItem(COCO_THEME_STORAGE_KEYS.legacyDark) ??
      window.localStorage.getItem(COCO_THEME_STORAGE_KEYS.legacyLight)
    if (stored && stored in LEGACY_THEME_MAP) {
      return LEGACY_THEME_MAP[stored]
    }
    const matched = COCO_THEME_PRESETS.find((preset) => preset.id === stored)
    if (matched) {
      return matched.id
    }
  } catch {
    // Ignore storage access errors.
  }
  return DEFAULT_COCO_THEME_ID
}

export function writeStoredCocoThemeId(presetId: CocoThemeId): void {
  const validPreset = findCocoThemePreset(presetId)
  try {
    window.localStorage.setItem(COCO_THEME_STORAGE_KEYS.active, validPreset.id)
  } catch {
    // Ignore storage access errors.
  }
  applyActiveCocoThemePreset()
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
}

export function getActiveCocoThemePreset(): CocoThemePreset {
  return findCocoThemePreset(readStoredCocoThemeId())
}

export function getActiveCocoThemeMode(): CocoThemeAppearance {
  return getActiveCocoThemePreset().lockedMode
}

export function readCocoThemeFxSettings(): CocoThemeFxSettings {
  try {
    const raw = window.localStorage.getItem(COCO_THEME_STORAGE_KEYS.fx)
    const rec = raw ? readJsonRecord(raw) : null
    if (rec) {
      return migrateLegacyGlassBlur(normalizeFxSettings(rec))
    }
  } catch {
    // Fallback to defaults.
  }
  return DEFAULT_FX_SETTINGS
}

export function writeCocoThemeFxSettings(patch: Partial<CocoThemeFxSettings>): void {
  const next: CocoThemeFxSettings = {
    ...readCocoThemeFxSettings(),
    ...patch
  }
  try {
    window.localStorage.setItem(COCO_THEME_STORAGE_KEYS.fx, JSON.stringify(next))
  } catch {
    // Ignore storage quota errors.
  }
  applyActiveCocoThemePreset()
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
}

export function readCocoBootMode(): CocoBootMode {
  try {
    const raw = window.localStorage.getItem(COCO_THEME_STORAGE_KEYS.bootMode)
    if (raw === 'always' || raw === 'first-run' || raw === 'off') {
      return raw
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

export function hasCocoBootPlayedInCurrentSession(): boolean {
  try {
    return window.sessionStorage.getItem(COCO_THEME_STORAGE_KEYS.bootSessionPlayed) === '1'
  } catch {
    return false
  }
}

export function markCocoBootSequencePlayed(themeId: CocoThemeId): void {
  try {
    window.localStorage.setItem(`${COCO_THEME_STORAGE_KEYS.bootPlayedPrefix}${themeId}`, '1')
    window.sessionStorage.setItem(COCO_THEME_STORAGE_KEYS.bootSessionPlayed, '1')
  } catch {
    // Ignore storage errors.
  }
}

export function shouldRunCocoBootSequence(
  mode: CocoBootMode,
  alreadyPlayed: boolean,
  sessionPlayed = false
): boolean {
  if (mode === 'off') {
    return false
  }
  if (mode === 'always') {
    return !sessionPlayed
  }
  return !alreadyPlayed
}

export function readCocoThemeCustomAssets(themeId: CocoThemeId): CocoThemeCustomAssets {
  try {
    const raw = window.localStorage.getItem(
      `${COCO_THEME_STORAGE_KEYS.customAssetsPrefix}${themeId}`
    )
    const rec = raw ? readJsonRecord(raw) : null
    if (!rec) {
      return {}
    }
    return {
      artworkDataUrl: typeof rec.artworkDataUrl === 'string' ? rec.artworkDataUrl : undefined,
      avatarDataUrl: typeof rec.avatarDataUrl === 'string' ? rec.avatarDataUrl : undefined,
      audioDataUrl: typeof rec.audioDataUrl === 'string' ? rec.audioDataUrl : undefined
    }
  } catch {
    return {}
  }
}

export function writeCocoThemeCustomAssets(
  themeId: CocoThemeId,
  patch: Partial<CocoThemeCustomAssets>
): void {
  const next: CocoThemeCustomAssets = {
    ...readCocoThemeCustomAssets(themeId),
    ...patch
  }
  try {
    window.localStorage.setItem(
      `${COCO_THEME_STORAGE_KEYS.customAssetsPrefix}${themeId}`,
      JSON.stringify(next)
    )
  } catch {
    // Ignore storage quota errors.
  }
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
}

export function clearCocoThemeCustomAssets(themeId: CocoThemeId): void {
  try {
    window.localStorage.removeItem(`${COCO_THEME_STORAGE_KEYS.customAssetsPrefix}${themeId}`)
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
}

export function requestCocoBootReplay(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COCO_BOOT_REPLAY_EVENT))
  }
}

export function notifyCocoBootActive(active: boolean): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COCO_BOOT_ACTIVE_EVENT, { detail: { active } }))
  }
}

export function applyActiveCocoThemePreset(): void {
  const preset = getActiveCocoThemePreset()
  const fx = readCocoThemeFxSettings()
  applyCocoThemeTokensToDocument(preset, fx)
}

let themeObserverAttached = false

export function ensureCocoThemePresetSync(): void {
  applyActiveCocoThemePreset()
  if (
    themeObserverAttached ||
    typeof document === 'undefined' ||
    typeof MutationObserver === 'undefined'
  ) {
    return
  }
  themeObserverAttached = true
  const syncVisibility = (): void => {
    document.documentElement.dataset.cocoPaused = document.hidden ? 'true' : 'false'
  }
  syncVisibility()
  document.addEventListener('visibilitychange', syncVisibility)
}
