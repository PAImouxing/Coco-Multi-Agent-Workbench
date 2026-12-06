import whaleBgVideo from '../../../../assets/coco-themes/videos/whale-bg.mp4'
import whaleBootVideo from '../../../../assets/coco-themes/videos/whale-boot.mp4'
import rainyNightVideo from '../../../../assets/coco-themes/videos/rainy-night.mp4'
import xinghaiBgVideo from '../../../../assets/coco-themes/videos/xinghai-bg.mp4'
import xinghaiBootVideo from '../../../../assets/coco-themes/videos/xinghai-boot.mp4'
import senrenVideo from '../../../../assets/coco-themes/videos/senren.mp4'
import shorekeeperVideo from '../../../../assets/coco-themes/videos/shorekeeper.mp4'
import cyberBgVideo from '../../../../assets/coco-themes/videos/cyber-bg.mp4'
import cyberBootVideo from '../../../../assets/coco-themes/videos/cyber-boot.mp4'
import silverGlassVideo from '../../../../assets/coco-themes/videos/silver-glass.mp4'

import whaleBgm from '../../../../assets/coco-themes/bgm/whale-fantasy.mp3'
import rainyBgm from '../../../../assets/coco-themes/bgm/rainy-night.mp3'
import xinghaiBgm from '../../../../assets/coco-themes/bgm/xinghai-heart.mp3'
import senrenBgm from '../../../../assets/coco-themes/bgm/whale-senren.mp3'
import shoreBgm from '../../../../assets/coco-themes/bgm/shorekeeper.mp3'
import cyberBgm from '../../../../assets/coco-themes/bgm/cyber-neon.mp3'
import silverBgm from '../../../../assets/coco-themes/bgm/silver-glass.mp3'

import type { CocoThemeId, CocoThemeStyleProfile } from './coco-theme-types'

export const COCO_THEME_STYLE_PROFILES: Readonly<Record<CocoThemeId, CocoThemeStyleProfile>> = {
  'whale-fantasy': {
    radius: '0.625rem',
    surfaceStyle: 'whale-glass',
    chromeStyle: 'whale-deep',
    fontTone: 'modern-round',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'whale-awake',
    statusBadge: '鲸鱼娘 · 深海蓝瞳',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'off',
    backdropUrl: '',
    defaultVideoUrl: whaleBgVideo,
    defaultBootVideoUrl: whaleBootVideo,
    bgmUrl: whaleBgm,
    bgmTitle: 'Crescent Moon · 深海新月',
    bootHasIndependentVideo: true,
    sparkColor: '#60a5fa',
    sparkSecondary: '#38bdf8',
    tactileBaseHz: 520
  },
  'rainy-night': {
    radius: '0.625rem',
    surfaceStyle: 'rainy-glass',
    chromeStyle: 'rainy-neon',
    fontTone: 'cyber-clean',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'rainy-open',
    statusBadge: '雨夜透明伞 · 霓虹',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'off',
    backdropUrl: '',
    defaultVideoUrl: rainyNightVideo,
    defaultBootVideoUrl: rainyNightVideo,
    bgmUrl: rainyBgm,
    bgmTitle: 'Night in Kyoto · 霓虹雨夜',
    bootHasIndependentVideo: true,
    sparkColor: '#a78bfa',
    sparkSecondary: '#38bdf8',
    tactileBaseHz: 480
  },
  'xinghai-heart': {
    radius: '0.625rem',
    surfaceStyle: 'xinghai-glass',
    chromeStyle: 'xinghai-pulse',
    fontTone: 'precision',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'xinghai-flow',
    statusBadge: '星海之心 · 蓝光',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'off',
    backdropUrl: '',
    defaultVideoUrl: xinghaiBgVideo,
    defaultBootVideoUrl: xinghaiBootVideo,
    bgmUrl: xinghaiBgm,
    bgmTitle: 'Moonshine · 星海月光',
    bootHasIndependentVideo: true,
    sparkColor: '#38bdf8',
    sparkSecondary: '#818cf8',
    tactileBaseHz: 560
  },
  'whale-senren': {
    radius: '0.75rem',
    surfaceStyle: 'senren-glass',
    chromeStyle: 'senren-bloom',
    fontTone: 'editorial-clean',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'senren-bloom',
    statusBadge: '星花觉醒 · 2K线稿',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'off',
    backdropUrl: '',
    defaultVideoUrl: senrenVideo,
    defaultBootVideoUrl: senrenVideo,
    bgmUrl: senrenBgm,
    bgmTitle: 'Otjan Bird · 星花清林',
    bgLoopStart: 5.5,
    bgLoopEnd: 11.6,
    bootHasIndependentVideo: true,
    sparkColor: '#38bdf8',
    sparkSecondary: '#34d399',
    tactileBaseHz: 600
  },
  shorekeeper: {
    radius: '0.625rem',
    surfaceStyle: 'shore-glass',
    chromeStyle: 'shore-astral',
    fontTone: 'serif-regal',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'shore-tide',
    statusBadge: '鸣潮 · 守岸人星海',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'off',
    backdropUrl: '',
    defaultVideoUrl: shorekeeperVideo,
    defaultBootVideoUrl: shorekeeperVideo,
    bgmUrl: shoreBgm,
    bgmTitle: 'Celestia · 守岸星海',
    bgLoopStart: 7.5,
    bgLoopEnd: 14.8,
    bootHasIndependentVideo: true,
    sparkColor: '#60a5fa',
    sparkSecondary: '#a78bfa',
    tactileBaseHz: 540
  },
  'cyber-neon': {
    radius: '0.5rem',
    surfaceStyle: 'cyber-glass',
    chromeStyle: 'cyber-horizon',
    fontTone: 'tactical-clean',
    displayFont: "'Geist', 'Cascadia Code', 'Segoe UI Variable', sans-serif",
    interactiveBootKind: 'cyber-pulse',
    statusBadge: '赛博紫金 · 地平线',
    defaultBootStyle: 'terminal',
    defaultExitFx: 'glitch',
    defaultResumeFx: 'off',
    backdropUrl: '',
    defaultVideoUrl: cyberBgVideo,
    defaultBootVideoUrl: cyberBootVideo,
    bgmUrl: cyberBgm,
    bgmTitle: 'Cold Brew · 赛博夜航',
    bootHasIndependentVideo: true,
    sparkColor: '#c084fc',
    sparkSecondary: '#38bdf8',
    tactileBaseHz: 440
  },
  'silver-glass': {
    radius: '0.75rem',
    surfaceStyle: 'silver-glass',
    chromeStyle: 'silver-dream',
    fontTone: 'precision',
    displayFont: "'Geist', 'Segoe UI Variable', 'PingFang SC', sans-serif",
    interactiveBootKind: 'silver-dissolve',
    statusBadge: '银发琉璃 · 4K梦境',
    defaultBootStyle: 'sync',
    defaultExitFx: 'iris',
    defaultResumeFx: 'off',
    backdropUrl: '',
    defaultVideoUrl: silverGlassVideo,
    defaultBootVideoUrl: undefined,
    bgmUrl: silverBgm,
    bgmTitle: 'Silent Wood · 静谧琉璃',
    bootHasIndependentVideo: false,
    sparkColor: '#93c5fd',
    sparkSecondary: '#e2e8f0',
    tactileBaseHz: 580
  }
}
