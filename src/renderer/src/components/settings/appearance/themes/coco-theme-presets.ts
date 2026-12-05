import type { CSSProperties } from 'react'
import {
  COCO_THEME_PRESETS,
  DEFAULT_COCO_THEME_ID,
  type CocoBootMode,
  type CocoThemeAppearance,
  type CocoThemeCustomAssets,
  type CocoThemeFxSettings,
  type CocoThemeId,
  type CocoThemePaletteColors,
  type CocoThemePreset
} from './coco-theme-preset-data'

export {
  COCO_THEME_PRESETS,
  DEFAULT_COCO_THEME_ID,
  type CocoBootCue,
  type CocoBootMode,
  type CocoSynthPreset,
  type CocoThemeAppearance,
  type CocoThemeBootConfig,
  type CocoThemeCustomAssets,
  type CocoThemeFxSettings,
  type CocoThemeId,
  type CocoThemePaletteColors,
  type CocoThemePreset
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
  voiceEnabled: true
}

const PREVIEW_SPECS = {
  light: {
    baseTarget: '#ffffff',
    baseWeight: 0.8,
    accent: { center: [0.72, 0.22], middleOffset: 0.28, middleOpacity: 0.72, endOffset: 0.58 },
    action: { center: [0.18, 0.82], startOpacity: 0.45, endOffset: 0.55 },
    scale: 1.1,
    blurAt56Px: 3
  },
  dark: {
    baseTarget: '#09090b',
    baseWeight: 0.8,
    accent: { center: [0.28, 0.78], middleOffset: 0.28, middleOpacity: 0.62, endOffset: 0.58 },
    action: { center: [0.82, 0.18], startOpacity: 0.45, endOffset: 0.55 },
    scale: 1.1,
    blurAt56Px: 3
  }
} as const

export function getCocoThemeCircleStyle(
  colors: CocoThemePaletteColors,
  mode: CocoThemeAppearance
): CSSProperties {
  const spec = PREVIEW_SPECS[mode]
  const modeBase = `color-mix(in oklab, ${colors.canvas} ${spec.baseWeight * 100}%, ${spec.baseTarget})`
  const accentPosition = `${spec.accent.center[0] * 100}% ${spec.accent.center[1] * 100}%`
  const actionPosition = `${spec.action.center[0] * 100}% ${spec.action.center[1] * 100}%`
  return {
    backgroundColor: modeBase,
    backgroundImage: [
      `radial-gradient(circle at ${accentPosition} in oklab, ${colors.accent} 0%, color-mix(in oklab, ${colors.accent} ${spec.accent.middleOpacity * 100}%, transparent) ${spec.accent.middleOffset * 100}%, transparent ${spec.accent.endOffset * 100}%)`,
      `radial-gradient(circle at ${actionPosition} in oklab, color-mix(in oklab, ${colors.messageAction} ${spec.action.startOpacity * 100}%, transparent) 0%, transparent ${spec.action.endOffset * 100}%)`
    ].join(', '),
    filter: `blur(${spec.blurAt56Px}px)`,
    transform: `scale(${spec.scale})`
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
    // Ignore storage access errors in restricted environments.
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

export function readCocoThemeFxSettings(): CocoThemeFxSettings {
  try {
    const raw = window.localStorage.getItem(COCO_THEME_STORAGE_KEYS.fx)
    const rec = raw ? readJsonRecord(raw) : null
    if (rec) {
      return {
        showArtwork: typeof rec.showArtwork === 'boolean' ? rec.showArtwork : true,
        showMechaChrome: typeof rec.showMechaChrome === 'boolean' ? rec.showMechaChrome : true,
        voiceEnabled: typeof rec.voiceEnabled === 'boolean' ? rec.voiceEnabled : true
      }
    }
  } catch {
    // Fallback to defaults on corrupted storage.
  }
  return DEFAULT_FX_SETTINGS
}

export function writeCocoThemeFxSettings(next: Partial<CocoThemeFxSettings>): CocoThemeFxSettings {
  const merged: CocoThemeFxSettings = { ...readCocoThemeFxSettings(), ...next }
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
    // Ignore quota errors cleanly.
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
  const root = document.documentElement
  const mode = getActiveCocoThemeMode()
  const preset = findCocoThemePreset(readStoredCocoThemePreset(mode))
  const fx = readCocoThemeFxSettings()
  const colors = preset.previews[mode]

  root.dataset.cocoTheme = preset.id
  root.dataset.cocoFx = fx.showMechaChrome ? 'on' : 'off'

  root.style.setProperty('--background', colors.canvas)
  root.style.setProperty('--foreground', colors.text)
  root.style.setProperty('--card', colors.surface)
  root.style.setProperty('--card-foreground', colors.text)
  root.style.setProperty('--popover', colors.surface)
  root.style.setProperty('--popover-foreground', colors.text)
  root.style.setProperty('--muted', colors.accentSurface)
  root.style.setProperty('--muted-foreground', colors.textMuted)
  root.style.setProperty('--accent', colors.accentSurface)
  root.style.setProperty('--accent-foreground', colors.text)
  root.style.setProperty('--border', colors.border)
  root.style.setProperty('--input', colors.input)
  root.style.setProperty('--ring', colors.focus)
  root.style.setProperty('--worktree-sidebar', colors.sidebar)
  root.style.setProperty('--worktree-sidebar-foreground', colors.text)
  root.style.setProperty('--worktree-sidebar-accent', colors.accentSurface)
  root.style.setProperty('--worktree-sidebar-accent-foreground', colors.text)
  root.style.setProperty('--worktree-sidebar-border', colors.border)
  root.style.setProperty('--worktree-sidebar-divider', colors.border)
  root.style.setProperty('--worktree-sidebar-ring', colors.focus)
  root.style.setProperty('--coco-theme-accent', colors.accent)
  root.style.setProperty('--coco-theme-action', colors.messageAction)
  root.style.setProperty('--coco-sidebar-gradient', colors.sidebarGradient)
  root.style.setProperty('--coco-stripe-color', colors.stripeColor)
  root.style.setProperty('--coco-scan-glow', colors.scanGlow)
}

let themeSyncInstalled = false

export function ensureCocoThemePresetSync(): void {
  if (themeSyncInstalled || typeof window === 'undefined' || typeof document === 'undefined') {
    return
  }
  themeSyncInstalled = true
  applyActiveCocoThemePreset()
  window.addEventListener(COCO_THEME_CHANGED_EVENT, applyActiveCocoThemePreset)
  const observer = new MutationObserver(() => {
    applyActiveCocoThemePreset()
  })
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  })
}
