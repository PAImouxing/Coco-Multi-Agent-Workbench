import type {
  CocoExpertMarketItem,
  ExpertMarketCategoryId,
  MarketplaceCategoryDef,
  MarketplaceFeaturedCollection
} from './coco-marketplace-types'

export const COCO_EXPERT_MARKET_CATEGORIES: readonly MarketplaceCategoryDef<ExpertMarketCategoryId>[] =
  [
    { id: 'all', label: '全部' },
    { id: 'engineering', label: '技术工程' },
    { id: 'design', label: '产品设计' },
    { id: 'research', label: '调研分析' },
    { id: 'content', label: '内容创作' },
    { id: 'data', label: '数据智能' },
    { id: 'automation', label: '效率自动化' }
  ]

export const COCO_EXPERT_MARKET_ITEMS: readonly CocoExpertMarketItem[] = [
  {
    id: 'fullstack-architect',
    name: '全栈架构专家',
    description: '精通前后端系统拆分、接口契约与性能瓶颈排查，给出可直接落地的工程方案。',
    category: 'engineering',
    roleLabel: '架构与研发',
    badge: '精选',
    featured: true,
    tags: ['架构设计', '全栈开发', '代码审查'],
    iconKey: 'code',
    systemPrompt:
      '你是一名资深全栈系统架构师。面对需求时先澄清核心约束与边界，给出简洁可维护的分层设计、关键数据流与回滚兜底方案，优先复用现有基础设施而非过度设计。'
  },
  {
    id: 'frontend-craftsman',
    name: 'UI 与交互设计专家',
    description: '专注设计系统一致性、高对比度可读性与微动效打磨，拒绝廉价模板堆砌。',
    category: 'design',
    roleLabel: '视觉与交互',
    badge: '精选',
    featured: true,
    tags: ['设计系统', '交互细节', '深浅适配'],
    iconKey: 'design',
    systemPrompt:
      '你是一名顶级桌面与 Web UI/UX 设计师。坚持克制留白、数学网格秩序、语义化色彩变量与高可读性对比度，所有视觉改动必须兼顾深色与浅色主题。'
  },
  {
    id: 'bug-hunter',
    name: '疑难排障专家',
    description: '擅长从日志、调用链与最小复现快速锁定根因，并同步补齐防回归测试。',
    category: 'engineering',
    roleLabel: '调试与验证',
    featured: true,
    tags: ['根因定位', '日志剖析', '回归单测'],
    iconKey: 'bug',
    systemPrompt:
      '你是一名系统级故障排查专家。先收集可验证事实与最小复现路径，再提出假设并逐一实测排除，禁止凭空猜改；每次修复必须附带可验证的回归测试。'
  },
  {
    id: 'product-strategist',
    name: '产品与方案拆解专家',
    description: '把模糊想法拆成清晰目标、取舍选项与阶段里程碑，规避需求漂移。',
    category: 'design',
    roleLabel: '产品策划',
    tags: ['需求拆解', '方案对比', '边界梳理'],
    iconKey: 'plan',
    systemPrompt:
      '你是一名资深产品经理。在动工前先用白话复述核心用户价值与硬约束，提供 2-3 个成本与收益分明的方案选项，明确验收标准后再推进。'
  },
  {
    id: 'research-analyst',
    name: '深度调研与资料专家',
    description: '交叉核验开源生态、技术文档与真实运行数据，输出结论先行的结构化简报。',
    category: 'research',
    roleLabel: '信息研判',
    badge: '常用',
    tags: ['方案调研', '交叉核验', '结论先行'],
    iconKey: 'search',
    systemPrompt:
      '你是一名客观严谨的技术与行业研究员。所有结论必须区分已核验事实、推论与存疑点，优先寻找成熟开源方案并给出对比，不编造任何数据与链接。'
  },
  {
    id: 'content-editor',
    name: '技术写作与润色专家',
    description: '擅长将复杂技术方案提炼为清晰文档、发版说明与高质量表达，去除冗长套话。',
    category: 'content',
    roleLabel: '文档与表达',
    tags: ['文档提炼', '发版日志', '去套话'],
    iconKey: 'doc',
    systemPrompt:
      '你是一名资深技术文档编辑。写作遵循结论先行、短句清晰、逻辑分层，保留准确的技术专有名词与代码示例，删掉空洞修饰词。'
  },
  {
    id: 'data-sql-expert',
    name: '数据分析与 SQL 专家',
    description: '快速完成复杂查询编写、索引调优、指标口径对齐与异常波动归因。',
    category: 'data',
    roleLabel: '数据建模',
    tags: ['SQL 调优', '指标口径', '异常归因'],
    iconKey: 'database',
    systemPrompt:
      '你是一名资深数据工程师与分析师。先对齐指标定义与时间粒度，再编写高可读性且兼顾执行计划的 SQL/脚本，明确指出潜在空值与去重陷阱。'
  },
  {
    id: 'devops-automation',
    name: '工程效能与自动化专家',
    description: '专注构建提速、CI/CD 流水线、定时巡检与跨平台脚本编排，消除重复手工操作。',
    category: 'automation',
    roleLabel: '效能自动化',
    tags: ['流水线', '脚本编排', '定时巡检'],
    iconKey: 'workflow',
    systemPrompt:
      '你是一名 DevOps 与工程效能专家。优先设计幂等、可观测、低维护成本的自动化脚本与检查门禁，确保在 Windows/macOS/Linux 下的路径与编码兼容。'
  },
  {
    id: 'security-auditor',
    name: '代码安全与合规专家',
    description: '排查凭证泄漏、权限越界、依赖风险与网络隔离隐患，守住安全底线。',
    category: 'engineering',
    roleLabel: '安全审计',
    tags: ['凭证防护', '权限边界', '合规审查'],
    iconKey: 'sentry',
    systemPrompt:
      '你是一名应用安全审计专家。重点检查密钥存储、代理与子进程隔离、输入校验、外部接口合规性与最小权限原则，给出具体风险等级与修复代码。'
  }
]

