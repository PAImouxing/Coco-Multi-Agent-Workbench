import type {
  CocoSkillMarketItem,
  MarketplaceCategoryDef,
  SkillMarketCategoryId
} from './coco-marketplace-types'

export const COCO_SKILL_MARKET_CATEGORIES: readonly MarketplaceCategoryDef<SkillMarketCategoryId>[] =
  [
    { id: 'all', label: '精选' },
    { id: 'engineering', label: '研发工程' },
    { id: 'debugging', label: '调试与测试' },
    { id: 'documents', label: '办公文档' },
    { id: 'frontend', label: '前端与设计' },
    { id: 'planning', label: '产品与规划' },
    { id: 'workflow', label: '效率与工作流' }
  ]

export const COCO_SKILL_MARKET_ITEMS: readonly CocoSkillMarketItem[] = [
  {
    id: 'systematic-debugging',
    name: '系统化排错（4 阶段根因分析）',
    description: '强约束先复现、再定位根因、最后修复验证，彻底杜绝盲改代码。',
    category: 'debugging',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/systematic-debugging/SKILL.md',
    badge: 'Superpowers',
    featured: true,
    tags: ['debug', '排错', '根因', 'bug', 'superpowers'],
    iconKey: 'bug'
  },
  {
    id: 'test-driven-development',
    name: '测试驱动开发（TDD 红绿重构）',
    description: '严格先写失败单测、再写最小实现、最后重构，保证每次改动可自证。',
    category: 'debugging',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/test-driven-development/SKILL.md',
    badge: 'Superpowers',
    featured: true,
    tags: ['tdd', '测试', '单测', '重构', 'superpowers'],
    iconKey: 'test'
  },
  {
    id: 'verification-before-completion',
    name: '交付前硬性验证',
    description: '在宣称任务完成前强制运行真实命令与断言核验，杜绝“嘴上通过”。',
    category: 'debugging',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/verification-before-completion/SKILL.md',
    badge: 'Superpowers',
    featured: true,
    tags: ['verify', '验证', '交付', '质量'],
    iconKey: 'check'
  },
  {
    id: 'brainstorming',
    name: '需求头脑风暴与方案收敛',
    description: '写代码前通过苏格拉底式追问厘清边界、约束与取舍，避免返工。',
    category: 'planning',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/brainstorming/SKILL.md',
    badge: 'Superpowers',
    featured: true,
    tags: ['brainstorming', '需求', '设计', '规划'],
    iconKey: 'idea'
  },
  {
    id: 'writing-plans',
    name: '工程实施计划编写',
    description: '把复杂需求拆解为带文件清单、验证命令与回滚策略的可执行计划。',
    category: 'planning',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/writing-plans/SKILL.md',
    badge: 'Superpowers',
    tags: ['plan', '计划', '拆解', '架构'],
    iconKey: 'plan'
  },
  {
    id: 'executing-plans',
    name: '分批执行计划与检查点',
    description: '按阶段执行既定实施计划并在关键里程碑汇报结果与风险。',
    category: 'workflow',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/executing-plans/SKILL.md',
    tags: ['execute', '执行', '里程碑', '工作流'],
    iconKey: 'workflow'
  },
  {
    id: 'requesting-code-review',
    name: '发起高质量代码审查',
    description: '按规范整理变更范围、风险点与测试证据，提升 Code Review 效率。',
    category: 'engineering',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/requesting-code-review/SKILL.md',
    tags: ['review', '代码审查', 'pr', '质量'],
    iconKey: 'code'
  },
  {
    id: 'receiving-code-review',
    name: '理性响应代码审查意见',
    description: '先技术核验每条审查建议的合理性再落地修改，避免盲从引入新问题。',
    category: 'engineering',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/receiving-code-review/SKILL.md',
    tags: ['review', 'pr', '协作', '代码审查'],
    iconKey: 'code'
  },
  {
    id: 'using-git-worktrees',
    name: 'Git Worktree 隔离开发',
    description: '为独立功能自动创建干净的 Git Worktree 并行开发，不污染主分支。',
    category: 'workflow',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/using-git-worktrees/SKILL.md',
    tags: ['git', 'worktree', '分支', '并行'],
    iconKey: 'git'
  },
  {
    id: 'finishing-a-development-branch',
    name: '开发分支收尾与合并检查',
    description: '合回主分支前自动核验测试、清理临时分支并生成规范提交说明。',
    category: 'workflow',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/finishing-a-development-branch/SKILL.md',
    tags: ['git', 'merge', '分支', '收尾'],
    iconKey: 'git'
  },
  {
    id: 'dispatching-parallel-agents',
    name: '多代理并行派发协作',
    description: '识别互不依赖的子问题并合理拆给多个子代理并行处理，显著提速。',
    category: 'workflow',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/dispatching-parallel-agents/SKILL.md',
    tags: ['agent', '并行', '多智能体', '协作'],
    iconKey: 'workflow'
  },
  {
    id: 'writing-skills',
    name: '编写高质量 Agent Skill',
    description: '遵循渐进式披露与测试驱动原则，沉淀可复用的标准 SKILL.md。',
    category: 'engineering',
    sourceRepo: 'obra/superpowers',
    repoUrl: 'https://github.com/obra/superpowers',
    rawSkillUrl:
      'https://raw.githubusercontent.com/obra/superpowers/main/skills/writing-skills/SKILL.md',
    tags: ['skill', '提示词', '规范', '沉淀'],
    iconKey: 'book'
  },
  {
    id: 'docx',
    name: 'Word 文档（.docx）读写与排版',
    description: 'Anthropic 官方技能：创建、编辑 Word 文档，支持修订追踪与专业排版。',
    category: 'documents',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/docx/SKILL.md',
    badge: 'Anthropic 官方',
    featured: true,
    tags: ['word', 'docx', '文档', '办公', '排版'],
    iconKey: 'doc'
  },
  {
    id: 'pdf',
    name: 'PDF 解析、合并与生成',
    description: 'Anthropic 官方技能：提取 PDF 文本与表格、填写表单、拆分合并与生成报告。',
    category: 'documents',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/pdf/SKILL.md',
    badge: 'Anthropic 官方',
    featured: true,
    tags: ['pdf', '文档', '表格', '办公'],
    iconKey: 'doc'
  },
  {
    id: 'pptx',
    name: 'PPT 演示文稿生成与美化',
    description: 'Anthropic 官方技能：结构化生成演示幻灯片、版式排版与视觉检查。',
    category: 'documents',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/pptx/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['ppt', 'pptx', '幻灯片', '汇报', '办公'],
    iconKey: 'doc'
  },
  {
    id: 'xlsx',
    name: 'Excel 电子表格与公式建模',
    description: 'Anthropic 官方技能：构建带公式、样式与数据透视分析的专业 Excel 报表。',
    category: 'documents',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl: 'https://raw.githubusercontent.com/anthropics/skills/main/skills/xlsx/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['excel', 'xlsx', '表格', '财务', '办公'],
    iconKey: 'doc'
  },
  {
    id: 'frontend-design',
    name: '高质感前端界面设计',
    description: 'Anthropic 官方技能：摆脱千篇一律模板感，打造高完成度现代 Web UI。',
    category: 'frontend',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md',
    badge: 'Anthropic 官方',
    featured: true,
    tags: ['frontend', 'ui', '设计', 'css', '前端'],
    iconKey: 'design'
  },
  {
    id: 'webapp-testing',
    name: 'Web 应用端到端测试',
    description: 'Anthropic 官方技能：结合 Playwright 启动本地服务并自动截图断言验证。',
    category: 'debugging',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/webapp-testing/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['webapp', 'playwright', 'e2e', '测试'],
    iconKey: 'test'
  },
  {
    id: 'mcp-builder',
    name: 'MCP 服务器开发指南',
    description: 'Anthropic 官方技能：规范设计与实现高质量 TypeScript / Python MCP Server。',
    category: 'engineering',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/mcp-builder/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['mcp', '插件开发', 'typescript', 'python'],
    iconKey: 'code'
  },
  {
    id: 'skill-creator',
    name: 'Skill 创建与评测助手',
    description: 'Anthropic 官方技能：从零设计、编写并迭代评测你的专属 Agent Skill。',
    category: 'engineering',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/skill-creator/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['skill', 'creator', '评测', '规范'],
    iconKey: 'book'
  },
  {
    id: 'doc-coauthoring',
    name: '结构化文档共创',
    description: 'Anthropic 官方技能：分阶段与用户协作起草 PRD、技术方案与长篇文档。',
    category: 'planning',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/doc-coauthoring/SKILL.md',
    tags: ['prd', '文档', '写作', '方案'],
    iconKey: 'plan'
  },
  {
    id: 'web-artifacts-builder',
    name: '交互式 Web 成品构建器',
    description: 'Anthropic 官方技能：快速构建打包成单文件的 React + Tailwind 交互式原型。',
    category: 'frontend',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/web-artifacts-builder/SKILL.md',
    tags: ['react', 'tailwind', '原型', '前端'],
    iconKey: 'design'
  }
]
