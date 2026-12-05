import type { CocoThemeBootConfig } from './coco-theme-types'

export const EXTRA_COCO_THEME_BOOT_CONFIGS: Readonly<
  Record<'rhine' | 'prism' | 'raiden', CocoThemeBootConfig>
> = {
  rhine: {
    systemTag: 'RHINE LAB // ARCHIVE 0001',
    pilotName: '莱茵生命 · Rhine Lab',
    pilotTitle: 'CLEARANCE LV.3 · 哥伦比亚科研终端',
    confirmButtonLabel: '授权接入 · 进入工作台',
    targetSyncPercent: 99.7,
    targetSyncLabel: 'LV.3 OK',
    ringColor: '#e86a24',
    liquidColor: '#2d8a8a',
    liquidGlow: 'rgba(232, 106, 36, 0.34)',
    voice: { pitch: 0.9, rate: 0.92, synthPreset: 'rhine-chime' },
    cues: [
      { ja: 'ライン生命、内部端末を起動。', zh: '莱茵生命内部终端启动' },
      { ja: '生体認証および研究権限を照合中。', zh: '核验生物识别与实验权限' },
      { ja: 'サンプルアーカイブ、同期開始。', zh: '档案网格数据同步中' },
      { ja: 'クリアランスレベル三、確認完了。', zh: '权限等级 LV.3 确认通过' },
      { ja: 'セキュリティゲート、開放。', zh: '安全闸门解除 · 访问授权' },
      { ja: 'ようこそ、ライン生命ワークベンチへ。', zh: '欢迎接入莱茵生命工作台' }
    ]
  },
  prism: {
    systemTag: 'PRISM // OBSIDIAN FACET',
    pilotName: '黑曜棱镜 · Obsidian Prism',
    pilotTitle: 'OPTICAL CORE · 切面光学矩阵',
    confirmButtonLabel: '折射展开 · 进入工作台',
    targetSyncPercent: 100,
    targetSyncLabel: '300Hz OK',
    ringColor: '#3b82f6',
    liquidColor: '#8b5cf6',
    liquidGlow: 'rgba(59, 130, 246, 0.36)',
    voice: { pitch: 0.96, rate: 0.95, synthPreset: 'prism-crystal' },
    cues: [
      { ja: 'プリズム光学コア、起動開始。', zh: '棱镜光学核心启动' },
      { ja: 'オブシディアン結晶面、較正中。', zh: '黑曜石切面玻璃校准' },
      { ja: 'スペクトル波長、同期完了。', zh: '全光谱色域同步完成' },
      { ja: 'インターフェース深度、最適化確認。', zh: '视觉层级深度确认' },
      { ja: 'プリズムアクセス、認証済み。', zh: '光学工作台权限授权' },
      { ja: 'オブシディアン・プリズム、オンライン。', zh: '黑曜棱镜工作台在线' }
    ]
  },
  raiden: {
    systemTag: 'INAZUMA // EUTHIMIYA',
    pilotName: '雷电将军 · 一心净土',
    pilotTitle: 'ELECTRO ARCHON · 永恒雷鸣序列',
    confirmButtonLabel: '无想一刀 · 进入工作台',
    targetSyncPercent: 99.9,
    targetSyncLabel: '永恒 99.9%',
    ringColor: '#7c3aed',
    liquidColor: '#f59e0b',
    liquidGlow: 'rgba(124, 58, 237, 0.4)',
    voice: { pitch: 0.86, rate: 0.9, synthPreset: 'electro-koto' },
    cues: [
      { ja: '一心浄土、雷鳴の扉を開く。', zh: '一心净土 · 雷鸣之门开启' },
      { ja: '雷元素エネルギー、収束開始。', zh: '稻妻雷元素力汇聚中' },
      { ja: '三つ巴の印、同期を確認。', zh: '雷之三重巴纹同步校准' },
      { ja: '永遠の理、乱れなし。', zh: '永恒之理稳定确认' },
      { ja: '稲光、すなわち永遠なり。', zh: '稻光亦是永恒 · 访问授权' },
      { ja: '常道恢弘、鳴神永恒。', zh: '一心净土工作台在线' }
    ]
  }
}
