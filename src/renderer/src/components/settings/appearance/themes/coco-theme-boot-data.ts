import type { CocoThemeBootConfig, CocoThemeId } from './coco-theme-types'

function createBootConfig(
  systemTag: string,
  pilotName: string,
  pilotTitle: string,
  ringColor: string,
  liquidColor: string,
  liquidGlow: string,
  synthPreset: CocoThemeBootConfig['voice']['synthPreset']
): CocoThemeBootConfig {
  return {
    systemTag,
    pilotName,
    pilotTitle,
    confirmButtonLabel: '进入工作台',
    targetSyncPercent: 100,
    targetSyncLabel: 'READY',
    ringColor,
    liquidColor,
    liquidGlow,
    codeLines: [`// ${pilotName} · 动态视觉层初始化`, 'await workbench.mount();'],
    voice: { pitch: 1.04, rate: 1, synthPreset },
    cues: [
      { ja: '', zh: `${pilotName} 启动中` },
      { ja: '', zh: '动态背景层已就绪' },
      { ja: '', zh: '极透玻璃层已同步' },
      { ja: '', zh: '氛围音轨就绪' },
      { ja: '', zh: '工作台加载完成' },
      { ja: '', zh: '欢迎回到 Coco 工作台' }
    ]
  }
}

export const COCO_THEME_BOOT_CONFIGS: Readonly<Record<CocoThemeId, CocoThemeBootConfig>> = {
  'whale-fantasy': createBootConfig(
    'COCO // WHALE FANTASY',
    '鲸鱼娘 · 深海蓝瞳',
    '深海蓝瞳动态视频 + 8s 线稿觉醒',
    '#60a5fa',
    '#38bdf8',
    'rgba(56, 189, 248, 0.32)',
    'nerv-cold'
  ),
  'rainy-night': createBootConfig(
    'COCO // RAINY NIGHT',
    '雨夜透明伞 · 霓虹',
    '霓虹雨夜线稿开场动态视频',
    '#a78bfa',
    '#38bdf8',
    'rgba(167, 139, 250, 0.32)',
    'cyber-sweep'
  ),
  'xinghai-heart': createBootConfig(
    'COCO // XINGHAI HEART',
    '星海之心 · 蓝光',
    '蓝光霓虹脉动 + 流光线稿觉醒',
    '#38bdf8',
    '#818cf8',
    'rgba(56, 189, 248, 0.32)',
    'rhine-chime'
  ),
  'whale-senren': createBootConfig(
    'COCO // STARFLOWER',
    '星花觉醒 · 2K线稿',
    '星点线稿→花海睁眼独立片头',
    '#38bdf8',
    '#34d399',
    'rgba(52, 211, 153, 0.3)',
    'vocaloid-arp'
  ),
  shorekeeper: createBootConfig(
    'COCO // SHOREKEEPER',
    '鸣潮 · 守岸人星海',
    '深海星涛→守岸人 3D CG 回眸',
    '#60a5fa',
    '#a78bfa',
    'rgba(96, 165, 250, 0.32)',
    'electro-koto'
  ),
  'cyber-neon': createBootConfig(
    'COCO // CYBER HORIZON',
    '赛博紫金 · 地平线',
    '紫金脉冲启动 + 赛博网格动态',
    '#c084fc',
    '#38bdf8',
    'rgba(192, 132, 252, 0.32)',
    'cyber-sweep'
  ),
  'silver-glass': createBootConfig(
    'COCO // SILVER GLASS',
    '银发琉璃 · 4K梦境',
    '银发琉璃光影纯动态梦境',
    '#93c5fd',
    '#e2e8f0',
    'rgba(147, 197, 253, 0.3)',
    'rhine-chime'
  )
}
