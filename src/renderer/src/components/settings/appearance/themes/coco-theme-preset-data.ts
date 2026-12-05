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
  CocoThemeAppearance,
  CocoThemeBootConfig,
  CocoThemeCustomAssets,
  CocoThemeFxSettings,
  CocoThemeId,
  CocoThemePaletteColors,
  CocoThemePreset,
  CocoThemeStyleProfile,
  CocoUiSfxKind
} from './coco-theme-types'

export const DEFAULT_COCO_THEME_ID: CocoThemeId = 'unit00'

export const COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'unit00',
    label: '绫波丽 · 零号机',
    subtitle: '极简冷白 · 机能角标',
    codeName: '00',
    watermarkText: 'UNIT-00 PROTO',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES.unit00,
    boot: COCO_THEME_BOOT_CONFIGS.unit00,
    palette: {
      canvas: '#f4f9fd',
      surface: '#ffffff',
      sidebar: '#e5f1fb',
      sidebarGradient: 'linear-gradient(180deg, #dcecfb 0%, #ebf4fc 48%, #f4f9fd 100%)',
      stripeColor: '#2c7ec8',
      scanGlow: '#3b9be866',
      text: '#0c2338',
      textMuted: '#3f627d',
      border: '#b8d4ea',
      input: '#9ec4e2',
      focus: '#1d72c2',
      accent: '#1d72c2',
      accentSurface: '#dcedfb',
      messageAction: '#e86a24'
    }
  },
  {
    id: 'rhine',
    label: '莱茵生命 · Rhine Lab',
    subtitle: '暖白档案 · 科研索引',
    codeName: 'RL',
    watermarkText: 'RHINE LAB',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES.rhine,
    boot: COCO_THEME_BOOT_CONFIGS.rhine,
    palette: {
      canvas: '#f5f2ea',
      surface: '#ffffff',
      sidebar: '#ece7dc',
      sidebarGradient: 'linear-gradient(180deg, #e7e1d4 0%, #efeae0 55%, #f5f2ea 100%)',
      stripeColor: '#df5c16',
      scanGlow: '#df5c1655',
      text: '#171512',
      textMuted: '#585247',
      border: '#cfc8b8',
      input: '#bfb7a5',
      focus: '#df5c16',
      accent: '#df5c16',
      accentSurface: '#f2e4d6',
      messageAction: '#1e7e7e'
    }
  },
  {
    id: 'unit01',
    label: 'NERV · 初号机 MAGI',
    subtitle: '极夜装甲 · 磷光绿橙',
    codeName: '01',
    watermarkText: 'MAGI // EVA-01',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.unit01,
    boot: COCO_THEME_BOOT_CONFIGS.unit01,
    palette: {
      canvas: '#090710',
      surface: '#120d20',
      sidebar: '#0d0917',
      sidebarGradient: 'linear-gradient(180deg, #1d1136 0%, #120b22 50%, #090710 100%)',
      stripeColor: '#4ade80',
      scanGlow: '#4ade8077',
      text: '#f5f2ff',
      textMuted: '#b7a8db',
      border: '#3e2b6b',
      input: '#4c3582',
      focus: '#4ade80',
      accent: '#4ade80',
      accentSurface: '#21153d',
      messageAction: '#ff9830'
    }
  },
  {
    id: 'lucy',
    label: '露西 · 赛博 2077',
    subtitle: '斜切黑客 · 青粉霓虹',
    codeName: '77',
    watermarkText: 'NIGHT CITY 77',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.lucy,
    boot: COCO_THEME_BOOT_CONFIGS.lucy,
    palette: {
      canvas: '#07050f',
      surface: '#110a21',
      sidebar: '#0c0718',
      sidebarGradient: 'linear-gradient(180deg, #1b0c36 0%, #100822 55%, #07050f 100%)',
      stripeColor: '#00f0ff',
      scanGlow: '#ff007f88',
      text: '#f2faff',
      textMuted: '#a2b7d4',
      border: '#2d2459',
      input: '#3b2e73',
      focus: '#00f0ff',
      accent: '#00f0ff',
      accentSurface: '#1d123b',
      messageAction: '#ff007f'
    }
  },
  {
    id: 'miku',
    label: '初音未来 · Miku 01',
    subtitle: '葱绿舞台 · 玻璃声波',
    codeName: '39',
    watermarkText: 'MIKU 01 LIVE',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.miku,
    boot: COCO_THEME_BOOT_CONFIGS.miku,
    palette: {
      canvas: '#071318',
      surface: '#0e2128',
      sidebar: '#0a191f',
      sidebarGradient: 'linear-gradient(180deg, #0f3138 0%, #0b2228 55%, #071318 100%)',
      stripeColor: '#39c5bb',
      scanGlow: '#39c5bb88',
      text: '#ecfffd',
      textMuted: '#8ccdc9',
      border: '#1f4f56',
      input: '#26616a',
      focus: '#39c5bb',
      accent: '#39c5bb',
      accentSurface: '#14383f',
      messageAction: '#ff2e88'
    }
  },
  {
    id: 'raiden',
    label: '雷电将军 · 一心净土',
    subtitle: '深紫漆器 · 御建金纹',
    codeName: '⚡',
    watermarkText: 'EUTHIMIYA',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.raiden,
    boot: COCO_THEME_BOOT_CONFIGS.raiden,
    palette: {
      canvas: '#0d0817',
      surface: '#171029',
      sidebar: '#120b20',
      sidebarGradient: 'linear-gradient(180deg, #271547 0%, #180e30 55%, #0d0817 100%)',
      stripeColor: '#c084fc',
      scanGlow: '#e5b84b77',
      text: '#faf5ff',
      textMuted: '#c1addb',
      border: '#3e2968',
      input: '#4d3380',
      focus: '#c084fc',
      accent: '#c084fc',
      accentSurface: '#281947',
      messageAction: '#e5b84b'
    }
  }
]
