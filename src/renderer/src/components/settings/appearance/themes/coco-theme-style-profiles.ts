import unit00Backdrop from '../../../../assets/coco-themes/unit00.webp'
import rhineBackdrop from '../../../../assets/coco-themes/rhine.webp'
import unit01Backdrop from '../../../../assets/coco-themes/unit01.webp'
import lucyBackdrop from '../../../../assets/coco-themes/lucy.webp'
import mikuBackdrop from '../../../../assets/coco-themes/miku.webp'
import raidenBackdrop from '../../../../assets/coco-themes/raiden.webp'
import type { CocoThemeId, CocoThemeStyleProfile } from './coco-theme-types'

export const COCO_THEME_STYLE_PROFILES: Readonly<Record<CocoThemeId, CocoThemeStyleProfile>> = {
  unit00: {
    radius: '0.2rem',
    surfaceStyle: 'rei-clean',
    chromeStyle: 'rei-brackets',
    fontTone: 'precision',
    displayFont: "'JetBrains Mono', 'Cascadia Mono', ui-monospace, monospace",
    interactiveBootKind: 'sync-slider',
    statusBadge: 'UNIT-00 // PROTO',
    defaultBootStyle: 'sync',
    defaultExitFx: 'doors',
    defaultResumeFx: 'scan',
    backdropUrl: unit00Backdrop,
    sfxBaseHz: 660,
    sfxWave: 'sine'
  },
  rhine: {
    radius: '0.35rem',
    surfaceStyle: 'rhine-archive',
    chromeStyle: 'rhine-index',
    fontTone: 'archive-clean',
    displayFont: "'JetBrains Mono', 'Cascadia Mono', ui-monospace, monospace",
    interactiveBootKind: 'rhine-clearance',
    statusBadge: 'RHINE // LV.3',
    defaultBootStyle: 'terminal',
    defaultExitFx: 'doors',
    defaultResumeFx: 'scan',
    backdropUrl: rhineBackdrop,
    sfxBaseHz: 554.37,
    sfxWave: 'sine'
  },
  unit01: {
    radius: '0rem',
    surfaceStyle: 'nerv-magi',
    chromeStyle: 'nerv-hazard',
    fontTone: 'tactical-bold',
    displayFont: "'Bahnschrift', 'DIN Alternate', 'Segoe UI', sans-serif",
    interactiveBootKind: 'magi-vote',
    statusBadge: 'NERV // MAGI-01',
    defaultBootStyle: 'sync',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'glitch',
    backdropUrl: unit01Backdrop,
    sfxBaseHz: 330,
    sfxWave: 'sawtooth'
  },
  lucy: {
    radius: '0.125rem',
    surfaceStyle: 'cyber-chamfer',
    chromeStyle: 'cyber-neon',
    fontTone: 'cyber-mono',
    displayFont: "'Cascadia Code', 'JetBrains Mono', ui-monospace, monospace",
    interactiveBootKind: 'cyber-breach',
    statusBadge: 'NC-77 // NET',
    defaultBootStyle: 'terminal',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'glitch',
    backdropUrl: lucyBackdrop,
    sfxBaseHz: 440,
    sfxWave: 'triangle'
  },
  miku: {
    radius: '0.875rem',
    surfaceStyle: 'miku-glass',
    chromeStyle: 'miku-stage',
    fontTone: 'modern-round',
    displayFont: "'Segoe UI Variable', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    interactiveBootKind: 'miku-synth',
    statusBadge: 'MIKU // 39Hz',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'iris',
    backdropUrl: mikuBackdrop,
    sfxBaseHz: 880,
    sfxWave: 'triangle'
  },
  raiden: {
    radius: '0.3rem',
    surfaceStyle: 'inazuma-lacquer',
    chromeStyle: 'inazuma-gold',
    fontTone: 'serif-regal',
    displayFont: "'Georgia', 'KaiTi', 'Songti SC', serif",
    interactiveBootKind: 'raiden-tomoe',
    statusBadge: 'INAZUMA // 永恒',
    defaultBootStyle: 'sync',
    defaultExitFx: 'decode',
    defaultResumeFx: 'scan',
    backdropUrl: raidenBackdrop,
    sfxBaseHz: 493.88,
    sfxWave: 'triangle'
  }
}
