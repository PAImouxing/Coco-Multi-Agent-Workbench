import { EXTRA_COCO_THEME_BOOT_CONFIGS } from './coco-theme-boot-data-extra'
import type { CocoThemeBootConfig, CocoThemeId } from './coco-theme-types'

export const COCO_THEME_BOOT_CONFIGS: Readonly<Record<CocoThemeId, CocoThemeBootConfig>> = {
  ...EXTRA_COCO_THEME_BOOT_CONFIGS,
  unit00: {
    systemTag: 'UNIT-00 // NERV PROTO',
    pilotName: '绫波丽 · 零号机',
    pilotTitle: 'FIRST CHILDREN · 冰蓝同步序列',
    confirmButtonLabel: '驾驶员确认 · 进入工作台',
    targetSyncPercent: 99.2,
    targetSyncLabel: '99.2%',
    ringColor: '#347fc3',
    liquidColor: '#f59e0b',
    liquidGlow: 'rgba(245, 158, 11, 0.35)',
    voice: { pitch: 0.92, rate: 0.88, synthPreset: 'nerv-cold' },
    cues: [
      { ja: 'システム起動。零号機リンク開始。', zh: '零号机系统启动' },
      { ja: 'LCL、循環注入開始。', zh: 'LCL 循环注入中' },
      { ja: 'パイロット、シンクロ開始。', zh: '开始驾驶员同步' },
      { ja: '同期率、正常値を確認。', zh: '驾驶员同步确认' },
      { ja: 'アクセス許可。安全ロック解除。', zh: '访问已授权' },
      { ja: 'システム、オンライン。', zh: '零号机工作台在线' }
    ]
  },
  miku: {
    systemTag: 'CV-01 // CRYPTON LIVE',
    pilotName: '初音未来 · Miku 01',
    pilotTitle: 'VOCALOID 01 · 苍青声波核心',
    confirmButtonLabel: '连接舞台 · 进入工作台',
    targetSyncPercent: 100,
    targetSyncLabel: '39.39 → 100%',
    ringColor: '#39c5bb',
    liquidColor: '#e6007e',
    liquidGlow: 'rgba(57, 197, 187, 0.38)',
    voice: { pitch: 1.32, rate: 1.08, synthPreset: 'vocaloid-arp' },
    cues: [
      { ja: 'ミク、システム起動だよ。', zh: '声源模块启动' },
      { ja: '音声モジュール、チューニング開始。', zh: '苍青音高校准中' },
      { ja: 'ビートシンクロ、三十九パーセント突破。', zh: '节拍同步 39.39%' },
      { ja: 'ステージリンク、確認完了。', zh: '舞台频谱链接确认' },
      { ja: 'ライブアクセス、承認されました。', zh: '演唱权限已授权' },
      { ja: 'オールシステム、オンライン。歌おう。', zh: 'LIVE WORKBENCH 在线' }
    ]
  },
  unit02: {
    systemTag: 'UNIT-02 // NERV EURO',
    pilotName: '明日香 · 贰号机',
    pilotTitle: 'SECOND CHILDREN · 炽红警戒模式',
    confirmButtonLabel: '全速同步 · 进入工作台',
    targetSyncPercent: 99.6,
    targetSyncLabel: '99.6%',
    ringColor: '#d93829',
    liquidColor: '#f97316',
    liquidGlow: 'rgba(217, 56, 41, 0.38)',
    voice: { pitch: 1.12, rate: 1.12, synthPreset: 'nerv-alert' },
    cues: [
      { ja: '弐号機、システム起動。', zh: '贰号机系统启动' },
      { ja: 'ドイツ語思考インターフェース、接続。', zh: '思考接口高速接通' },
      { ja: 'シンクロ率、急上昇中。', zh: '同步率极速攀升' },
      { ja: 'パイロット同期、完璧ね。', zh: '驾驶员同步确认' },
      { ja: 'コードレッド解除、アクセス許可。', zh: '警戒解除 · 访问授权' },
      { ja: '弐号機、オールグリーン。行くわよ。', zh: '贰号机工作台在线' }
    ]
  },
  unit01: {
    systemTag: 'UNIT-01 // NERV TEST',
    pilotName: '初号机 · 紫绿机甲',
    pilotTitle: 'TEST TYPE · 暴走同步协议',
    confirmButtonLabel: '解除拘束 · 进入工作台',
    targetSyncPercent: 100,
    targetSyncLabel: '400.0%',
    ringColor: '#7c3aed',
    liquidColor: '#22c55e',
    liquidGlow: 'rgba(34, 197, 94, 0.42)',
    voice: { pitch: 0.96, rate: 0.98, synthPreset: 'eva-berserk' },
    cues: [
      { ja: '初号機、起動シークエンス開始。', zh: '初号机启动序列激活' },
      { ja: 'アンビリカルケーブル、電力供給正常。', zh: '脐带电缆供电稳定' },
      { ja: '神経接続、シンクロ開始。', zh: '神经连接同步中' },
      { ja: '同期率、限界値突破。', zh: '同步率突破阈值' },
      { ja: '拘束具、第一段階解除。', zh: '拘束器解除 · 访问授权' },
      { ja: '初号機、作戦行動可能。', zh: '初号机工作台在线' }
    ]
  },
  frieren: {
    systemTag: 'MAGE-00 // AUREOLE ARCHIVE',
    pilotName: '芙莉莲 · 苍月魔法',
    pilotTitle: 'GREAT MAGE · 苍月草魔导书库',
    confirmButtonLabel: '展开魔导书 · 进入工作台',
    targetSyncPercent: 99.8,
    targetSyncLabel: '99.8%',
    ringColor: '#5b8fd9',
    liquidColor: '#c59b43',
    liquidGlow: 'rgba(197, 155, 67, 0.36)',
    voice: { pitch: 0.88, rate: 0.84, synthPreset: 'arcane-harp' },
    cues: [
      { ja: '魔導書アーカイブ、展開します。', zh: '魔导书库展开' },
      { ja: '蒼月草の魔力、収束中。', zh: '苍月草魔力汇聚中' },
      { ja: '魔力制限、静かに同期。', zh: '魔力共鸣同步' },
      { ja: '術式回路、安定を確認。', zh: '魔法阵回路确认' },
      { ja: '書庫へのアクセス、許可されました。', zh: '魔导权限已授权' },
      { ja: '旅の支度、整ったよ。', zh: '魔导工作台在线' }
    ]
  },
  zerotwo: {
    systemTag: 'CODE:002 // STRELIZIA',
    pilotName: '02 · 绯红樱刃',
    pilotTitle: 'CODE 002 · 鹤望兰神经链接',
    confirmButtonLabel: '搭档确认 · 进入工作台',
    targetSyncPercent: 99.9,
    targetSyncLabel: '99.9%',
    ringColor: '#f43f7f',
    liquidColor: '#e11d48',
    liquidGlow: 'rgba(244, 63, 127, 0.42)',
    voice: { pitch: 1.06, rate: 1, synthPreset: 'franxx-pulse' },
    cues: [
      { ja: 'コードゼロゼロツー、起動するよ。', zh: 'Code:002 系统唤醒' },
      { ja: 'ストレリチア、神経リンク開始。', zh: '鹤望兰神经接入' },
      { ja: 'ダーリン、シンクロ合わせて。', zh: '双人同步率校准' },
      { ja: 'ポジティブ接続、確認完了。', zh: '神经连接确认' },
      { ja: 'スタンピード制御、承認済み。', zh: '驾驶权限已授权' },
      { ja: '準備完了。行こう、ダーリン。', zh: '绯红工作台在线' }
    ]
  },
  rem: {
    systemTag: 'MAID-REM // ROSWAAL NIGHT',
    pilotName: '雷姆 · 冰蓝星夜',
    pilotTitle: 'BLUE STAR · 霜雪守护序列',
    confirmButtonLabel: '从零开始 · 进入工作台',
    targetSyncPercent: 99.5,
    targetSyncLabel: '99.5%',
    ringColor: '#38bdf8',
    liquidColor: '#f472b6',
    liquidGlow: 'rgba(56, 189, 248, 0.36)',
    voice: { pitch: 1.18, rate: 0.96, synthPreset: 'frost-chime' },
    cues: [
      { ja: 'レム、システムを起動いたします。', zh: '星夜系统启动' },
      { ja: '氷晶マナ、循環開始です。', zh: '冰晶魔力循环注入' },
      { ja: '星夜のリンク、同期中です。', zh: '星夜守望同步中' },
      { ja: 'ゼロからの再起動、確認しました。', zh: '从零同步确认' },
      { ja: 'すべての権限、ご主人様へ開放。', zh: '工作区权限已授权' },
      { ja: '準備万端です。お任せください。', zh: '冰蓝工作台在线' }
    ]
  },
  lucy: {
    systemTag: 'NET-LUCY // NIGHT CITY',
    pilotName: '露西 · 赛博夜城',
    pilotTitle: 'NETRUNNER · 深度潜入协议',
    confirmButtonLabel: '接入义体 · 进入工作台',
    targetSyncPercent: 99.4,
    targetSyncLabel: '99.4%',
    ringColor: '#00e5ff',
    liquidColor: '#ff2a85',
    liquidGlow: 'rgba(0, 229, 255, 0.42)',
    voice: { pitch: 0.94, rate: 1.04, synthPreset: 'cyber-sweep' },
    cues: [
      { ja: 'サイバーデッキ、ブート開始。', zh: '赛博接入仓启动' },
      { ja: 'アイスブレイカー、展開中。', zh: '冰墙穿透协议加载' },
      { ja: 'ディープダイブ、神経同期。', zh: '深度潜入同步中' },
      { ja: 'ブラックウォール境界、安定。', zh: '黑墙边界稳定确认' },
      { ja: 'ルートアクセス、オーバーライド完了。', zh: '根权限覆盖授权' },
      { ja: 'ネットランナー、オンライン。', zh: '夜城终端已上线' }
    ]
  },
  gojo: {
    systemTag: 'SATORU // INFINITE VOID',
    pilotName: '五条悟 · 无量空处',
    pilotTitle: 'SIX EYES · 无下限领域核心',
    confirmButtonLabel: '领域展开 · 进入工作台',
    targetSyncPercent: 99.9,
    targetSyncLabel: '∞ (99.9%)',
    ringColor: '#2563eb',
    liquidColor: '#9333ea',
    liquidGlow: 'rgba(147, 51, 234, 0.42)',
    voice: { pitch: 0.78, rate: 0.96, synthPreset: 'domain-bell' },
    cues: [
      { ja: '呪力コア、起動。まあ任せてよ。', zh: '咒力核心启动' },
      { ja: '無下限術式、出力安定。', zh: '无下限术式展开' },
      { ja: '六眼スキャン、全データ同期。', zh: '六眼全维度观测同步' },
      { ja: '蒼と赫、バランス確認。', zh: '苍与赫共鸣确认' },
      { ja: '領域展開、無量空処。', zh: '领域展开 · 权限授权' },
      { ja: '大丈夫、僕最強だから。', zh: '无量空处工作台在线' }
    ]
  }
}
