import type { CSSProperties } from 'react'
import {
  COCO_THEME_PRESETS,
  type CocoThemeAppearance,
  type CocoThemePaletteColors
} from './coco-theme-preset-data'

export {
  COCO_THEME_PRESETS,
  type CocoThemeAppearance,
  type CocoThemePaletteColors,
  type CocoThemePreset
} from './coco-theme-preset-data'

export const COCO_THEME_STORAGE_KEYS = {
  light: 'coco:theme-preset-light',
  dark: 'coco:theme-preset-dark'
} as const

export const COCO_THEME_CHANGED_EVENT = 'coco:theme-preset-changed'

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

export function readStoredCocoThemePreset(mode: CocoThemeAppearance): string {
  try {
    const stored = window.localStorage.getItem(COCO_THEME_STORAGE_KEYS[mode])
    if (stored && COCO_THEME_PRESETS.some((preset) => preset.id === stored)) {
      return stored
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  return 'default'
}

export function writeStoredCocoThemePreset(mode: CocoThemeAppearance, presetId: string): void {
  try {
    if (presetId === 'default') {
      window.localStorage.removeItem(COCO_THEME_STORAGE_KEYS[mode])
    } else {
      window.localStorage.setItem(COCO_THEME_STORAGE_KEYS[mode], presetId)
    }
  } catch {
    // Ignore storage access errors.
  }
  applyActiveCocoThemePreset()
  window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
}

const MANAGED_CSS_VARS = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--border',
  '--input',
  '--ring',
  '--worktree-sidebar',
  '--worktree-sidebar-foreground',
  '--worktree-sidebar-accent',
  '--worktree-sidebar-accent-foreground',
  '--worktree-sidebar-border',
  '--worktree-sidebar-divider',
  '--worktree-sidebar-ring'
] as const

export function applyActiveCocoThemePreset(): void {
  if (typeof document === 'undefined') {
    return
  }
  const root = document.documentElement
  const mode: CocoThemeAppearance = root.classList.contains('dark') ? 'dark' : 'light'
  const presetId = readStoredCocoThemePreset(mode)
  const preset = COCO_THEME_PRESETS.find((item) => item.id === presetId)

  if (!preset || preset.id === 'default') {
    for (const cssVar of MANAGED_CSS_VARS) {
      root.style.removeProperty(cssVar)
    }
    return
  }

  const colors = preset.previews[mode]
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
