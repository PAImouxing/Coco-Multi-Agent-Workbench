import type { CocoThemeFxSettings, CocoThemePreset } from './coco-theme-types'

export function applyCocoThemeTokensToDocument(
  preset: CocoThemePreset,
  fx: CocoThemeFxSettings
): void {
  if (typeof document === 'undefined') {
    return
  }
  const root = document.documentElement
  const colors = preset.palette
  const profile = preset.styleProfile
  const isDark = preset.lockedMode === 'dark'
  const primaryFg = isDark ? '#070a10' : '#ffffff'

  // Lock document dark/light class to the theme's signature mode so themes never clash with OS mode
  root.classList.toggle('dark', isDark)
  root.dataset.cocoTheme = preset.id
  root.dataset.cocoMode = preset.lockedMode
  root.dataset.cocoFx = fx.showMechaChrome ? 'on' : 'off'
  root.dataset.cocoPattern = fx.backdropPattern
  root.dataset.cocoChrome = profile.chromeStyle
  root.dataset.cocoSurface = profile.surfaceStyle
  root.dataset.cocoFont = profile.fontTone

  const tokenMap: Record<string, string> = {
    '--radius': profile.radius,
    '--coco-font-display': profile.displayFont,
    '--background': colors.canvas,
    '--editor-surface': colors.canvas,
    '--foreground': colors.text,
    '--card': colors.surface,
    '--card-foreground': colors.text,
    '--popover': colors.surface,
    '--popover-foreground': colors.text,
    '--primary': colors.accent,
    '--primary-foreground': primaryFg,
    '--secondary': colors.accentSurface,
    '--secondary-foreground': colors.text,
    '--muted': colors.accentSurface,
    '--muted-foreground': colors.textMuted,
    '--accent': colors.accentSurface,
    '--accent-foreground': colors.text,
    '--border': colors.border,
    '--floating-border': colors.border,
    '--menu-separator': colors.border,
    '--input': colors.input,
    '--ring': colors.focus,
    '--text-link': colors.focus,
    '--sidebar': colors.sidebar,
    '--sidebar-foreground': colors.text,
    '--sidebar-primary': colors.accent,
    '--sidebar-primary-foreground': primaryFg,
    '--sidebar-accent': colors.accentSurface,
    '--sidebar-accent-foreground': colors.text,
    '--sidebar-border': colors.border,
    '--sidebar-ring': colors.focus,
    '--worktree-sidebar': colors.sidebar,
    '--worktree-sidebar-foreground': colors.text,
    '--worktree-sidebar-accent': colors.accentSurface,
    '--worktree-sidebar-accent-foreground': colors.text,
    '--worktree-sidebar-active': colors.accentSurface,
    '--worktree-sidebar-active-border': colors.focus,
    '--worktree-sidebar-border': colors.border,
    '--worktree-sidebar-divider': colors.border,
    '--worktree-sidebar-section-divider': colors.border,
    '--worktree-sidebar-ring': colors.focus,
    '--tab-bar': colors.sidebar,
    '--tab-active': colors.surface,
    '--tab-active-foreground': colors.text,
    '--tab-active-indicator': colors.accent,
    '--tab-inactive': colors.sidebar,
    '--tab-inactive-foreground': colors.textMuted,
    '--chat-user-message': colors.accentSurface,
    '--chat-code-block': colors.surface,
    '--chat-inline-code': colors.accentSurface,
    '--coco-theme-accent': colors.accent,
    '--coco-theme-accent-2': colors.accentSecondary,
    '--coco-theme-action': colors.messageAction,
    '--coco-sidebar-gradient': colors.sidebarGradient,
    '--coco-stripe-color': colors.stripeColor,
    '--coco-scan-glow': colors.scanGlow,
    '--coco-artwork-opacity': String(fx.artworkOpacity / 100),
    '--coco-artwork-blur': `${fx.artworkBlur}px`,
    '--coco-glass-blur': `${fx.glassBlur}px`
  }

  for (const [key, value] of Object.entries(tokenMap)) {
    root.style.setProperty(key, value)
  }
}

export function migrateLegacyGlassBlur(fx: CocoThemeFxSettings): CocoThemeFxSettings {
  if (
    (fx.glassBlur !== 12 && fx.glassBlur !== 2) ||
    window.localStorage.getItem('coco.theme.glassBlurV3') === '1'
  ) {
    return fx
  }
  const next: CocoThemeFxSettings = { ...fx, glassBlur: 0 }
  window.localStorage.setItem('coco:theme-fx-settings', JSON.stringify(next))
  window.localStorage.setItem('coco.theme.glassBlurV3', '1')
  return next
}
