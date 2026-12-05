import { COCO_THEME_BOOT_CONFIGS } from './coco-theme-boot-data'
import { COCO_THEME_STYLE_PROFILES } from './coco-theme-style-profiles'
import type { CocoThemePreset } from './coco-theme-types'

export const EXTRA_COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'frieren',
    label: '芙莉莲 · 苍月魔法',
    subtitle: '月光银白 · 苍蓝魔导',
    codeName: 'FR',
    watermarkText: 'AUREOLE ARCHIVE',
    styleProfile: COCO_THEME_STYLE_PROFILES.frieren,
    boot: COCO_THEME_BOOT_CONFIGS.frieren,
    previews: {
      light: {
        canvas: '#f8fafd',
        surface: '#ffffff',
        sidebar: '#e5eef9',
        sidebarGradient: 'linear-gradient(160deg, #c4d8f2 0%, #dde8f7 185px, #f2f6fc 440px)',
        stripeColor: '#c59b43',
        scanGlow: '#5b8fd988',
        text: '#22334d',
        textMuted: '#5d6e87',
        border: '#cddaea',
        input: '#b8cbe2',
        focus: '#4b7ec9',
        accent: '#5b8fd9',
        accentSurface: '#e2ecfa',
        messageAction: '#b58932'
      },
      dark: {
        canvas: '#101622',
        surface: '#172030',
        sidebar: '#141c2b',
        sidebarGradient: 'linear-gradient(165deg, #22324d 0%, #192438 190px, #121a28 440px)',
        stripeColor: '#e0b85c',
        scanGlow: '#7aa7eb77',
        text: '#eef4fc',
        textMuted: '#99aec9',
        border: '#283954',
        input: '#324766',
        focus: '#7aa7eb',
        accent: '#7aa7eb',
        accentSurface: '#20304a',
        messageAction: '#e0b85c'
      }
    }
  },
  {
    id: 'lucy',
    label: '露西 · 赛博夜城',
    subtitle: '霓虹青光 · 荧光品红',
    codeName: 'LC',
    watermarkText: 'NIGHT CITY 77',
    styleProfile: COCO_THEME_STYLE_PROFILES.lucy,
    boot: COCO_THEME_BOOT_CONFIGS.lucy,
    previews: {
      light: {
        canvas: '#f6fafd',
        surface: '#ffffff',
        sidebar: '#dfeff9',
        sidebarGradient: 'linear-gradient(160deg, #a6e3f5 0%, #d3edf9 185px, #f2eefc 440px)',
        stripeColor: '#06b6d4',
        scanGlow: '#ff2a8588',
        text: '#162c3d',
        textMuted: '#536c82',
        border: '#c2dfee',
        input: '#a3cfe6',
        focus: '#0891b2',
        accent: '#00b8d9',
        accentSurface: '#dbf2fa',
        messageAction: '#e11d74'
      },
      dark: {
        canvas: '#0c0d16',
        surface: '#131524',
        sidebar: '#10121f',
        sidebarGradient: 'linear-gradient(165deg, #162a3d 0%, #171930 190px, #0f101c 440px)',
        stripeColor: '#00e5ff',
        scanGlow: '#ff2a8588',
        text: '#eefaff',
        textMuted: '#8ea8c3',
        border: '#222a45',
        input: '#2c3759',
        focus: '#00e5ff',
        accent: '#00e5ff',
        accentSurface: '#18263d',
        messageAction: '#ff2a85'
      }
    }
  }
]
