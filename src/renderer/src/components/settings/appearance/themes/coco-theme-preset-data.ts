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
      canvas: '#070c16',
      surface: '#10182a',
      sidebar: '#080d18',
      sidebarGradient:
        'linear-gradient(180deg, rgba(8, 13, 24, 0.36) 0%, rgba(7, 12, 22, 0.42) 100%)',
      stripeColor: '#60a5fa',
      scanGlow: 'rgba(56, 189, 248, 0.24)',
      text: '#f4f8ff',
      textMuted: '#a4bcde',
      border: '#20314f',
      input: '#1a2942',
      focus: '#38bdf8',
      accent: '#60a5fa',
      accentSecondary: '#38bdf8',
      accentSurface: '#152238',
      messageAction: '#38bdf8'
    }
  },
  {
    id: 'rainy-night',
    label: '雨夜透明伞 · 霓虹',
    subtitle: '霓虹雨夜动态视频 · 同源发光线稿开场',
    codeName: '02',
    watermarkText: 'RAINY NIGHT',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['rainy-night'],
    boot: COCO_THEME_BOOT_CONFIGS['rainy-night'],
    palette: {
      canvas: '#080b18',
      surface: '#14162c',
      sidebar: '#0a0c1a',
      sidebarGradient:
        'linear-gradient(180deg, rgba(10, 12, 26, 0.36) 0%, rgba(8, 11, 24, 0.42) 100%)',
      stripeColor: '#a78bfa',
      scanGlow: 'rgba(167, 139, 250, 0.24)',
      text: '#f5f3ff',
      textMuted: '#c4b5fd',
      border: '#2c2952',
      input: '#221f42',
      focus: '#a78bfa',
      accent: '#a78bfa',
      accentSecondary: '#38bdf8',
      accentSurface: '#1d1a38',
      messageAction: '#38bdf8'
    }
  },
  {
    id: 'xinghai-heart',
    label: '星海之心 · 蓝光',
    subtitle: '蓝光霓虹脉动 · 8s 粉蓝流光线稿觉醒片头',
    codeName: '03',
    watermarkText: 'XINGHAI HEART',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['xinghai-heart'],
    boot: COCO_THEME_BOOT_CONFIGS['xinghai-heart'],
    palette: {
      canvas: '#040914',
      surface: '#0c162a',
      sidebar: '#060c18',
      sidebarGradient:
        'linear-gradient(180deg, rgba(6, 12, 24, 0.34) 0%, rgba(4, 9, 20, 0.42) 100%)',
      stripeColor: '#38bdf8',
      scanGlow: 'rgba(56, 189, 248, 0.26)',
      text: '#f0f9ff',
      textMuted: '#93c5fd',
      border: '#1b3152',
      input: '#162844',
      focus: '#38bdf8',
      accent: '#38bdf8',
      accentSecondary: '#818cf8',
      accentSurface: '#11223d',
      messageAction: '#818cf8'
    }
  },
  {
    id: 'whale-senren',
    label: '星花觉醒 · 2K线稿',
    subtitle: '12s 星点线稿→花海睁眼片头 · 高光段循环',
    codeName: '04',
    watermarkText: 'STARFLOWER',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['whale-senren'],
    boot: COCO_THEME_BOOT_CONFIGS['whale-senren'],
    palette: {
      canvas: '#07131e',
      surface: '#122034',
      sidebar: '#0a1422',
      sidebarGradient:
        'linear-gradient(180deg, rgba(10, 20, 34, 0.38) 0%, rgba(7, 19, 30, 0.46) 100%)',
      stripeColor: '#34d399',
      scanGlow: 'rgba(52, 211, 153, 0.24)',
      text: '#f0f9ff',
      textMuted: '#a7c6dc',
      border: '#203b54',
      input: '#193148',
      focus: '#38bdf8',
      accent: '#38bdf8',
      accentSecondary: '#34d399',
      accentSurface: '#142c42',
      messageAction: '#34d399'
    }
  },
  {
    id: 'shorekeeper',
    label: '鸣潮 · 守岸人星海',
    subtitle: '15s 3D 电影 CG 深海→守岸人回眸片头',
    codeName: '05',
    watermarkText: 'SHOREKEEPER',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES.shorekeeper,
    boot: COCO_THEME_BOOT_CONFIGS.shorekeeper,
    palette: {
      canvas: '#060b18',
      surface: '#101a30',
      sidebar: '#080e1c',
      sidebarGradient:
        'linear-gradient(180deg, rgba(8, 14, 28, 0.36) 0%, rgba(6, 11, 24, 0.44) 100%)',
      stripeColor: '#60a5fa',
      scanGlow: 'rgba(96, 165, 250, 0.24)',
      text: '#f0f9ff',
      textMuted: '#a8c2e6',
      border: '#21345c',
      input: '#1a2b4c',
      focus: '#60a5fa',
      accent: '#60a5fa',
      accentSecondary: '#a78bfa',
      accentSurface: '#162544',
      messageAction: '#a78bfa'
    }
  },
  {
    id: 'cyber-neon',
    label: '赛博紫金 · 地平线',
    subtitle: '8s 紫金脉冲独立片头 · 配套赛博网格动态',
    codeName: '06',
    watermarkText: 'CYBER HORIZON',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['cyber-neon'],
    boot: COCO_THEME_BOOT_CONFIGS['cyber-neon'],
    palette: {
      canvas: '#090514',
      surface: '#180e2c',
      sidebar: '#0e081a',
      sidebarGradient:
        'linear-gradient(180deg, rgba(14, 8, 26, 0.36) 0%, rgba(9, 5, 20, 0.44) 100%)',
      stripeColor: '#c084fc',
      scanGlow: 'rgba(192, 132, 252, 0.28)',
      text: '#faf5ff',
      textMuted: '#c4b5fd',
      border: '#342058',
      input: '#281846',
      focus: '#c084fc',
      accent: '#c084fc',
      accentSecondary: '#38bdf8',
      accentSurface: '#21133b',
      messageAction: '#38bdf8'
    }
  },
  {
    id: 'silver-glass',
    label: '银发琉璃 · 4K梦境',
    subtitle: '银发琉璃瞳孔流光 · 极透冷银蓝白玻璃',
    codeName: '07',
    watermarkText: 'SILVER GLASS',
    lockedMode: 'dark',
    styleProfile: COCO_THEME_STYLE_PROFILES['silver-glass'],
    boot: COCO_THEME_BOOT_CONFIGS['silver-glass'],
    palette: {
      canvas: '#0b111c',
      surface: '#161e30',
      sidebar: '#0c121e',
      sidebarGradient:
        'linear-gradient(180deg, rgba(12, 18, 30, 0.38) 0%, rgba(11, 17, 28, 0.46) 100%)',
      stripeColor: '#93c5fd',
      scanGlow: 'rgba(147, 197, 253, 0.24)',
      text: '#f8fafc',
      textMuted: '#b8cbe2',
      border: '#293854',
      input: '#212e46',
      focus: '#93c5fd',
      accent: '#93c5fd',
      accentSecondary: '#e2e8f0',
      accentSurface: '#1c2840',
      messageAction: '#e2e8f0'
    }
  }
]
