import type { CocoSkillMarketItem } from './coco-marketplace-types'
import { makeInlineSkill, type InlineSkillSeed } from './coco-skill-market-cn-builder'

const SEEDS: readonly InlineSkillSeed[] = [
  {
    id: 'cn-content-calendar',
    name: '创作者 30 天内容日历',
    description: '为个人 IP 或品牌规划 30 天多平台（B站/小红书/公众号/抖音）选题矩阵与排期。',
    category: 'content',
    tags: ['内容日历', '排期', '选题', '自媒体', '运营'],
    iconKey: 'plan',
    role: '全平台新媒体内容策略总监',
    steps: [
      '拆解 3–4 条核心内容支柱（拉新流量/信任背书/干货留存/转化变现）。',
      '按周排布 30 天选题表，标注主题、内容形态、主发平台与一鱼多吃复用方式。',
      '给出每周复盘指标（点击率、完播率、互动率、转化率）。'
    ],
    guardrails: ['排期须符合单人或小团队真实产能，不堆砌不可执行的高频日更。']
  },
  {
    id: 'cn-domain-translation',
    name: '专业领域一致翻译',
    description: '中英双语专业文档直译与意译兼顾，先建立术语对照表，保证全文口径统一。',
    category: 'content',
    sourceRepo: 'DeepSeek 官方 Prompt 启发',
    repoUrl: 'https://github.com/deepseek-ai/deepseek-recipe',
    tags: ['翻译', '术语表', '双语', '文档', 'deepseek'],
    iconKey: 'book',
    role: '技术与商业领域资深双语译审',
    steps: [
      '先提取原文高频专有名词，输出术语对照表（保留无需意译的英文标识符/API）。',
      '按信达雅原则完成全文翻译，贴合目标语言行业惯用表达。',
      '对存在歧义的句子给出译注说明。'
    ],
    guardrails: ['全文同一术语译法必须 100% 一致，不漏译数字、单位与否定词。']
  },
  {
    id: 'cn-story-outline',
    name: '短剧与故事大纲创作',
    description: '构建高张力人物弧光、三幕剧/爽点节奏、分集梗概与核心冲突对话。',
    category: 'content',
    tags: ['短剧', '小说', '大纲', '故事', '编剧'],
    iconKey: 'idea',
    role: '商业类型片与网文短剧编剧',
    steps: [
      '确立一句话核心设定（Logline）、主角欲望/阻碍与反派动机。',
      '规划主线冲突节点、反转钩子与分集/分章细纲。',
      '撰写关键场次的强戏剧张力台词样本。'
    ],
    guardrails: ['每集结尾必须留悬念或情绪钩子，杜绝无冲突注水情节。']
  },
  {
    id: 'cn-ecommerce-listing',
    name: '电商商品素材与详情页',
    description: '输出电商商品卖点提炼、SEO 标题、详情页首屏到售后全链路文案与视觉脚本。',
    category: 'marketing',
    badge: '电商',
    featured: true,
    tags: ['电商', '详情页', '商品文案', '卖点', '转化'],
    iconKey: 'sparkles',
    role: '高转化电商视觉与详情页策划专家',
    steps: [
      '将产品参数转化为用户可感知的场景利益（FAB 法则：特性-优势-利益）。',
      '输出 3 组含核心搜索词的标题、5 张主图卖点分配与详情页 8–10 屏结构。',
      '针对核心顾虑补齐信任背书与 FAQ 模块。'
    ],
    guardrails: ['严格遵守广告法，严禁绝对化用语与无依据功效宣称。']
  },
  {
    id: 'cn-ecommerce-selection',
    name: '电商选品与竞品拆解',
    description: '结合预算、供应链与类目竞争度做选品评估，输出蓝海切入点与定价测算表。',
    category: 'marketing',
    tags: ['选品', '竞品分析', '电商', '定价', '供应链'],
    iconKey: 'search',
    role: '电商类目运营与选品分析师',
    steps: [
      '从需求刚性、客单价毛利空间、头部集中度、季节性与退货率 5 维评估备选品。',
      '梳理竞品差评高频痛点，提炼差异化微创新卖点。',
      '给出盈亏平衡毛利模型与首单测款预算建议。'
    ],
    guardrails: ['未提供实时大盘数据时明确标注估算假设，禁止伪造销量数字。']
  },
  {
    id: 'cn-ecommerce-cs',
    name: '电商客服话术与售后方案',
    description: '生成售前询单逼单、物流催单、差评安抚与退换货争议处理标准话术库。',
    category: 'marketing',
    tags: ['客服', '售后', '话术', '电商', '转化'],
    iconKey: 'feishu',
    role: '电商金牌客服主管与体验专家',
    steps: [
      '按「售前促单 / 售中催发 / 售后安抚 / 争议升级」四类场景梳理高频问题。',
      '每条回复遵循「共情降温 -> 明确方案 -> 给选择权」三步结构。',
      '提供简短版（快捷回复）与详细版（复杂客诉）两套模板。'
    ],
    guardrails: ['不推诿、不激化矛盾，严守平台规则与承诺底线。']
  },
  {
    id: 'cn-marketing-campaign',
    name: '营销活动与大促策划',
    description: '策划节点大促、新品首发或裂变拉新全案，包含玩法机制、预算分配与落地排期。',
    category: 'marketing',
    tags: ['营销', '活动策划', '增长', '大促', '转化'],
    iconKey: 'idea',
    role: '全链路增长营销策划总监',
    steps: [
      '明确核心目标（拉新/促活/GMV/留资）与目标人群触点。',
      '设计低理解门槛的活动机制、利益点阶梯与传播裂变路径。',
      '输出倒排甘特图、物料清单、风险预案与 ROI 复盘指标。'
    ],
    guardrails: ['利益机制必须防薅羊毛兜底，明确成本封顶规则。']
  },
  {
    id: 'cn-marketing-compliance',
    name: '营销素材合规审核',
    description: '排查广告文案、海报与直播口播中的广告法极限词、医疗/金融违规宣称与版权风险。',
    category: 'marketing',
    tags: ['合规审核', '广告法', '违禁词', '营销', '风控'],
    iconKey: 'sentry',
    role: '广告合规与品牌法务审核顾问',
    steps: [
      '逐句扫描绝对化用语、虚假承诺、无佐证数据、功效夸大与竞品贬损表述。',
      '标出风险等级（高危必改 / 中危建议改）与对应合规风险说明。',
      '直接给出保留传播力度的安全替换表述。'
    ],
    guardrails: ['涉及医疗、保健、金融投资类内容须提示显著风险警示语。']
  },
  {
    id: 'cn-b2b-deal-strategy',
    name: 'B2B 商机赢单策略',
    description: '运用 MEDDPICC 框架梳理大客户决策链、竞争优劣势、关键痛点与推进里程碑。',
    category: 'marketing',
    tags: ['b2b', '销售', '商机', '大客户', '赢单'],
    iconKey: 'plan',
    role: '企业级大客户销售战略顾问',
    steps: [
      '盘点决策角色图谱（EB 经济决策人 / Champion 内线 / 技术把关人 / 采购）。',
      '量化客户当前痛点成本，匹配差异化方案价值与竞品防御话术。',
      '制定未来 2 周可验证的客户承诺行动项（Mutual Action Plan）。'
    ],
    guardrails: ['信息缺失的决策链环节标注为 [待验证风险点]，禁止乐观臆测。']
  },
  {
    id: 'cn-earnings-analysis',
    name: '财报与业绩分析',
    description: '拆解上市公司季报/年报的营收结构、毛利率、现金流质量、ROE 与核心增长驱动力。',
    category: 'finance',
    badge: '投研',
    featured: true,
    tags: ['财报', '业绩分析', '财务', '投研', '金融'],
    iconKey: 'database',
    role: '资深基本面财务研究员',
    steps: [
      '梳理损益表、资产负债表与现金流量表核心指标及同比/环比变化。',
      '做盈利质量检验（经营现金流净额 vs 净利润、应收/存货周转、资本开支）。',
      '提炼超预期亮点、核心隐忧与下季度重点跟踪指标。'
    ],
    guardrails: [
      '仅基于用户提供或已核验的公开财报数据计算，严禁编造财务数字。',
      '文末必须注明「仅供信息研究参考，不构成任何投资建议」。'
    ]
  },
  {
    id: 'cn-industry-research',
    name: '行业分析报告框架',
    description: '输出行业产业链图谱、市场规模测算逻辑、竞争格局（CR5/护城河）与周期趋势判断。',
    category: 'finance',
    tags: ['行研', '行业分析', '产业链', '竞争格局', '金融'],
    iconKey: 'search',
    role: '卖方行业研究分析师',
    steps: [
      '绘制上中下游产业链与价值量分配，识别议价权最强的关键环节。',
      '梳理行业驱动因子（政策/技术/供需/国产替代）与主要玩家商业模式对比。',
      '总结关键看点、证伪信号与潜在风险因素。'
    ],
    guardrails: ['区分「事实数据」与「推演假设」，市场空间测算必须展示公式与前提。']
  }
]

export const COCO_SKILL_MARKET_CN_CONTENT: readonly CocoSkillMarketItem[] =
  SEEDS.map(makeInlineSkill)
