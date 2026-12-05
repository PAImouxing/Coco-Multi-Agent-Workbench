import unit00Backdrop from '../../../../assets/coco-themes/unit00.webp'
import reiLineart from '../../../../assets/coco-themes/rei-lineart.webp'
import reiAvatar from '../../../../assets/coco-themes/rei-avatar.webp'
import asukaBackdrop from '../../../../assets/coco-themes/asuka.webp'
import asukaLineart from '../../../../assets/coco-themes/asuka-lineart.webp'
import asukaAvatar from '../../../../assets/coco-themes/asuka-avatar.webp'
import rhineBackdrop from '../../../../assets/coco-themes/rhine.webp'
import rhineLineart from '../../../../assets/coco-themes/rhine-lineart.webp'
import rhineAvatar from '../../../../assets/coco-themes/rhine-avatar.webp'
import mikuBackdrop from '../../../../assets/coco-themes/miku.webp'
import mikuLineart from '../../../../assets/coco-themes/miku-lineart.webp'
import mikuAvatar from '../../../../assets/coco-themes/miku-avatar.webp'
import lucyBackdrop from '../../../../assets/coco-themes/lucy.webp'
import lucyLineart from '../../../../assets/coco-themes/lucy-lineart.webp'
import lucyAvatar from '../../../../assets/coco-themes/lucy-avatar.webp'
import raidenBackdrop from '../../../../assets/coco-themes/raiden.webp'
import raidenLineart from '../../../../assets/coco-themes/raiden-lineart.webp'
import raidenAvatar from '../../../../assets/coco-themes/raiden-avatar.webp'
import type { CocoThemeId, CocoThemeStyleProfile } from './coco-theme-types'

export const COCO_THEME_STYLE_PROFILES: Readonly<Record<CocoThemeId, CocoThemeStyleProfile>> = {
  unit00: {
    radius: '0.625rem',
    surfaceStyle: 'rei-glass',
    chromeStyle: 'rei-minimal',
    fontTone: 'precision',
    displayFont: "'Inter', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'sync-slider',
    statusBadge: 'UNIT-00 · REI',
    defaultBootStyle: 'sync',
    defaultExitFx: 'doors',
    defaultResumeFx: 'scan',
    backdropUrl: unit00Backdrop,
    lineartUrl: reiLineart,
    avatarUrl: reiAvatar,
    sparkColor: '#176b91',
    sparkSecondary: '#38bdf8',
    tactileBaseHz: 580
  },
  asuka: {
    radius: '0.5rem',
    surfaceStyle: 'asuka-obsidian',
    chromeStyle: 'asuka-tactical',
    fontTone: 'tactical-clean',
    displayFont: "'Inter', 'Segoe UI Variable', 'Microsoft YaHei UI', sans-serif",
    interactiveBootKind: 'asuka-beast',
    statusBadge: 'UNIT-02 · ASUKA',
    defaultBootStyle: 'sync',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'scan',
    backdropUrl: asukaBackdrop,
    lineartUrl: asukaLineart,
    avatarUrl: asukaAvatar,
    sparkColor: '#ff354d',
    sparkSecondary: '#e5a24f',
    tactileBaseHz: 460
  },
  rhine: {
    radius: '0.625rem',
    surfaceStyle: 'rhine-paper',
    chromeStyle: 'rhine-editorial',
    fontTone: 'editorial-clean',
    displayFont: "'Inter', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    interactiveBootKind: 'rhine-clearance',
    statusBadge: 'RHINE LAB · LV.3',
    defaultBootStyle: 'terminal',
    defaultExitFx: 'doors',
    defaultResumeFx: 'scan',
    backdropUrl: rhineBackdrop,
    lineartUrl: rhineLineart,
    avatarUrl: rhineAvatar,
    sparkColor: '#d95d24',
    sparkSecondary: '#0d9488',
    tactileBaseHz: 520
  },
  miku: {
    radius: '0.875rem',
    surfaceStyle: 'miku-glass',
    chromeStyle: 'miku-stage',
    fontTone: 'modern-round',
    displayFont: "'Segoe UI Variable', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    interactiveBootKind: 'miku-synth',
    statusBadge: 'MIKU 01 · 39Hz',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'iris',
    backdropUrl: mikuBackdrop,
    lineartUrl: mikuLineart,
    avatarUrl: mikuAvatar,
    sparkColor: '#39c5bb',
    sparkSecondary: '#f43f8e',
    tactileBaseHz: 740
  },
  lucy: {
    radius: '0.5rem',
    surfaceStyle: 'lucy-neon',
    chromeStyle: 'lucy-midnight',
    fontTone: 'cyber-clean',
    displayFont: "'Inter', 'Cascadia Code', 'Segoe UI Variable', sans-serif",
    interactiveBootKind: 'cyber-breach',
    statusBadge: 'NIGHT CITY · 77',
    defaultBootStyle: 'terminal',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'glitch',
    backdropUrl: lucyBackdrop,
    lineartUrl: lucyLineart,
    avatarUrl: lucyAvatar,
    sparkColor: '#22d3ee',
    sparkSecondary: '#f43f8e',
    tactileBaseHz: 420
  },
  raiden: {
    radius: '0.625rem',
    surfaceStyle: 'raiden-lacquer',
    chromeStyle: 'raiden-gold',
    fontTone: 'serif-regal',
    displayFont: "'Inter', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
    interactiveBootKind: 'raiden-tomoe',
    statusBadge: 'INAZUMA · 永恒',
    defaultBootStyle: 'sync',
    defaultExitFx: 'decode',
    defaultResumeFx: 'scan',
    backdropUrl: raidenBackdrop,
    lineartUrl: raidenLineart,
    avatarUrl: raidenAvatar,
    sparkColor: '#c084fc',
    sparkSecondary: '#eab308',
    tactileBaseHz: 495
  }
}
