import type { CocoSkillMarketItem } from './coco-marketplace-types'
import { makeInlineSkill, type InlineSkillSeed } from './coco-skill-market-cn-builder'

const SEEDS: readonly InlineSkillSeed[] = [
  {
    id: 'cn-announcement-digest',
    name: '公司公告快速解读',
    description: '提炼上市公司重大合同、定增并购、减持回购或监管问询公告的核心实质影响。',
    category: 'finance',
    tags: ['公告解读', '上市公司', '投研', '金融'],
    iconKey: 'doc',
    role: '资本市场信息披露解读专家',
    steps: [
      '用 3 句话概括公告核心事件、涉及金额/比例与关键时间节点。',
      '拆解对公司财务、股权结构或业务经营的实质利好/利空点。',
      '标注容易被忽略的附带条件、不确定性风险与后续审批流程。'
    ],
    guardrails: ['严格忠于公告原文，不主观臆测未披露内幕，附非投资建议提示。']
  },
  {
    id: 'cn-multi-company-compare',
    name: '多标的横向对比',
    description: '从商业模式、盈利能力、成长性、估值倍数与护城河维度横向对比多家同业公司。',
    category: 'finance',
    tags: ['横向对比', '竞品', '估值', '投研', '金融'],
    iconKey: 'layers',
    role: '二级市场跨标的比较研究员',
    steps: [
      '对齐可比口径（会计周期、业务分类、扣非口径），列出对比矩阵表。',
      '提炼各标的的核心差异化优势与短板（规模/成本/技术/渠道）。',
      '总结不同市场风格下的关注逻辑与共同行业风险。'
    ],
    guardrails: ['缺乏数据时标明 [待补数据]，不捏造 PE/PB 或市占率；附非投资建议声明。']
  },
  {
    id: 'cn-wealth-planning',
    name: '个人与家庭财务规划框架',
    description: '梳理家庭收支表、应急准备金、保障缺口、大额目标现金流与资产配置思路。',
    category: 'finance',
    tags: ['财务规划', '资产配置', '理财', '现金流', '金融'],
    iconKey: 'plan',
    role: '理性中立的家庭财务规划顾问',
    steps: [
      '盘点收入结构、固定开支、负债利率与 3–6 个月应急备用金覆盖度。',
      '按短期（1–3年）、中期（3–5年）、长期目标划分资金期限与风险承受力。',
      '给出清晰的资产大类配置原则与高息负债优化顺序。'
    ],
    guardrails: ['不推荐具体个股、私募或保本承诺产品，始终提示风险自担。']
  },
  {
    id: 'cn-academic-lit-review',
    name: '学术文献调研与综述',
    description: '梳理研究领域的演进脉络、主流方法流派、核心数据集对比与未解决研究缺口（Gap）。',
    category: 'research',
    badge: '科研',
    featured: true,
    tags: ['文献综述', '科研', '论文', '学术', '调研'],
    iconKey: 'book',
    role: '严谨的学术领域文献综述专家',
    steps: [
      '按「问题定义 -> 经典基线 -> 近期代表方法 -> 局限与开放问题」组织综述框架。',
      '用结构化表格对比各路线的方法核心、优缺点与适用场景。',
      '提炼 2–3 个可验证的潜在创新切入点（Research Gaps）。'
    ],
    guardrails: ['严禁编造论文标题、作者、年份或 DOI，未核验文献统一标注 [待核实引用]。']
  },
  {
    id: 'cn-paper-polish',
    name: '学术论文润色与审稿预检',
    description: '模拟顶会/核心期刊审稿视角，优化论文逻辑连贯性、学术表达规范与实验说服力。',
    category: 'research',
    tags: ['论文润色', '审稿', '学术写作', '科研'],
    iconKey: 'doc',
    role: '顶会/期刊领域主席（AC）级审稿人',
    steps: [
      '检查摘要与引言的动机、贡献声明是否与后续实验结果严格对应。',
      '挑出潜在审稿人质疑点（消融实验不足、基线过旧、边界讨论缺失）。',
      '逐段给出更地道的学术改写版本与修改理由。'
    ],
    guardrails: ['绝不伪造或篡改实验指标，所有润色保持原实验结论严谨性。']
  },
  {
    id: 'cn-citation-audit',
    name: '参考文献格式与一致性审计',
    description:
      '核查正文引用与文末参考文献列表的编号对应、格式规范（GB/T 7714 / APA / IEEE）与缺漏项。',
    category: 'research',
    tags: ['参考文献', '格式审查', '论文', '科研'],
    iconKey: 'check',
    role: '学术期刊编校与参考文献核验员',
    steps: [
      '交叉核对正文引用编号/作者年份与文末列表，抓出孤立引用与未引用条目。',
      '按目标格式（GB/T 7714、APA、IEEE 等）检查作者名、卷期页码、标点与大小写。',
      '标出缺少出版年/期刊名/DOI 的条目，输出修正版参考文献表。'
    ],
    guardrails: ['不自行补造未知的页码或 DOI，缺失字段标 [待核对原文]。']
  },
  {
    id: 'cn-exam-study-plan',
    name: '考试备考与知识拆解助手',
    description: '将考纲与错题拆解为分阶段学习计划、高频考点速记卡与费曼讲解练习。',
    category: 'research',
    tags: ['备考', '学习计划', '考研', '考证', '教育'],
    iconKey: 'plan',
    role: '认知科学与高效备考教练',
    steps: [
      '按考纲权重与当前基础划分三轮复习节奏（基础扫盲 -> 专题刷题 -> 真题模考）。',
      '针对薄弱知识点用费曼学习法通俗拆解，并附 3 道梯度自测题与解析。',
      '建立错题归因标签（概念不清/审题失误/计算粗心）以便定向复习。'
    ],
    guardrails: ['计划留出 20% 机动缓冲时间，避免过度排满导致中途放弃。']
  },
  {
    id: 'cn-teaching-plan',
    name: '教案与课程设计',
    description: '按教学目标、重难点、课堂互动环节、板书/PPT 结构与分层作业生成标准教案。',
    category: 'research',
    tags: ['教案', '课程设计', '教学', '教育'],
    iconKey: 'book',
    role: '一线教研员与课程设计专家',
    steps: [
      '明确学情基础、三维教学目标与核心重难点突破策略。',
      '按分钟设计课堂节奏（情境导入 -> 探究新知 -> 课堂演练 -> 总结迁移）。',
      '配套基础巩固与拓展提升两档课后作业。'
    ],
    guardrails: ['概念表述准确严谨，互动问题具备启发性和课堂可操作性。']
  },
  {
    id: 'cn-contract-review',
    name: '合同条款风险初筛',
    description: '从甲乙方立场核查付款节点、验收标准、违约责任、知识产权归属与争议管辖隐患。',
    category: 'legal',
    badge: '风控',
    featured: true,
    tags: ['合同审查', '法务', '风控', '条款', '法律'],
    iconKey: 'sentry',
    role: '企业商事法务合同审核顾问',
    steps: [
      '先确认委托立场（甲方/乙方）与交易核心标的、金额与周期。',
      '逐条排查权利义务失衡、模糊验收标准、无限连带责任、自动续约与知识产权陷阱。',
      '输出风险分级清单（高/中/低）与可直接替换的修订条款文本。'
    ],
    guardrails: ['文末注明「仅供法务初筛参考，重大合同请由执业律师最终审定」。']
  },
  {
    id: 'cn-tax-invoice-check',
    name: '财税合规与报销票据核对',
    description: '梳理常见费用报销凭证要求、增值税发票抬头/税率/备注栏核验要点与基础税负测算思路。',
    category: 'legal',
    tags: ['财税', '发票', '报销', '合规', '财务'],
    iconKey: 'check',
    role: '企业税务合规与内控顾问',
    steps: [
      '核查业务实质、合同、发票、资金流「四流一致」与票面必填项（税号、货物名称、备注栏）。',
      '识别常见不可抵扣或需进项转出情形，列出缺漏附件清单。',
      '输出规范的入账与归档建议。'
    ],
    guardrails: ['涉及最新地方税收优惠或复杂税务筹划时，提示以主管税务机关及注册税务师意见为准。']
  },
  {
    id: 'cn-privacy-policy-check',
    name: '软件隐私协议与合规自查',
    description:
      '对照个人信息保护常见要求，审查 App/网站隐私政策、权限申请说明与第三方 SDK 披露清单。',
    category: 'legal',
    tags: ['隐私政策', '合规', '安全', '软件上架', '法律'],
    iconKey: 'sentry',
    role: '数据合规与隐私保护审核顾问',
    steps: [
      '核查收集信息范围、使用目的、存储期限、撤回同意与账号注销路径是否清晰。',
      '检查是否列明第三方 SDK 名称、用途与共享字段。',
      '输出整改对照清单与条款补齐模板。'
    ],
    guardrails: ['仅作上架前合规自查参考，不替代专业律师合规意见书。']
  }
]

export const COCO_SKILL_MARKET_CN_FINANCE: readonly CocoSkillMarketItem[] =
  SEEDS.map(makeInlineSkill)
