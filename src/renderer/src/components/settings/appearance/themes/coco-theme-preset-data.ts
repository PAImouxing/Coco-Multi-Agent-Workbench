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

export const DEFAULT_COCO_THEME_ID: CocoThemeId = 'asuka'

export function matchDesktopVideoToThemeId(fileName: string): CocoThemeId | null {
  const lower = fileName.toLowerCase()
  if (lower.includes('明日香') || lower.includes('asuka') || lower.includes('eva')) {
    return 'asuka'
  }
  if (lower.includes('初音') || lower.includes('miku') || lower.includes('虚与实')) {
    return 'miku'
  }
  if (lower.includes('异世界') || lower.includes('情绪') || lower.includes('isekai')) {
    return 'isekai'
  }
  if (lower.includes('露西') || lower.includes('lucy') || lower.includes('cyberpunk')) {
    return 'lucy'
  }
  if (lower.includes('小圆') || lower.includes('madoka') || lower.includes('魔法少女')) {
    return 'madoka'
  }
  if (lower.includes('sora') || lower.includes('觉醒') || lower.includes('wallhack')) {
    return 'sora'
  }
  return null
}

export const COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'asuka',
    label: '明日香 · 午后暖阳',
    subtitle: '亮色报纸暖白 · 琥珀金发 · 绯红微点缀',
    codeName: '02',
    watermarkText: 'ASUKA LANGLEY',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES.asuka,
    boot: COCO_THEME_BOOT_CONFIGS.asuka,
    palette: {
      canvas: '#f7f2ea',
      surface: '#fcf9f4',
      sidebar: '#efe7dc',
      sidebarGradient: 'linear-gradient(180deg, #f2ebe0 0%, #eae1d4 100%)',
      stripeColor: '#d97706',
      scanGlow: 'rgba(217, 119, 6, 0.24)',
      text: '#231a16',
      textMuted: '#695950',
      border: '#dfd3c4',
      input: '#d5c6b4',
      focus: '#2563eb',
      accent: '#d97706',
      accentSurface: '#f4e6d3',
      messageAction: '#e11d48'
    }
  },
  {
    id: 'miku',
    label: '初音 · 虚与实',
    subtitle: '亮色晴空海岸 · 初音葱绿 · 电车朱红',
    codeName: '39',
    watermarkText: 'MIKU · VIRTUAL',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES.miku,
    boot: COCO_THEME_BOOT_CONFIGS.miku,
    palette: {
      canvas: '#eef6fc',
      surface: '#f7fbff',
      sidebar: '#e2f0fa',
      sidebarGradient: 'linear-gradient(180deg, #e7f3fc 0%, #dbeaf7 100%)',
      stripeColor: '#0d9488',
      scanGlow: 'rgba(13, 148, 136, 0.24)',
      text: '#132c38',
      textMuted: '#4b6b7c',
      border: '#c5dfee',
      input: '#b5d4e7',
      focus: '#0284c7',
      accent: '#0d9488',
      accentSurface: '#d6f0ee',
      messageAction: '#e85d4a'
    }
  },
  {
    id: 'isekai',
    label: '情绪 · 异世界',
    subtitle: '亮色雪白冰晶 · 澄澈天蓝 · 空气留白',
    codeName: '❄',
    watermarkText: 'ISEKAI CRYSTAL',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES.isekai,
    boot: COCO_THEME_BOOT_CONFIGS.isekai,
    palette: {
      canvas: '#f4f9ff',
      surface: '#fafdff',
      sidebar: '#e8f3fe',
      sidebarGradient: 'linear-gradient(180deg, #edf6ff 0%, #e1effd 100%)',
      stripeColor: '#0ea5e9',
      scanGlow: 'rgba(14, 165, 233, 0.24)',
      text: '#172536',
      textMuted: '#526880',
      border: '#cee4f8',
      input: '#bddaf5',
      focus: '#0ea5e9',
      accent: '#0ea5e9',
      accentSurface: '#dceffd',
      messageAction: '#f97316'
    }
  },
  {
    id: 'lucy',
    label: '露西 · 赛博冷雾',
    subtitle: '深色冷雾蓝紫 · 冰青流光 · 绯红眼影',
    codeName: '77',
    watermarkText: 'NIGHT CITY',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.lucy,
    boot: COCO_THEME_BOOT_CONFIGS.lucy,
    palette: {
      canvas: '#0c1020',
      surface: '#141a30',
      sidebar: '#0f1426',
      sidebarGradient: 'linear-gradient(180deg, #161d36 0%, #0d1222 100%)',
      stripeColor: '#38bdf8',
      scanGlow: 'rgba(56, 189, 248, 0.28)',
      text: '#f1f5f9',
      textMuted: '#9aa8c7',
      border: '#263052',
      input: '#323f68',
      focus: '#38bdf8',
      accent: '#38bdf8',
      accentSurface: '#192442',
      messageAction: '#f43f5e'
    }
  },
  {
    id: 'madoka',
    label: '魔法少女小圆 · 星穹',
    subtitle: '深色星夜紫黑 · 圣洁樱粉 · 命运暖金',
    codeName: '✦',
    watermarkText: 'LAW OF CYCLES',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.madoka,
    boot: COCO_THEME_BOOT_CONFIGS.madoka,
    palette: {
      canvas: '#120c1c',
      surface: '#1c132b',
      sidebar: '#160f22',
      sidebarGradient: 'linear-gradient(180deg, #211634 0%, #130d1e 100%)',
      stripeColor: '#f472b6',
      scanGlow: 'rgba(244, 114, 182, 0.28)',
      text: '#fdf2f8',
      textMuted: '#c4a8c8',
      border: '#36244a',
      input: '#462f5f',
      focus: '#f9a8d4',
      accent: '#f472b6',
      accentSurface: '#2b1b3d',
      messageAction: '#fbbf24'
    }
  },
  {
    id: 'sora',
    label: 'SORA · 觉醒',
    subtitle: '深色纯墨漫画 · 高对比宣纸白 · 星芒极锐',
    codeName: '⚡',
    watermarkText: 'SORA AWAKENED',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.sora,
    boot: COCO_THEME_BOOT_CONFIGS.sora,
    palette: {
      canvas: '#08080a',
      surface: '#111115',
      sidebar: '#0c0c0f',
      sidebarGradient: 'linear-gradient(180deg, #141419 0%, #09090b 100%)',
      stripeColor: '#f4f4f5',
      scanGlow: 'rgba(244, 244, 245, 0.24)',
      text: '#fafafa',
      textMuted: '#a1a1aa',
      border: '#27272c',
      input: '#34343b',
      focus: '#ffffff',
      accent: '#f4f4f5',
      accentSurface: '#1c1c22',
      messageAction: '#d4d4d8'
    }
  }
]
