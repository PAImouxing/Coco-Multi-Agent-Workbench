import type { CocoThemeBootConfig, CocoThemeId } from './coco-theme-types'

export const COCO_THEME_BOOT_CONFIGS: Readonly<Record<CocoThemeId, CocoThemeBootConfig>> = {
  asuka: {
    systemTag: 'EVA-02 // AFTERNOON LIGHT',
    pilotName: '明日香 · 兰格雷',
    pilotTitle: 'SECOND CHILDREN · 午后暖阳',
    confirmButtonLabel: '进入工作台',
    targetSyncPercent: 100,
    targetSyncLabel: 'SYNC 100%',
    ringColor: '#d97706',
    liquidColor: '#e11d48',
    liquidGlow: 'rgba(217, 119, 6, 0.34)',
    codeLines: [
      '// 神经链路 · 午后暖阳初始化',
      "const seed = 'eva://asuka/unit-02';",
      'await boot(seed); // editorial canvas online',
      "const photons = collect('amber', 'crimson');",
      'await light.trace({ contrast: 0.92 });',
      'face.mesh({ density: 0.36 });',
      'await scene.ready(); // workbench online'
    ],
    voice: { pitch: 1.08, rate: 1.02, synthPreset: 'asuka-pulse' },
    cues: [
      { ja: '弐号機、システム起動。', zh: '明日香主题工作台唤醒' },
      { ja: '午後の光、視界クリア。', zh: '午后暖光纸透玻璃已同步' },
      { ja: 'シンクロ率、完璧ね。', zh: '同步率校准完成' },
      { ja: '全モジュール、オールグリーン。', zh: '全模块就绪' },
      { ja: 'ワークベンチ、アクセス許可。', zh: '工作台控制权限已释放' },
      { ja: 'さあ、始めるわよ。', zh: '欢迎回到 Coco 工作台' }
    ]
  },
  miku: {
    systemTag: 'MIKU 01 // VIRTUAL & REAL',
    pilotName: '初音未来 · 虚与实',
    pilotTitle: 'VOCALOID 01 · 晴空海岸',
    confirmButtonLabel: '进入工作台',
    targetSyncPercent: 100,
    targetSyncLabel: '39.0 Hz',
    ringColor: '#0d9488',
    liquidColor: '#0284c7',
    liquidGlow: 'rgba(13, 148, 136, 0.34)',
    codeLines: [
      '// 声波海岸 · 虚与实同步',
      "const seed = 'miku://shore/39hz';",
      'await boot(seed); // acoustic glass online',
      "const wave = collect('teal', 'sky');",
      'await light.trace({ reflection: 0.88 });',
      'stage.calibrate({ freq: 39.0 });',
      'await scene.ready(); // virtual & real linked'
    ],
    voice: { pitch: 1.26, rate: 1.02, synthPreset: 'vocaloid-arp' },
    cues: [
      { ja: '虚と実、海岸ステージ起動。', zh: '初音未来 · 虚与实启动' },
      { ja: '青空と波音、同期完了。', zh: '晴空清透玻璃已同步' },
      { ja: 'サウンドチェック、問題なし。', zh: '39.0Hz 声波校准完成' },
      { ja: 'チャンネル01、接続完了。', zh: '全息通道在线' },
      { ja: 'ワークベンチ、準備オッケー。', zh: '工作台已就绪' },
      { ja: '一緒にコードを書こう。', zh: '欢迎回到 Coco 工作台' }
    ]
  },
  isekai: {
    systemTag: 'ISEKAI // CRYSTAL BLOOM',
    pilotName: '情绪 · 异世界',
    pilotTitle: 'CRYSTAL PETAL · 冰晶雪白',
    confirmButtonLabel: '进入工作台',
    targetSyncPercent: 99.6,
    targetSyncLabel: '99.6%',
    ringColor: '#0ea5e9',
    liquidColor: '#f97316',
    liquidGlow: 'rgba(14, 165, 233, 0.34)',
    codeLines: [
      '// 冰晶花瓣 · 异世界唤醒',
      "const seed = 'isekai://crystal/bloom';",
      'await boot(seed); // pure air glass online',
      "const petals = collect('azure', 'snow');",
      'await light.trace({ clarity: 0.96 });',
      'aura.settle({ warmth: 0.24 });',
      'await scene.ready(); // serenity online'
    ],
    voice: { pitch: 1.06, rate: 0.94, synthPreset: 'nerv-cold' },
    cues: [
      { ja: '異世界の光、静かに起動。', zh: '情绪 · 异世界冰晶唤醒' },
      { ja: '蒼い花びら、視界展開。', zh: '清透冰晶玻璃同步完成' },
      { ja: '呼吸とリズム、安定。', zh: '静谧氛围就绪' },
      { ja: '空間レイヤー、透明化完了。', zh: '空间透光层校准完成' },
      { ja: 'ワークベンチ、開放。', zh: '工作台已开放' },
      { ja: 'ようこそ、静かな作業空間へ。', zh: '欢迎回到 Coco 工作台' }
    ]
  },
  lucy: {
    systemTag: 'NET-LUCY // COLD MIST 77',
    pilotName: '露西 · 赛博冷雾',
    pilotTitle: 'NETRUNNER · 夜城冷雾雪夜',
    confirmButtonLabel: '接入夜城',
    targetSyncPercent: 99.4,
    targetSyncLabel: 'BREACHED',
    ringColor: '#38bdf8',
    liquidColor: '#f43f5e',
    liquidGlow: 'rgba(56, 189, 248, 0.36)',
    codeLines: [
      '// 深度潜入 · 冷雾冰墙协议',
      "const seed = 'nightcity://lucy/moon';",
      'await boot(seed); // neural matrix online',
      "const photons = collect('cyan', 'crimson');",
      'await light.trace({ mist: 0.78 });',
      'face.mesh({ density: 0.36 });',
      'await scene.ready(); // consciousness online'
    ],
    voice: { pitch: 0.94, rate: 1.04, synthPreset: 'cyber-sweep' },
    cues: [
      { ja: 'サイバーデッキ、ブート開始。', zh: '赛博冷雾接入仓启动' },
      { ja: 'ディープダイブ、神経同期。', zh: '神经链与冷雾玻璃同步中' },
      { ja: 'ルートアクセス、確保完了。', zh: '冰墙已穿透' },
      { ja: 'データストリーム、安定。', zh: '极光数据流稳定' },
      { ja: 'ローカル権限、掌握完了。', zh: '本地工作台权限接管' },
      { ja: 'ナイトシティへようこそ。', zh: '欢迎回到 Coco 工作台' }
    ]
  },
  madoka: {
    systemTag: 'LAW OF CYCLES // ASTRAL',
    pilotName: '魔法少女小圆 · 星穹',
    pilotTitle: 'ASTRAL RIBBON · 樱粉星穹',
    confirmButtonLabel: '步入星穹',
    targetSyncPercent: 100,
    targetSyncLabel: 'ETERNAL',
    ringColor: '#f472b6',
    liquidColor: '#fbbf24',
    liquidGlow: 'rgba(244, 114, 182, 0.38)',
    codeLines: [
      '// 圆环之理 · 星穹祈愿初始化',
      "const seed = 'astral://madoka/cycles';",
      'await boot(seed); // starlight matrix online',
      "const ribbons = collect('sakura', 'gold');",
      'await light.trace({ bloom: 0.85 });',
      'orbit.align({ cosmos: true });',
      'await scene.ready(); // hope online'
    ],
    voice: { pitch: 1.14, rate: 0.96, synthPreset: 'rhine-chime' },
    cues: [
      { ja: '円環の理、星穹を起動。', zh: '樱粉星穹工作台唤醒' },
      { ja: '希望の光、軌道収束。', zh: '星穹微光玻璃同步中' },
      { ja: 'リボンプロトコル、同期完了。', zh: '命运丝带光效校准完成' },
      { ja: 'すべての祈り、オンライン。', zh: '全模块就绪' },
      { ja: 'ワークベンチ、開門。', zh: '工作台已就绪' },
      { ja: 'もう何も怖くないよ。', zh: '欢迎回到 Coco 工作台' }
    ]
  },
  sora: {
    systemTag: 'SORA // AWAKENED INK',
    pilotName: 'SORA · 觉醒',
    pilotTitle: 'WALLHACK · 黑白水墨觉醒',
    confirmButtonLabel: '觉醒接入',
    targetSyncPercent: 100,
    targetSyncLabel: 'AWAKENED',
    ringColor: '#f4f4f5',
    liquidColor: '#a1a1aa',
    liquidGlow: 'rgba(244, 244, 245, 0.34)',
    codeLines: [
      '// 觉醒分镜 · 黑白极锐协议',
      "const seed = 'sora://awaken/monochrome';",
      'await boot(seed); // obsidian ink online',
      "const strokes = collect('white', 'silver');",
      'await light.trace({ edge: 0.95 });',
      'eyes.flash({ starlight: true });',
      'await scene.ready(); // awakened online'
    ],
    voice: { pitch: 0.88, rate: 0.98, synthPreset: 'electro-koto' },
    cues: [
      { ja: '覚醒プロトコル、始動。', zh: 'SORA 觉醒协议启动' },
      { ja: '白と黒の境界、展開。', zh: '极锐黑白玻璃同步完成' },
      { ja: '星芒コントラスト、最大。', zh: '高对比星芒轮廓锁定' },
      { ja: 'ノイズ除去、完了。', zh: '全通道零干扰就绪' },
      { ja: 'システム制御、解放。', zh: '工作台控制权限已释放' },
      { ja: '覚醒完了。ワークベンチ起動。', zh: '欢迎回到 Coco 工作台' }
    ]
  }
}
