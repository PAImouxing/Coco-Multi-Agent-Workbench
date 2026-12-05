import type { CocoThemeBootConfig, CocoThemeId } from './coco-theme-types'

export const COCO_THEME_BOOT_CONFIGS: Readonly<Record<CocoThemeId, CocoThemeBootConfig>> = {
  unit00: {
    systemTag: 'NERV // UNIT-00 PROTO',
    pilotName: '绫波丽 · 零号机',
    pilotTitle: 'FIRST CHILDREN · 神经同步交互台',
    confirmButtonLabel: '驾驶员确认 · 进入工作台',
    targetSyncPercent: 99.2,
    targetSyncLabel: '99.2%',
    ringColor: '#1d72c2',
    liquidColor: '#e86a24',
    liquidGlow: 'rgba(29, 114, 194, 0.35)',
    voice: { pitch: 1.05, rate: 0.94, synthPreset: 'nerv-cold' },
    cues: [
      { ja: 'システム起動。零号機、接続準備。', zh: '零号机精密终端已唤醒' },
      { ja: 'LCL加圧完了。神経回路、安定。', zh: '拖动滑块或点亮节点完成同步校准' },
      { ja: 'シンクロ率測定中。異常なし。', zh: '同步率校准中 · 神经波形稳定' },
      { ja: 'パイロット認証、承認されました。', zh: '驾驶员身份校验通过' },
      { ja: 'ローカル権限、アクセス許可。', zh: '工作台控制权限已释放' },
      { ja: '準備完了。ワークベンチ、オンライン。', zh: '零号机工作台已就绪' }
    ]
  },
  rhine: {
    systemTag: 'RHINE LAB // ARCHIVE 0001',
    pilotName: '莱茵生命 · Rhine Lab',
    pilotTitle: 'CLEARANCE LV.3 · 权限核验终端',
    confirmButtonLabel: '开启闸门 · 进入工作台',
    targetSyncPercent: 99.7,
    targetSyncLabel: 'LV.3 OK',
    ringColor: '#df5c16',
    liquidColor: '#1e7e7e',
    liquidGlow: 'rgba(223, 92, 22, 0.32)',
    voice: { pitch: 0.9, rate: 0.92, synthPreset: 'rhine-chime' },
    cues: [
      { ja: 'ライン生命、内部端末を起動。', zh: '莱茵生命内部终端已上线' },
      { ja: '研究モジュールを順次認証してください。', zh: '点击点亮全部 4 项科研模块完成核验' },
      { ja: 'サンプルアーカイブ、同期開始。', zh: '档案网格数据同步中' },
      { ja: 'クリアランスレベル三、確認完了。', zh: '权限等级 LV.3 确认通过' },
      { ja: 'セキュリティゲート、開放。', zh: '安全闸门解除 · 访问授权' },
      { ja: 'ようこそ、ライン生命ワークベンチへ。', zh: '欢迎接入莱茵生命工作台' }
    ]
  },
  unit01: {
    systemTag: 'NERV // MAGI CONSENSUS',
    pilotName: 'NERV · 初号机 MAGI',
    pilotTitle: 'MELCHIOR · BALTHASAR · CASPER',
    confirmButtonLabel: '全票通过 · 进入指挥台',
    targetSyncPercent: 400,
    targetSyncLabel: 'APPROVED',
    ringColor: '#4ade80',
    liquidColor: '#ff9830',
    liquidGlow: 'rgba(74, 222, 128, 0.42)',
    voice: { pitch: 0.92, rate: 0.98, synthPreset: 'eva-berserk' },
    cues: [
      { ja: 'マギシステム起動。決議プロトコル開始。', zh: 'MAGI 三联超算系统已上线' },
      { ja: '三基のコアを順次承認してください。', zh: '请依次点击三基核心投出同意票' },
      { ja: 'メルキオール・バルタザール、応答正常。', zh: '决裁核心同步响应中' },
      { ja: '全コア承認。リミッター解除。', zh: '三票全票 APPROVED · 约束解除' },
      { ja: 'エントリープラグ、接続完了。', zh: '初号机作战权限已释放' },
      { ja: '発進準備完了。目標を確認。', zh: 'NERV 指挥工作台在线' }
    ]
  },
  lucy: {
    systemTag: 'NET-LUCY // BREACH PROTOCOL',
    pilotName: '露西 · 赛博 2077',
    pilotTitle: 'NETRUNNER · 冰墙破解交互台',
    confirmButtonLabel: '突破冰墙 · 接入夜城',
    targetSyncPercent: 99.4,
    targetSyncLabel: 'BREACHED',
    ringColor: '#00f0ff',
    liquidColor: '#ff007f',
    liquidGlow: 'rgba(0, 240, 255, 0.42)',
    voice: { pitch: 0.94, rate: 1.04, synthPreset: 'cyber-sweep' },
    cues: [
      { ja: 'サイバーデッキ、ブート開始。', zh: '赛博接入仓启动 · 扫描目标冰墙' },
      { ja: 'ブリーチコードを選択して突破して。', zh: '按序点击高亮黑客代码格完成入侵' },
      { ja: 'ディープダイブ、神経同期。', zh: '深度潜入神经链同步中' },
      { ja: 'ルートアクセス、確保完了。', zh: '冰墙已穿透 · Root 权限到手' },
      { ja: 'ローカルシステム、完全掌握。', zh: '夜之城终端权限已接管' },
      { ja: '準備完了。ナイトシティへようこそ。', zh: '欢迎回到夜之城工作台' }
    ]
  },
  miku: {
    systemTag: 'VOCALOID 01 // STAGE LIVE',
    pilotName: '初音未来 · Miku 01',
    pilotTitle: 'CV-01 · 电子音阶舞台启动台',
    confirmButtonLabel: '音轨就绪 · 点亮舞台',
    targetSyncPercent: 100,
    targetSyncLabel: '39 LIVE!',
    ringColor: '#39c5bb',
    liquidColor: '#ff2e88',
    liquidGlow: 'rgba(57, 197, 187, 0.45)',
    voice: { pitch: 1.32, rate: 1.04, synthPreset: 'vocaloid-arp' },
    cues: [
      { ja: 'ミク、システム起動するよ！', zh: '初音未来 01 号舞台系统启动！' },
      {
        ja: '四つのキーを鳴らしてステージを開こう！',
        zh: '点击下方 4 颗发光琴键弹奏音阶点亮舞台！'
      },
      { ja: 'サウンドチェック、完璧だよ！', zh: '声波频谱与节拍同步中' },
      { ja: 'ライブステージ、オールグリーン！', zh: '全息舞台灯光已全部点亮' },
      { ja: '開発セッション、準備オッケー！', zh: '舞台控制权限已就绪' },
      { ja: 'さあ、一緒にコードを書こう！', zh: '来吧，一起开始编码演出！' }
    ]
  },
  raiden: {
    systemTag: 'INAZUMA // EUTHIMIYA',
    pilotName: '雷电将军 · 一心净土',
    pilotTitle: 'ELECTRO ARCHON · 雷之三重巴纹',
    confirmButtonLabel: '无想一刀 · 步入净土',
    targetSyncPercent: 99.9,
    targetSyncLabel: '永恒 99.9%',
    ringColor: '#c084fc',
    liquidColor: '#e5b84b',
    liquidGlow: 'rgba(192, 132, 252, 0.42)',
    voice: { pitch: 0.86, rate: 0.9, synthPreset: 'electro-koto' },
    cues: [
      { ja: '一心浄土、雷鳴の扉を開く。', zh: '一心净土 · 雷鸣之门开启' },
      { ja: '三つの巴紋を灯し、永遠を刻め。', zh: '依次点亮 3 枚雷之巴纹印记汇聚雷光' },
      { ja: '雷元素エネルギー、収束完了。', zh: '稻妻雷元素力汇聚完成' },
      { ja: '永遠の理、乱れなし。', zh: '永恒之理稳定确认' },
      { ja: '稲光、すなわち永遠なり。', zh: '稻光亦是永恒 · 访问授权' },
      { ja: '常道恢弘、鳴神永恒。', zh: '一心净土工作台在线' }
    ]
  }
}
