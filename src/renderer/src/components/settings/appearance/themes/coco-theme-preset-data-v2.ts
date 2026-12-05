import { COCO_THEME_BOOT_CONFIGS } from './coco-theme-boot-data'
import type { CocoThemePreset } from './coco-theme-types'

export const V2_COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'gojo',
    label: '五条悟 · 无量空处',
    subtitle: '六眼苍蓝 · 茈紫领域',
    codeName: '∞',
    watermarkText: 'INFINITE VOID',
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
  },
  {
    id: 'rhine',
    label: '莱茵生命 · Rhine Lab',
    subtitle: '暖白档案 · 实验橙青',
    codeName: 'RL',
    watermarkText: 'RHINE LAB',
    boot: COCO_THEME_BOOT_CONFIGS.rhine,
    previews: {
      light: {
        canvas: '#f6f4ee',
        surface: '#fcfbf8',
        sidebar: '#ece8de',
        sidebarGradient: 'linear-gradient(160deg, #e5dfd2 0%, #efebe2 185px, #f6f4ee 440px)',
        stripeColor: '#e86a24',
        scanGlow: '#e86a2488',
        text: '#23201b',
        textMuted: '#686257',
        border: '#d9d3c5',
        input: '#cbc4b4',
        focus: '#e86a24',
        accent: '#e86a24',
        accentSurface: '#f2e6db',
        messageAction: '#2d8a8a'
      },
      dark: {
        canvas: '#141311',
        surface: '#1c1a17',
        sidebar: '#181613',
        sidebarGradient: 'linear-gradient(165deg, #27221c 0%, #1d1a16 190px, #151311 440px)',
        stripeColor: '#f07b39',
        scanGlow: '#f07b3977',
        text: '#f3efe6',
        textMuted: '#a69e90',
        border: '#332e27',
        input: '#423b32',
        focus: '#f07b39',
        accent: '#f07b39',
        accentSurface: '#2e241c',
        messageAction: '#3fb6b6'
      }
    }
  },
  {
    id: 'prism',
    label: '黑曜棱镜 · Prism',
    subtitle: '曜石切面 · 极光蓝紫',
    codeName: 'PR',
    watermarkText: 'OBSIDIAN PRISM',
    boot: COCO_THEME_BOOT_CONFIGS.prism,
    previews: {
      light: {
        canvas: '#f7f9fc',
        surface: '#ffffff',
        sidebar: '#e8eef7',
        sidebarGradient: 'linear-gradient(160deg, #dbe5f4 0%, #eaf0f8 185px, #f5f7fb 440px)',
        stripeColor: '#3b82f6',
        scanGlow: '#8b5cf688',
        text: '#111827',
        textMuted: '#526077',
        border: '#d2dce9',
        input: '#bcc9dc',
        focus: '#2563eb',
        accent: '#3b82f6',
        accentSurface: '#e5edfb',
        messageAction: '#7c3aed'
      },
      dark: {
        canvas: '#0b0e14',
        surface: '#121722',
        sidebar: '#0f131c',
        sidebarGradient: 'linear-gradient(165deg, #192234 0%, #131926 190px, #0c1018 440px)',
        stripeColor: '#60a5fa',
        scanGlow: '#a78bfa88',
        text: '#f1f5f9',
        textMuted: '#94a3b8',
        border: '#1f293d',
        input: '#29364f',
        focus: '#60a5fa',
        accent: '#60a5fa',
        accentSurface: '#1a253b',
        messageAction: '#a78bfa'
      }
    }
  },
  {
    id: 'raiden',
    label: '雷电将军 · 一心净土',
    subtitle: '稻妻雷紫 · 永恒樱金',
    codeName: '⚡',
    watermarkText: 'EUTHIMIYA',
    boot: COCO_THEME_BOOT_CONFIGS.raiden,
    previews: {
      light: {
        canvas: '#faf7ff',
        surface: '#ffffff',
        sidebar: '#ece3fc',
        sidebarGradient: 'linear-gradient(160deg, #d6c2fa 0%, #e7dcfb 185px, #f6f1fe 440px)',
        stripeColor: '#7c3aed',
        scanGlow: '#a855f788',
        text: '#291747',
        textMuted: '#6a548f',
        border: '#dacaf7',
        input: '#c7b0f2',
        focus: '#7c3aed',
        accent: '#7c3aed',
        accentSurface: '#ece2fd',
        messageAction: '#d97706'
      },
      dark: {
        canvas: '#110b1d',
        surface: '#19112b',
        sidebar: '#150e24',
        sidebarGradient: 'linear-gradient(165deg, #2e1a54 0%, #20133b 190px, #130c21 440px)',
        stripeColor: '#a855f7',
        scanGlow: '#f59e0b88',
        text: '#f5efff',
        textMuted: '#b59ed9',
        border: '#352259',
        input: '#442c70',
        focus: '#c084fc',
        accent: '#a855f7',
        accentSurface: '#2a1a4a',
        messageAction: '#fbbf24'
      }
    }
  }
]