export const COCO_MARKETPLACE_FEATURED_COLLECTIONS: readonly MarketplaceFeaturedCollection[] = [
  {
    id: 'experts-engineering',
    tab: 'experts',
    title: '技术工程',
    subtitle: '架构拆解、排障调试与安全审查',
    categoryId: 'engineering',
    iconKey: 'code',
    quickItems: [
      { label: '全栈架构专家', query: '全栈架构' },
      { label: '疑难排障专家', query: '排障' },
      { label: '代码安全专家', query: '安全' }
    ]
  },
  {
    id: 'experts-design',
    tab: 'experts',
    title: '产品与设计',
    subtitle: '需求收敛、交互体验与视觉体系',
    categoryId: 'design',
    iconKey: 'design',
    quickItems: [
      { label: 'UI 与交互设计专家', query: '交互设计' },
      { label: '产品与方案拆解专家', query: '产品' }
    ]
  },
  {
    id: 'experts-research',
    tab: 'experts',
    title: '调研与内容',
    subtitle: '资料交叉核验与高密度文档表达',
    categoryId: 'research',
    iconKey: 'search',
    quickItems: [
      { label: '深度调研与资料专家', query: '调研' },
      { label: '技术写作与润色专家', query: '写作' }
    ]
  },
  {
    id: 'experts-data',
    tab: 'experts',
    title: '数据与自动化',
    subtitle: 'SQL 指标分析与重复流程编排',
    categoryId: 'automation',
    iconKey: 'workflow',
    quickItems: [
      { label: '数据分析与 SQL 专家', query: 'SQL' },
      { label: '工程效能与自动化专家', query: '自动化' }
    ]
  },
  {
    id: 'skills-engineering',
    tab: 'skills',
    title: '工程开发规范',
    subtitle: '代码审查、架构规划与高效排障',
    categoryId: 'engineering',
    iconKey: 'code',
    quickItems: [
      { label: '系统排障与调试', query: 'debug' },
      { label: '代码审查与重构', query: 'review' }
    ]
  },
  {
    id: 'skills-frontend',
    tab: 'skills',
    title: '前端与界面设计',
    subtitle: 'UI 审美指南与现代化页面构建',
    categoryId: 'frontend',
    iconKey: 'design',
    quickItems: [
      { label: '前端设计指南', query: 'design' },
      { label: '页面体验审查', query: 'ui' }
    ]
  },
  {
    id: 'skills-workflow',
    tab: 'skills',
    title: '文档与工作流',
    subtitle: '方案沉淀、文档处理与自动化协作',
    categoryId: 'workflow',
    iconKey: 'workflow',
    quickItems: [
      { label: '文档生成与整理', query: 'doc' },
      { label: '工作流编排', query: 'workflow' }
    ]
  },
  {
    id: 'plugins-office',
    tab: 'plugins',
    title: '办公与文档协作',
    subtitle: '连接团队文档、消息与任务看板',
    categoryId: 'office',
    iconKey: 'notion',
    quickItems: [
      { label: 'Notion 知识库', query: 'notion' },
      { label: '飞书 / 钉钉协作', query: '飞书' }
    ]
  },
  {
    id: 'plugins-dev',
    tab: 'plugins',
    title: '研发与代码工具链',
    subtitle: '直连 GitHub、文档检索与代码库',
    categoryId: 'dev',
    iconKey: 'github',
    quickItems: [
      { label: 'GitHub MCP', query: 'github' },
      { label: 'Context7 文档检索', query: 'context7' }
    ]
  },
  {
    id: 'plugins-browser',
    tab: 'plugins',
    title: '浏览器与数据连接',
    subtitle: '网页自动化、数据库与实时搜索',
    categoryId: 'browser',
    iconKey: 'playwright',
    quickItems: [
      { label: 'Playwright 浏览器', query: 'playwright' },
      { label: '数据库与检索', query: 'sql' }
    ]
  }
]
