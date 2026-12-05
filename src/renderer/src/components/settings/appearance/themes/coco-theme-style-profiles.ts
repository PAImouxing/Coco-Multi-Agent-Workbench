import unit00Backdrop from '../../../../assets/coco-themes/unit00.webp'
import mikuBackdrop from '../../../../assets/coco-themes/miku.webp'
import unit02Backdrop from '../../../../assets/coco-themes/unit02.webp'
import unit01Backdrop from '../../../../assets/coco-themes/unit01.webp'
import frierenBackdrop from '../../../../assets/coco-themes/frieren.webp'
import lucyBackdrop from '../../../../assets/coco-themes/lucy.webp'
import gojoBackdrop from '../../../../assets/coco-themes/gojo.webp'
import raidenBackdrop from '../../../../assets/coco-themes/raiden.webp'
import rhineBackdrop from '../../../../assets/coco-themes/rhine.webp'
import type { CocoThemeId, CocoThemeStyleProfile } from './coco-theme-types'

export const COCO_THEME_STYLE_PROFILES: Readonly<Record<CocoThemeId, CocoThemeStyleProfile>> = {
  unit00: {
    radius: '0.2rem',
    surfaceStyle: 'mecha',
    chromeStyle: 'nerv-hex',
    fontTone: 'precision',
    displayFont: "'JetBrains Mono', 'Cascadia Mono', ui-monospace, monospace",
    defaultBootStyle: 'sync',
    defaultExitFx: 'doors',
    defaultResumeFx: 'scan',
    backdropUrl: unit00Backdrop,
    sfxBaseHz: 660,
    sfxWave: 'sine'
  },
  miku: {
    radius: '0.85rem',
    surfaceStyle: 'glass-stage',
    chromeStyle: 'miku-eq',
    fontTone: 'modern-round',
    displayFont: "'Segoe UI Variable', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'iris',
    backdropUrl: mikuBackdrop,
    sfxBaseHz: 880,
    sfxWave: 'triangle'
  },
  unit02: {
    radius: '0.15rem',
    surfaceStyle: 'tactical',
    chromeStyle: 'nerv-alert',
    fontTone: 'tactical-bold',
    displayFont: "'DIN Alternate', 'Bahnschrift', 'Segoe UI', sans-serif",
    defaultBootStyle: 'sync',
    defaultExitFx: 'doors',
    defaultResumeFx: 'glitch',
    backdropUrl: unit02Backdrop,
    sfxBaseHz: 520,
    sfxWave: 'sawtooth'
  },
  unit01: {
    radius: '0.25rem',
    surfaceStyle: 'berserk',
    chromeStyle: 'eva-grid',
    fontTone: 'tactical-bold',
    displayFont: "'Bahnschrift', 'Segoe UI', sans-serif",
    defaultBootStyle: 'sync',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'glitch',
    backdropUrl: unit01Backdrop,
    sfxBaseHz: 330,
    sfxWave: 'sawtooth'
  },
  frieren: {
    radius: '0.95rem',
    surfaceStyle: 'arcane',
    chromeStyle: 'arcane-circle',
    fontTone: 'serif-arcane',
    displayFont: "'Georgia', 'Songti SC', 'SimSun', serif",
    defaultBootStyle: 'sync',
    defaultExitFx: 'decode',
    defaultResumeFx: 'iris',
    backdropUrl: frierenBackdrop,
    sfxBaseHz: 587.33,
    sfxWave: 'sine'
  },
  lucy: {
    radius: '0.125rem',
    surfaceStyle: 'cyber-chamfer',
    chromeStyle: 'cyber-scan',
    fontTone: 'cyber-mono',
    displayFont: "'Cascadia Code', 'JetBrains Mono', ui-monospace, monospace",
    defaultBootStyle: 'terminal',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'glitch',
    backdropUrl: lucyBackdrop,
    sfxBaseHz: 440,
    sfxWave: 'triangle'
  },
  gojo: {
    radius: '0.75rem',
    surfaceStyle: 'void-float',
    chromeStyle: 'void-rings',
    fontTone: 'void-clean',
    displayFont: "'Inter', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'iris',
    backdropUrl: gojoBackdrop,
    sfxBaseHz: 293.66,
    sfxWave: 'sine'
  },
  raiden: {
    radius: '0.3rem',
    surfaceStyle: 'lacquer',
    chromeStyle: 'inazuma-electro',
    fontTone: 'serif-regal',
    displayFont: "'Georgia', 'KaiTi', 'Songti SC', serif",
    defaultBootStyle: 'sync',
    defaultExitFx: 'decode',
    defaultResumeFx: 'scan',
    backdropUrl: raidenBackdrop,
    sfxBaseHz: 493.88,
    sfxWave: 'triangle'
  },
  rhine: {
    radius: '0.375rem',
    surfaceStyle: 'lab-archive',
    chromeStyle: 'rhine-archive',
    fontTone: 'precision',
    displayFont: "'JetBrains Mono', 'Cascadia Mono', ui-monospace, monospace",
    defaultBootStyle: 'terminal',
    defaultExitFx: 'doors',
    defaultResumeFx: 'scan',
    backdropUrl: rhineBackdrop,
    sfxBaseHz: 554.37,
    sfxWave: 'sine'
  }
}
