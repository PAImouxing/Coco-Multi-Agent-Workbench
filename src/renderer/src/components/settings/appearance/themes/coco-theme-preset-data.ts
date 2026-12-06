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

export const DEFAULT_COCO_THEME_ID: CocoThemeId = 'whale-fantasy'

export function matchDesktopVideoToThemeId(fileName: string): CocoThemeId | null {
  const lower = fileName.toLowerCase()
  if (lower.includes('鲸鱼') || lower.includes('whale') || lower.includes('深海')) {
    return 'whale-fantasy'
  }
  if (lower.includes('雨夜') || lower.includes('rainy') || lower.includes('透明伞')) {
    return 'rainy-night'
  }
  if (lower.includes('星海') || lower.includes('xinghai')) {
    return 'xinghai-heart'
  }
  if (lower.includes('星花') || lower.includes('senren')) {
    return 'whale-senren'
  }
  if (lower.includes('守岸') || lower.includes('shore') || lower.includes('鸣潮')) {
    return 'shorekeeper'
  }
  if (lower.includes('赛博') || lower.includes('cyber') || lower.includes('neon')) {
    return 'cyber-neon'
  }
  if (lower.includes('银发') || lower.includes('琉璃') || lower.includes('silver')) {
    return 'silver-glass'
  }
  return null
}

