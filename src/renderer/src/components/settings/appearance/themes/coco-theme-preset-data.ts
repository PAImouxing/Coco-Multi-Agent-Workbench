import { COCO_THEME_BOOT_CONFIGS } from './coco-theme-boot-data'
import { EXTRA_COCO_THEME_PRESETS } from './coco-theme-preset-data-extra'
import { V2_COCO_THEME_PRESETS } from './coco-theme-preset-data-v2'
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

const CORE_COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'unit00',
    label: '绫波丽 · 零号机',
    subtitle: '白蓝冰晶 · 暖橙同步',
    codeName: '00',
    watermarkText: 'UNIT-00 PROTO',
    styleProfile: COCO_THEME_STYLE_PROFILES.unit00,
    boot: COCO_THEME_BOOT_CONFIGS.unit00,
    previews: {
      light: {
        canvas: '#f8fcff',
        surface: '#ffffff',
        sidebar: '#dbeeff',
        sidebarGradient: 'linear-gradient(160deg, #9ecaf1 0%, #c5e1f8 185px, #e9f5fd 440px)',
        stripeColor: '#68a5d4',
        scanGlow: '#70b8e788',
        text: '#1c4257',
        textMuted: '#4e758d',
        border: '#bad9ee',
        input: '#a6cce7',
        focus: '#347fc3',
        accent: '#3d8fd0',
        accentSurface: '#d6ebfc',
        messageAction: '#347fc3'
      },
      dark: {
        canvas: '#0b1520',
        surface: '#112030',
        sidebar: '#0e1b29',
        sidebarGradient: 'linear-gradient(165deg, #16314a 0%, #102438 190px, #0c1926 440px)',
        stripeColor: '#38bdf8',
        scanGlow: '#38bdf866',
        text: '#e6f4ff',
        textMuted: '#89b4d4',
        border: '#1f3b56',
        input: '#254766',
        focus: '#58b4f5',
        accent: '#58b4f5',
        accentSurface: '#18344e',
        messageAction: '#38bdf8'
      }
    }
  },
  {
    id: 'miku',
    label: '初音未来 · Miku 01',
    subtitle: '苍青葱绿 · 舞台声波',
    codeName: '01',
    watermarkText: 'MIKU 01 LIVE',
    styleProfile: COCO_THEME_STYLE_PROFILES.miku,
    boot: COCO_THEME_BOOT_CONFIGS.miku,
    previews: {
      light: {
        canvas: '#f4fdfc',
        surface: '#ffffff',
        sidebar: '#d2f4f0',
        sidebarGradient: 'linear-gradient(160deg, #8de6de 0%, #c1f1ec 185px, #e8faf8 440px)',
        stripeColor: '#39c5bb',
        scanGlow: '#39c5bb88',
        text: '#134242',
        textMuted: '#3e7372',
        border: '#a9e2dc',
        input: '#8cd6ce',
        focus: '#22a69d',
        accent: '#39c5bb',
        accentSurface: '#cff2ee',
        messageAction: '#e6007e'
      },
      dark: {
        canvas: '#0c1618',
        surface: '#122124',
        sidebar: '#0f1c1f',
        sidebarGradient: 'linear-gradient(165deg, #16373b 0%, #11282b 190px, #0d1c1f 440px)',
        stripeColor: '#39c5bb',
        scanGlow: '#39c5bb77',
        text: '#e8fbfa',
        textMuted: '#86c5c1',
        border: '#1f4448',
        input: '#265358',
        focus: '#39c5bb',
        accent: '#39c5bb',
        accentSurface: '#18393d',
        messageAction: '#ff4da6'
      }
    }
  },
  {
    id: 'unit02',
    label: '明日香 · 贰号机',
    subtitle: '炽红警戒 · 暖橙脉冲',
    codeName: '02',
    watermarkText: 'UNIT-02 BEAST',
    styleProfile: COCO_THEME_STYLE_PROFILES.unit02,
    boot: COCO_THEME_BOOT_CONFIGS.unit02,
    previews: {
      light: {
        canvas: '#fffaf8',
        surface: '#ffffff',
        sidebar: '#fde3dc',
        sidebarGradient: 'linear-gradient(160deg, #f8b4a6 0%, #fcd5cb 185px, #fff0ec 440px)',
        stripeColor: '#d93829',
        scanGlow: '#f9731688',
        text: '#4a1b16',
        textMuted: '#874b43',
        border: '#f3c0b5',
        input: '#eba89a',
        focus: '#d93829',
        accent: '#d93829',
        accentSurface: '#fbe0d9',
        messageAction: '#ea580c'
      },
      dark: {
        canvas: '#190d0c',
        surface: '#241312',
        sidebar: '#1f100f',
        sidebarGradient: 'linear-gradient(165deg, #431815 0%, #2d1311 190px, #1c0e0d 440px)',
        stripeColor: '#ef4444',
        scanGlow: '#f9731677',
        text: '#ffece8',
        textMuted: '#d69c94',
        border: '#4f221e',
        input: '#612a25',
        focus: '#f87171',
        accent: '#f87171',
        accentSurface: '#3d1916',
        messageAction: '#fb923c'
      }
    }
  },
  {
    id: 'unit01',
    label: '初号机 · 紫绿机甲',
    subtitle: '装甲紫光 · 荧光暴走',
    codeName: 'E1',
    watermarkText: 'EVA-01 TEST',
    styleProfile: COCO_THEME_STYLE_PROFILES.unit01,
    boot: COCO_THEME_BOOT_CONFIGS.unit01,
    previews: {
      light: {
        canvas: '#faf8ff',
        surface: '#ffffff',
        sidebar: '#e8dffc',
        sidebarGradient: 'linear-gradient(160deg, #c6aef8 0%, #dfd1fb 185px, #f2ecfe 440px)',
        stripeColor: '#7c3aed',
        scanGlow: '#22c55e88',
        text: '#2e1b4d',
        textMuted: '#65508a',
        border: '#d3c2f5',
        input: '#beaaee',
        focus: '#6d42c7',
        accent: '#6d42c7',
        accentSurface: '#e6ddfb',
        messageAction: '#16a34a'
      },
      dark: {
        canvas: '#120e1c',
        surface: '#1a1429',
        sidebar: '#161123',
        sidebarGradient: 'linear-gradient(165deg, #2d1c52 0%, #20163b 190px, #151024 440px)',
        stripeColor: '#4ade80',
        scanGlow: '#4ade8077',
        text: '#f2ebff',
        textMuted: '#ae9ad4',
        border: '#352659',
        input: '#43306e',
        focus: '#a78bfa',
        accent: '#a78bfa',
        accentSurface: '#2b1e4a',
        messageAction: '#4ade80'
      }
    }
  }
]

export const COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  ...CORE_COCO_THEME_PRESETS,
  ...EXTRA_COCO_THEME_PRESETS,
  ...V2_COCO_THEME_PRESETS
]
