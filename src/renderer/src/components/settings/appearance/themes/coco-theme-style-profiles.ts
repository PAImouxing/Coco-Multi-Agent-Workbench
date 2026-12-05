import asukaBackdrop from '../../../../assets/coco-themes/asuka.webp'
import asukaVideo from '../../../../assets/coco-themes/videos/asuka.mp4'
import asukaLineart from '../../../../assets/coco-themes/asuka-lineart.webp'
import asukaAvatar from '../../../../assets/coco-themes/asuka-avatar.webp'
import mikuBackdrop from '../../../../assets/coco-themes/miku.webp'
import mikuVideo from '../../../../assets/coco-themes/videos/miku.mp4'
import mikuLineart from '../../../../assets/coco-themes/miku-lineart.webp'
import mikuAvatar from '../../../../assets/coco-themes/miku-avatar.webp'
import isekaiBackdrop from '../../../../assets/coco-themes/unit00.webp'
import isekaiVideo from '../../../../assets/coco-themes/videos/isekai.mp4'
import isekaiLineart from '../../../../assets/coco-themes/rei-lineart.webp'
import isekaiAvatar from '../../../../assets/coco-themes/rei-avatar.webp'
import lucyBackdrop from '../../../../assets/coco-themes/lucy.webp'
import lucyVideo from '../../../../assets/coco-themes/videos/lucy.mp4'
import lucyLineart from '../../../../assets/coco-themes/lucy-lineart.webp'
import lucyAvatar from '../../../../assets/coco-themes/lucy-avatar.webp'
import madokaBackdrop from '../../../../assets/coco-themes/raiden.webp'
import madokaVideo from '../../../../assets/coco-themes/videos/madoka.mp4'
import madokaLineart from '../../../../assets/coco-themes/raiden-lineart.webp'
import madokaAvatar from '../../../../assets/coco-themes/raiden-avatar.webp'
import soraBackdrop from '../../../../assets/coco-themes/rhine.webp'
import soraVideo from '../../../../assets/coco-themes/videos/sora.mp4'
import soraLineart from '../../../../assets/coco-themes/rhine-lineart.webp'
import soraAvatar from '../../../../assets/coco-themes/rhine-avatar.webp'
import type { CocoThemeId, CocoThemeStyleProfile } from './coco-theme-types'

export const COCO_THEME_STYLE_PROFILES: Readonly<Record<CocoThemeId, CocoThemeStyleProfile>> = {
  asuka: {
    radius: '0.625rem',
    surfaceStyle: 'asuka-paper',
    chromeStyle: 'asuka-editorial',
    fontTone: 'editorial-clean',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'asuka-beast',
    statusBadge: 'ASUKA · 02',
    defaultBootStyle: 'sync',
    defaultExitFx: 'doors',
    defaultResumeFx: 'scan',
    backdropUrl: asukaBackdrop,
    defaultVideoUrl: asukaVideo,
    lineartUrl: asukaLineart,
    avatarUrl: asukaAvatar,
    sparkColor: '#d97706',
    sparkSecondary: '#e11d48',
    tactileBaseHz: 510
  },
  miku: {
    radius: '0.875rem',
    surfaceStyle: 'miku-sky',
    chromeStyle: 'miku-stage',
    fontTone: 'modern-round',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'miku-synth',
    statusBadge: 'MIKU · 虚与实',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'iris',
    backdropUrl: mikuBackdrop,
    defaultVideoUrl: mikuVideo,
    lineartUrl: mikuLineart,
    avatarUrl: mikuAvatar,
    sparkColor: '#0d9488',
    sparkSecondary: '#0284c7',
    tactileBaseHz: 720
  },
  isekai: {
    radius: '0.75rem',
    surfaceStyle: 'isekai-crystal',
    chromeStyle: 'isekai-minimal',
    fontTone: 'precision',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'isekai-crystal',
    statusBadge: 'ISEKAI · 冰晶',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'scan',
    backdropUrl: isekaiBackdrop,
    defaultVideoUrl: isekaiVideo,
    lineartUrl: isekaiLineart,
    avatarUrl: isekaiAvatar,
    sparkColor: '#0ea5e9',
    sparkSecondary: '#f97316',
    tactileBaseHz: 620
  },
  lucy: {
    radius: '0.5rem',
    surfaceStyle: 'lucy-neon',
    chromeStyle: 'lucy-midnight',
    fontTone: 'cyber-clean',
    displayFont: "'Geist', 'Cascadia Code', 'Segoe UI Variable', sans-serif",
    interactiveBootKind: 'cyber-breach',
    statusBadge: 'LUCY · NIGHT CITY',
    defaultBootStyle: 'terminal',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'glitch',
    backdropUrl: lucyBackdrop,
    defaultVideoUrl: lucyVideo,
    lineartUrl: lucyLineart,
    avatarUrl: lucyAvatar,
    sparkColor: '#38bdf8',
    sparkSecondary: '#f43f5e',
    tactileBaseHz: 430
  },
  madoka: {
    radius: '0.875rem',
    surfaceStyle: 'madoka-astral',
    chromeStyle: 'madoka-starlight',
    fontTone: 'serif-regal',
    displayFont: "'Geist', 'PingFang SC', 'Segoe UI Variable', sans-serif",
    interactiveBootKind: 'madoka-ribbon',
    statusBadge: 'MADOKA · 星穹',
    defaultBootStyle: 'sync',
    defaultExitFx: 'decode',
    defaultResumeFx: 'iris',
    backdropUrl: madokaBackdrop,
    defaultVideoUrl: madokaVideo,
    lineartUrl: madokaLineart,
    avatarUrl: madokaAvatar,
    sparkColor: '#f472b6',
    sparkSecondary: '#fbbf24',
    tactileBaseHz: 560
  },
  sora: {
    radius: '0.375rem',
    surfaceStyle: 'sora-ink',
    chromeStyle: 'sora-sharp',
    fontTone: 'tactical-clean',
    displayFont: "'Geist', 'Cascadia Code', 'Segoe UI Variable', sans-serif",
    interactiveBootKind: 'sora-awake',
    statusBadge: 'SORA · 觉醒',
    defaultBootStyle: 'terminal',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'scan',
    backdropUrl: soraBackdrop,
    defaultVideoUrl: soraVideo,
    lineartUrl: soraLineart,
    avatarUrl: soraAvatar,
    sparkColor: '#f4f4f5',
    sparkSecondary: '#a1a1aa',
    tactileBaseHz: 390
  }
}