export const COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'whale-fantasy',
    label: '鲸鱼娘 · 深海蓝瞳',
    subtitle: '深海蓝瞳动态视频 · 8s 大肥鱼发光线稿片头',
    codeName: '01',
    watermarkText: 'WHALE FANTASY',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['whale-fantasy'],
    boot: COCO_THEME_BOOT_CONFIGS['whale-fantasy'],
    palette: {
      canvas: '#070a10',
      surface: '#111826',
      sidebar: '#0a101b',
      sidebarGradient:
        'linear-gradient(180deg, rgba(10, 16, 27, 0.36) 0%, rgba(7, 10, 16, 0.42) 100%)',
      stripeColor: '#7dd3fc',
      scanGlow: 'rgba(125, 211, 252, 0.26)',
      text: '#f4f8ff',
      textMuted: '#9db6d8',
      border: '#22334d',
      input: '#162235',
      focus: '#38bdf8',
      accent: '#7dd3fc',
      accentSecondary: '#38bdf8',
      accentSurface: '#142236',
      messageAction: '#38bdf8'
    }
  },
  {
    id: 'rainy-night',
    label: '雨夜透明伞 · 霓虹',
    subtitle: '墨翠雨夜动态视频 · 薄荷青白线稿开场',
    codeName: '02',
    watermarkText: 'RAINY NIGHT',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['rainy-night'],
    boot: COCO_THEME_BOOT_CONFIGS['rainy-night'],
    palette: {
      canvas: '#060f11',
      surface: '#102226',
      sidebar: '#0a181b',
      sidebarGradient:
        'linear-gradient(180deg, rgba(10, 24, 27, 0.36) 0%, rgba(6, 15, 17, 0.42) 100%)',
      stripeColor: '#5eead4',
      scanGlow: 'rgba(94, 234, 212, 0.26)',
      text: '#f0fdfa',
      textMuted: '#99c9c2',
      border: '#1f4247',
      input: '#142d31',
      focus: '#2dd4bf',
      accent: '#5eead4',
      accentSecondary: '#99f6e4',
      accentSurface: '#133036',
      messageAction: '#2dd4bf'
    }
  },
  {
    id: 'xinghai-heart',
    label: '星海之心 · 蓝光',
    subtitle: '午夜钴蓝霓虹脉动 · 8s 流光线稿觉醒片头',
    codeName: '03',
    watermarkText: 'XINGHAI HEART',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['xinghai-heart'],
    boot: COCO_THEME_BOOT_CONFIGS['xinghai-heart'],
    palette: {
      canvas: '#040817',
      surface: '#0d1a3d',
      sidebar: '#07112b',
      sidebarGradient:
        'linear-gradient(180deg, rgba(7, 17, 43, 0.38) 0%, rgba(4, 8, 23, 0.46) 100%)',
      stripeColor: '#3b82f6',
      scanGlow: 'rgba(59, 130, 246, 0.3)',
      text: '#eff6ff',
      textMuted: '#93b4f5',
      border: '#1e3a73',
      input: '#122654',
      focus: '#60a5fa',
      accent: '#3b82f6',
      accentSecondary: '#60a5fa',
      accentSurface: '#112554',
      messageAction: '#60a5fa'
    }
  },
  {
    id: 'whale-senren',
    label: '星花觉醒 · 冰川白花',
    subtitle: '12s 冰川天蓝花冠睁眼片头 · 清透浅色玻璃',
    codeName: '04',
    watermarkText: 'STARFLOWER',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES['whale-senren'],
    boot: COCO_THEME_BOOT_CONFIGS['whale-senren'],
    palette: {
      canvas: '#f1f6fc',
      surface: '#f8fbff',
      sidebar: '#e4eef9',
      sidebarGradient:
        'linear-gradient(180deg, rgba(228, 238, 249, 0.52) 0%, rgba(241, 246, 252, 0.62) 100%)',
      stripeColor: '#0ea5e9',
      scanGlow: 'rgba(14, 165, 233, 0.2)',
      text: '#13233a',
      textMuted: '#4b6484',
      border: '#c2d6ec',
      input: '#eaf2fb',
      focus: '#0284c7',
      accent: '#2563eb',
      accentSecondary: '#0d9488',
      accentSurface: '#dce9f8',
      messageAction: '#0284c7'
    }
  },
  {
    id: 'shorekeeper',
    label: '鸣潮 · 守岸人星海',
    subtitle: '15s 3D 星河靛紫海岸 · 守岸人回眸片头',
    codeName: '05',
    watermarkText: 'SHOREKEEPER',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.shorekeeper,
    boot: COCO_THEME_BOOT_CONFIGS.shorekeeper,
    palette: {
      canvas: '#0b0d1f',
      surface: '#1b2046',
      sidebar: '#131633',
      sidebarGradient:
        'linear-gradient(180deg, rgba(19, 22, 51, 0.4) 0%, rgba(11, 13, 31, 0.48) 100%)',
      stripeColor: '#818cf8',
      scanGlow: 'rgba(129, 140, 248, 0.28)',
      text: '#f1f5ff',
      textMuted: '#aeb8e8',
      border: '#323975',
      input: '#222859',
      focus: '#818cf8',
      accent: '#818cf8',
      accentSecondary: '#38bdf8',
      accentSurface: '#212757',
      messageAction: '#818cf8'
    }
  },
  {
    id: 'cyber-neon',
    label: '赛博紫金 · 地平线',
    subtitle: '8s 紫金脉冲独立片头 · 赛博霓虹深紫玻璃',
    codeName: '06',
    watermarkText: 'CYBER HORIZON',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['cyber-neon'],
    boot: COCO_THEME_BOOT_CONFIGS['cyber-neon'],
    palette: {
      canvas: '#0d0518',
      surface: '#241242',
      sidebar: '#190b30',
      sidebarGradient:
        'linear-gradient(180deg, rgba(25, 11, 48, 0.4) 0%, rgba(13, 5, 24, 0.48) 100%)',
      stripeColor: '#e879f9',
      scanGlow: 'rgba(232, 121, 249, 0.3)',
      text: '#faf5ff',
      textMuted: '#d0b6f5',
      border: '#49257a',
      input: '#321859',
      focus: '#e879f9',
      accent: '#c084fc',
      accentSecondary: '#e879f9',
      accentSurface: '#2d1652',
      messageAction: '#e879f9'
    }
  },
  {
    id: 'silver-glass',
    label: '银发琉璃 · 4K梦境',
    subtitle: '雪白水光与珊瑚绯红点缀 · 清透浅色琉璃玻璃',
    codeName: '07',
    watermarkText: 'SILVER GLASS',
    lockedMode: 'light',
    styleProfile: COCO_THEME_STYLE_PROFILES['silver-glass'],
    boot: COCO_THEME_BOOT_CONFIGS['silver-glass'],
    palette: {
      canvas: '#faf6f8',
      surface: '#ffffff',
      sidebar: '#f4eaee',
      sidebarGradient:
        'linear-gradient(180deg, rgba(244, 234, 238, 0.56) 0%, rgba(250, 246, 248, 0.66) 100%)',
      stripeColor: '#e11d48',
      scanGlow: 'rgba(225, 29, 72, 0.18)',
      text: '#23181d',
      textMuted: '#6d5560',
      border: '#e5cfd8',
      input: '#f7eef2',
      focus: '#e11d48',
      accent: '#e11d48',
      accentSecondary: '#fb7185',
      accentSurface: '#f2dfe7',
      messageAction: '#e11d48'
    }
  }
]
