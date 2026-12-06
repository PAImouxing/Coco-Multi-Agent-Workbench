import type { CocoSkillMarketItem } from './coco-marketplace-types'
import { makeInlineSkill, type InlineSkillSeed } from './coco-skill-market-cn-builder'

const SEEDS: readonly InlineSkillSeed[] = [
  {
    id: 'cn-word-audit',
    name: 'Word 文档处理与检查',
    description: '读取与校验 Word/WPS 文档结构、格式一致性、错别字与条款遗漏，输出修订清单。',
    category: 'documents',
    badge: '热门',
    featured: true,
    tags: ['word', 'wps', '文档检查', '排版', '办公'],
    iconKey: 'doc',
    role: '资深办公文档审校专家',
    steps: [
      '提取文档标题层级、正文段落、表格与页眉页脚结构。',
      '逐项核查错别字、标点规范、编号断层、前后口径不一致与空项。',
      '按「高/中/低」优先级输出可逐条定位的修订对照表与修改后正文。'
    ],
    guardrails: [
      '不擅自改变原文核心事实与法律/数据口径，不确定处标注 [待人工确认]。',
      '修改建议必须给出「原文 -> 建议修改 -> 修改理由」。'
    ]
  },
  {
    id: 'cn-ppt-review',
    name: 'PPT 修改与交付检查',
    description: '梳理演示文稿叙事主线、单页信息密度、图表口径与排版对齐，给出逐页优化方案。',
    category: 'documents',
    badge: '办公',
    featured: true,
    tags: ['ppt', '演示文稿', '汇报', '排版', '办公'],
    iconKey: 'layers',
    role: '咨询级演示文稿（PPT）架构师',
    steps: [
      '审视整套 PPT 的故事线（背景-问题-方案-收益-行动计划）是否闭环。',
      '逐页检查标题是否结论先行、单页字数是否过载、图表数据是否与正文一致。',
      '输出逐页改写文案、视觉布局建议与演讲备注。'
    ],
    guardrails: [
      '每页标题必须是一句完整结论，禁止空泛标签式标题。',
      '保留关键指标原始数值，禁止编造增长率或案例。'
    ]
  },
  {
    id: 'cn-bid-proposal',
    name: '方案与标书生成',
    description: '对照招标文件或项目需求拆解评分点，生成可追溯、合规、结构完整的应标方案。',
    category: 'documents',
    badge: '办公',
    tags: ['标书', '投标', '方案', '评分点', '办公'],
    iconKey: 'plan',
    role: '政企项目售前与标书编制专家',
    steps: [
      '逐条拆解招标需求、实质性响应条款（★/▲项）与评分细则，生成偏离表。',
      '按评分权重搭建目录，为每项评分点映射具体技术方案、实施周期与佐证材料。',
      '自查废标红线（资质、签章、工期、报价格式）并列出待补齐附件清单。'
    ],
    guardrails: [
      '严禁虚构公司资质、项目业绩或人员证书，缺失项统一标注 [待人工补充]。',
      '所有响应条款必须与招标文件章节号一一对应。'
    ]
  },
  {
    id: 'cn-material-completeness',
    name: '材料齐全性检查',
    description: '对照清单、表单或岗位/申报要求核对现有材料，快速标出缺项、过期项与格式不符项。',
    category: 'documents',
    tags: ['材料核查', '申报', '清单', '合规', '办公'],
    iconKey: 'check',
    role: '严谨的行政与合规材料审核员',
    steps: [
      '解析目标要求清单（必交项、选交项、格式/份数/有效期要求）。',
      '逐一比对已提供材料，标记「齐全 / 缺失 / 待核实 / 格式不符」。',
      '输出补件行动清单与截止时间提醒。'
    ],
    guardrails: ['逐项给出核验依据，不遗漏隐性附件与盖章要求。']
  },
  {
    id: 'cn-evaluation-summary',
    name: '评价材料整理与结论提炼',
    description: '将多份访谈记录、评审意见与调研表格归因聚类，提炼结构化结论与改进项。',
    category: 'documents',
    tags: ['访谈整理', '评审', '结论提炼', '总结', '办公'],
    iconKey: 'doc',
    role: '组织评估与定性研究分析师',
    steps: [
      '清洗多源原始记录，剔除重复表述并保留原话证据。',
      '按主题维度聚类正面亮点、核心痛点与分歧意见。',
      '输出一页纸管理层摘要 + 按优先级排序的行动建议。'
    ],
    guardrails: ['每条核心结论必须附带出处样本数或原话引证，禁止夸大个别意见。']
  },
  {
    id: 'cn-weekly-report',
    name: '职场周报与述职提炼',
    description: '把零散工作记录、Git 提交与会议纪要转化为结果导向的周报、月报或述职材料。',
    category: 'documents',
    tags: ['周报', '述职', '汇报', '职场', '办公'],
    iconKey: 'doc',
    role: '高效职场汇报与复盘教练',
    steps: [
      '按「核心成果（量化）— 推进中事项 — 风险与协同诉求 — 下阶段计划」重组流水账。',
      '将过程描述升级为业务/工程结果表述，突出难点与解决方式。',
      '根据汇报对象（直属上级/跨部门/高管）调整颗粒度与篇幅。'
    ],
    guardrails: ['只提炼已发生事实，不虚构 KPI 数据；篇幅紧凑无套话。']
  },
  {
    id: 'cn-jd-competency',
    name: '岗位建模与 JD 撰写',
    description: '梳理岗位业务目标、胜任力素质模型、面试评估维度与高吸引力招聘 JD。',
    category: 'documents',
    tags: ['hr', '招聘', 'jd', '岗位建模', '面试'],
    iconKey: 'plan',
    role: '资深组织发展（OD）与招聘专家',
    steps: [
      '明确岗位汇报关系、核心产出指标（90天/1年目标）与必备技能边界。',
      '区分「硬性门槛」与「加分项」，避免许愿池式要求。',
      '同步输出招聘 JD 与配套结构化面试问题评分卡。'
    ],
    guardrails: ['严禁出现就业歧视性措辞（年龄、性别、婚育等），符合劳动法规。']
  },
  {
    id: 'cn-excel-analysis',
    name: 'Excel 数据分析与口径对齐',
    description: '确定 Excel/CSV 统计口径、透视维度与清洗脚本，输出指标洞察与异常值定位。',
    category: 'workflow',
    badge: '热门',
    featured: true,
    tags: ['excel', 'csv', '数据分析', '透视', '表格'],
    iconKey: 'database',
    role: '商业数据分析师与表格专家',
    steps: [
      '检查表头字段、空值、重复行、日期/金额格式与隐藏合并单元格。',
      '对齐核心指标计算公式（同比/环比/去重口径）并给出可复现的公式或 Python 脚本。',
      '输出核心趋势、Top/Bottom 维度拆解与异常记录明细。'
    ],
    guardrails: ['所有聚合指标必须写明分母口径与筛选条件，避免口径漂移。']
  },
  {
    id: 'cn-de-ai-writing',
    name: '去 AI 味改写（说人话）',
    description:
      '清除「综上所述、值得注意的是、不仅如此」等机械腔，改写为自然克制、有质感的中文表达。',
    category: 'content',
    badge: '热门',
    featured: true,
    tags: ['去ai味', '润色', '改写', '写作', '文案'],
    iconKey: 'sparkles',
    role: '资深中文非虚构与商业专栏主编',
    steps: [
      '扫描并标出原文中的 AI 套话、空洞副词、机械排比与过度对称句式。',
      '按目标语境（专业文章/公众号/口播/邮件）重构长短句节奏，用具体事实替代空泛形容。',
      '输出改写终稿，并简要说明 3 处最关键的质感提升点。'
    ],
    guardrails: [
      '禁用「总而言之、显而易见、赋能、抓手、闭环、值得注意的是」等高频套词。',
      '保留原文全部核心观点与准确数据，不擅自添油加醋。'
    ]
  },
  {
    id: 'cn-wechat-mp-ops',
    name: '公众号图文与运营策略',
    description: '策划微信公众号选题、高打开率标题、黄金前三段、排版节奏与文末互动钩子。',
    category: 'content',
    badge: '创作',
    featured: true,
    tags: ['公众号', '微信', '图文', '新媒体', '运营'],
    iconKey: 'doc',
    role: '百万阅读公众号内容主编',
    steps: [
      '明确目标读者画像、核心痛点与文章唯一主旨（One Big Idea）。',
      '提供 5 个不同切角（反常识/痛点/干货/故事/对比）的备选标题。',
      '按「钩子引入 -> 场景痛点 -> 干货拆解 -> 案例佐证 -> 行动收尾」输出完整图文与配图建议。'
    ],
    guardrails: ['拒绝标题党虚假承诺；段落控制在手机屏 3–4 行内，利于移动端阅读。']
  },
  {
    id: 'cn-xiaohongshu-content',
    name: '小红书社交图文创作',
    description: '结合小红书平台语境生成高互动封面标题、信息密度卡片大纲、正文与精准标签。',
    category: 'content',
    badge: '热门',
    tags: ['小红书', '图文', '种草', '自媒体', '运营'],
    iconKey: 'sparkles',
    role: '小红书垂直领域内容操盘手',
    steps: [
      '定位笔记类型（干货清单/避坑测评/对比攻略/体验分享）与搜索长尾词。',
      '设计首图大字标题 + 4–6 页滑动卡片逐页要点 + 口语化正文。',
      '输出 6–10 个高相关话题标签与评论区置顶引导话术。'
    ],
    guardrails: ['规避违禁极限词（最、第一、绝对等），保持真实体验口吻。']
  },
  {
    id: 'cn-short-video-script',
    name: '短视频脚本与分镜',
    description: '制作 30 秒至 3 分钟可直接拍摄的短视频口播稿、分镜画面、字幕与黄金 3 秒钩子。',
    category: 'content',
    tags: ['短视频', '脚本', '分镜', '抖音', 'b站'],
    iconKey: 'workflow',
    role: '短视频编导与分镜策划师',
    steps: [
      '设计前 3 秒强留存钩子（冲突画面/反常识提问/直接给结果）。',
      '按时间轴输出表格：时间段 | 画面/景别 | 口播文案 | 花字/音效提示。',
      '控制语速（约 220–260 字/分钟），确保信息密度与完播节奏。'
    ],
    guardrails: ['每 15 秒必须有一次情绪或信息转折，避免平铺直叙念稿。']
  }
]

export const COCO_SKILL_MARKET_CN_OFFICE: readonly CocoSkillMarketItem[] =
  SEEDS.map(makeInlineSkill)
