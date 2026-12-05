import { COCO_THEME_BOOT_CONFIGS } from './coco-theme-boot-data'
import { COCO_THEME_STYLE_PROFILES } from './coco-theme-style-profiles'
import type { CocoThemeId, CocoThemePreset } from './coco-theme-types'

export type {
  CocoBackdropPattern,
  CocoBootCue,
  CocoBootExitFx,
  CocoBootMode,
  CocoBootStyle,
  CocoChromeStyle,
  CocoFontTone,
  CocoInteractiveBootKind,
  CocoResumeFx,
  CocoSurfaceStyle,
  CocoSynthPreset,
  CocoTactileSfxKind,
  CocoThemeAppearance,
  CocoThemeBootConfig,
  CocoThemeCustomAssets,
  CocoThemeFxSettings,
  CocoThemeId,
  CocoThemePaletteColors,
  CocoThemePreset,
  CocoThemeStyleProfile
} from './coco-theme-types'

export const DEFAULT_COCO_THEME_ID: CocoThemeId = 'unit00'

export const COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'unit00',
    label: '绫波丽 · EVANGELION-00',
    subtitle: '清透冰蓝白 · 精细线稿 · 00圆环',
    codeName: '00',
    watermarkText: 'EVANGELION-00',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES.unit00,
    boot: COCO_THEME_BOOT_CONFIGS.unit00,
    palette: {
      canvas: '#eff6fa',
      surface: '#f7fbfd',
      sidebar: '#e6f0f7',
      sidebarGradient: 'linear-gradient(180deg, #e5f0f7 0%, #eff6fa 100%)',
      stripeColor: '#176b91',
      scanGlow: 'rgba(23, 107, 145, 0.22)',
      text: '#203849',
      textMuted: '#476173',
      border: '#cadde9',
      input: '#bcd3e2',
      focus: '#176b91',
      accent: '#176b91',
      accentSurface: '#dcecf5',
      messageAction: '#176b91'
    }
  },
  {
    id: 'asuka',
    label: '明日香 · EVANGELION-02',
    subtitle: '纯炭黑 · 猩红线稿 · 02装甲',
    codeName: '02',
    watermarkText: 'EVANGELION-02',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.asuka,
    boot: COCO_THEME_BOOT_CONFIGS.asuka,
    palette: {
      canvas: '#0d0f13',
      surface: '#14171c',
      sidebar: '#0a0c10',
      sidebarGradient: 'linear-gradient(180deg, #12141a 0%, #0a0c10 100%)',
      stripeColor: '#ff354d',
      scanGlow: 'rgba(255, 53, 77, 0.30)',
      text: '#fff1e7',
      textMuted: '#c6b7ac',
      border: '#2c1d22',
      input: '#3a242a',
      focus: '#ff354d',
      accent: '#ff354d',
      accentSurface: '#2a161c',
      messageAction: '#e5a24f'
    }
  },
  {
    id: 'rhine',
    label: '莱茵生命 · 暖纸',
    subtitle: '护眼暖纸白 · 科研极简',
    codeName: 'RL',
    watermarkText: 'RHINE LAB',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES.rhine,
    boot: COCO_THEME_BOOT_CONFIGS.rhine,
    palette: {
      canvas: '#f7f5f0',
      surface: '#ffffff',
      sidebar: '#f0ede6',
      sidebarGradient: 'linear-gradient(180deg, #ede9e0 0%, #f5f2ec 100%)',
      stripeColor: '#ea580c',
      scanGlow: 'rgba(234, 88, 12, 0.22)',
      text: '#1c1917',
      textMuted: '#57534e',
      border: '#e2ddd3',
      input: '#d6d0c4',
      focus: '#ea580c',
      accent: '#ea580c',
      accentSurface: '#f7ece3',
      messageAction: '#0d9488'
    }
  },
  {
    id: 'miku',
    label: '初音未来 · Miku 01',
    subtitle: '深海玻璃 · 葱绿微光',
    codeName: '39',
    watermarkText: 'MIKU 01',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.miku,
    boot: COCO_THEME_BOOT_CONFIGS.miku,
    palette: {
      canvas: '#081216',
      surface: '#0f1e24',
      sidebar: '#0b171c',
      sidebarGradient: 'linear-gradient(180deg, #0f232a 0%, #091419 100%)',
      stripeColor: '#39c5bb',
      scanGlow: 'rgba(57, 197, 187, 0.28)',
      text: '#f0fdfa',
      textMuted: '#89b8b5',
      border: '#1b363d',
      input: '#22454e',
      focus: '#39c5bb',
      accent: '#39c5bb',
      accentSurface: '#132e34',
      messageAction: '#f43f8e'
    }
  },
  {
    id: 'lucy',
    label: '露西 · 夜城微霓虹',
    subtitle: '极夜深紫 · 青粉柔光',
    codeName: '77',
    watermarkText: 'NIGHT CITY',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.lucy,
    boot: COCO_THEME_BOOT_CONFIGS.lucy,
    palette: {
      canvas: '#090710',
      surface: '#120e1e',
      sidebar: '#0d0a16',
      sidebarGradient: 'linear-gradient(180deg, #161026 0%, #0b0813 100%)',
      stripeColor: '#22d3ee',
      scanGlow: 'rgba(34, 211, 238, 0.26)',
      text: '#f8fafc',
      textMuted: '#9aa5be',
      border: '#251f3a',
      input: '#32294e',
      focus: '#22d3ee',
      accent: '#22d3ee',
      accentSurface: '#1b1631',
      messageAction: '#f43f8e'
    }
  },
  {
    id: 'raiden',
    label: '雷电将军 · 一心净土',
    subtitle: '墨紫漆器 · 御建细金',
    codeName: '⚡',
    watermarkText: 'INAZUMA',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.raiden,
    boot: COCO_THEME_BOOT_CONFIGS.raiden,
    palette: {
      canvas: '#0c0914',
      surface: '#161124',
      sidebar: '#100c1b',
      sidebarGradient: 'linear-gradient(180deg, #1c1330 0%, #0e0a18 100%)',
      stripeColor: '#c084fc',
      scanGlow: 'rgba(192, 132, 252, 0.26)',
      text: '#faf5ff',
      textMuted: '#b0a2c7',
      border: '#2d2246',
      input: '#3a2c59',
      focus: '#c084fc',
      accent: '#c084fc',
      accentSurface: '#23193b',
      messageAction: '#eab308'
    }
  }
]
