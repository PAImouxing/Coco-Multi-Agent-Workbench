import { COCO_THEME_BOOT_CONFIGS } from './coco-theme-boot-data'
import type { CocoThemePreset } from './coco-theme-types'

export const EXTRA_COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'frieren',
    label: '芙莉莲 · 苍月魔法',
    subtitle: '月光银白 · 苍蓝魔导',
    codeName: 'FR',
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
    id: 'zerotwo',
    label: '02 · 绯红樱刃',
    subtitle: '樱粉黑曜 · 霓虹绯红',
    codeName: '002',
    boot: COCO_THEME_BOOT_CONFIGS.zerotwo,
    previews: {
      light: {
        canvas: '#fff8fb',
        surface: '#ffffff',
        sidebar: '#fce0ec',
        sidebarGradient: 'linear-gradient(160deg, #f9b3cf 0%, #fbd2e2 185px, #fef0f6 440px)',
        stripeColor: '#f43f7f',
        scanGlow: '#f43f7f88',
        text: '#4a182b',
        textMuted: '#8a4c64',
        border: '#f2bfd3',
        input: '#ea9fbe',
        focus: '#e11d60',
        accent: '#f43f7f',
        accentSurface: '#fbdce9',
        messageAction: '#e11d48'
      },
      dark: {
        canvas: '#121015',
        surface: '#1b1720',
        sidebar: '#17141b',
        sidebarGradient: 'linear-gradient(165deg, #3b1728 0%, #26141e 190px, #161219 440px)',
        stripeColor: '#fb4f8c',
        scanGlow: '#fb4f8c77',
        text: '#fdf0f5',
        textMuted: '#c997ab',
        border: '#3e2331',
        input: '#4f2c3e',
        focus: '#fb5b95',
        accent: '#fb5b95',
        accentSurface: '#341a28',
        messageAction: '#ff3864'
      }
    }
  },
  {
    id: 'rem',
    label: '雷姆 · 冰蓝星夜',
    subtitle: '霜雪浅蓝 · 樱粉星芒',
    codeName: 'RM',
    boot: COCO_THEME_BOOT_CONFIGS.rem,
    previews: {
      light: {
        canvas: '#f5fbff',
        surface: '#ffffff',
        sidebar: '#d8f0fd',
        sidebarGradient: 'linear-gradient(160deg, #9ddbf9 0%, #c8e9fb 185px, #ecf7fe 440px)',
        stripeColor: '#38bdf8',
        scanGlow: '#38bdf888',
        text: '#163850',
        textMuted: '#4c718c',
        border: '#b5dff5',
        input: '#9ad0ee',
        focus: '#0284c7',
        accent: '#38bdf8',
        accentSurface: '#d6eefc',
        messageAction: '#ec4899'
      },
      dark: {
        canvas: '#0d1424',
        surface: '#141e33',
        sidebar: '#111a2c',
        sidebarGradient: 'linear-gradient(165deg, #1b3154 0%, #152540 190px, #0f192b 440px)',
        stripeColor: '#38bdf8',
        scanGlow: '#f472b677',
        text: '#eaf5ff',
        textMuted: '#8eb1d4',
        border: '#223659',
        input: '#2b446e',
        focus: '#56ccf2',
        accent: '#56ccf2',
        accentSurface: '#1b2e4d',
        messageAction: '#f472b6'
      }
    }
  },
  {
    id: 'lucy',
    label: '露西 · 赛博夜城',
    subtitle: '霓虹青光 · 荧光品红',
    codeName: 'LC',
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
  },
  {
    id: 'gojo',
    label: '五条悟 · 无量空处',
    subtitle: '六眼苍蓝 · 茈紫领域',
    codeName: '∞',
    boot: COCO_THEME_BOOT_CONFIGS.gojo,
    previews: {
      light: {
        canvas: '#f7faff',
        surface: '#ffffff',
        sidebar: '#dce8fd',
        sidebarGradient: 'linear-gradient(160deg, #a6c4fa 0%, #cde0fc 185px, #eef4fe 440px)',
        stripeColor: '#2563eb',
        scanGlow: '#9333ea88',
        text: '#152548',
        textMuted: '#51668f',
        border: '#bfd3f7',
        input: '#a4c0f2',
        focus: '#2563eb',
        accent: '#2563eb',
        accentSurface: '#dce8fd',
        messageAction: '#7e22ce'
      },
      dark: {
        canvas: '#090d1a',
        surface: '#10172b',
        sidebar: '#0d1324',
        sidebarGradient: 'linear-gradient(165deg, #1b2854 0%, #151d3d 190px, #0c1121 440px)',
        stripeColor: '#60a5fa',
        scanGlow: '#a855f788',
        text: '#edf4ff',
        textMuted: '#90a6d4',
        border: '#202e54',
        input: '#2a3c6b',
        focus: '#60a5fa',
        accent: '#60a5fa',
        accentSurface: '#19264a',
        messageAction: '#c084fc'
      }
    }
  }
]
