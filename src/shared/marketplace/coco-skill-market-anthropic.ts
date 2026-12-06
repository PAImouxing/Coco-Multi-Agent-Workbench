import type { CocoSkillMarketItem } from './coco-marketplace-types'

export const COCO_ANTHROPIC_EXTRA_SKILL_ITEMS: readonly CocoSkillMarketItem[] = [
  {
    id: 'claude-api',
    name: 'Claude API 与 SDK 权威速查',
    description: 'Anthropic 官方技能：模型 ID、定价、流式、Tool Use、MCP、缓存与迁移完整参考。',
    category: 'engineering',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/claude-api/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['claude', 'api', 'sdk', 'mcp', 'streaming'],
    iconKey: 'code'
  },
  {
    id: 'canvas-design',
    name: '海报与视觉画布设计（PNG/PDF）',
    description: 'Anthropic 官方技能：按系统设计哲学创作高质感 .png 与 .pdf 海报和视觉作品。',
    category: 'frontend',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/canvas-design/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['海报', '视觉', 'canvas', 'png', 'pdf'],
    iconKey: 'design'
  },
  {
    id: 'theme-factory',
    name: '多场景主题皮肤工坊（10 套配色）',
    description: 'Anthropic 官方技能：内置 10 套专业配色与字体主题，一键美化 PPT、报告与落地页。',
    category: 'frontend',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/theme-factory/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['theme', '主题', '配色', '排版', '设计'],
    iconKey: 'design'
  },
  {
    id: 'algorithmic-art',
    name: 'p5.js 算法艺术与参数画布',
    description: 'Anthropic 官方技能：用 p5.js + 随机种子生成可交互调参的代码艺术与动态视觉。',
    category: 'frontend',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/algorithmic-art/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['p5js', '算法艺术', '生成艺术', 'canvas'],
    iconKey: 'design'
  },
  {
    id: 'internal-comms',
    name: '企业内部沟通与汇报写作套件',
    description: 'Anthropic 官方技能：周报、3P 进展、FAQ、领导力简报等团队沟通标准模板。',
    category: 'planning',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/internal-comms/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['周报', '汇报', '沟通', '办公', '写作'],
    iconKey: 'plan'
  },
  {
    id: 'discernment-nudge',
    name: '方案风险追问与盲区校准',
    description: 'Anthropic 官方技能：产出建议、计划或方案草案后主动提示关键盲区与取舍风险。',
    category: 'planning',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/discernment-nudge/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['评审', '风险', '方案', '复盘'],
    iconKey: 'plan'
  },
  {
    id: 'slack-gif-creator',
    name: 'Slack 动态 GIF 制作与校验',
    description: 'Anthropic 官方技能：按 Slack 尺寸与体积规范生成动态 GIF 并附带校验脚本。',
    category: 'frontend',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/slack-gif-creator/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['gif', '动画', 'slack', '媒体'],
    iconKey: 'design'
  },
  {
    id: 'brand-guidelines',
    name: 'Anthropic 官方品牌视觉规范',
    description: 'Anthropic 官方技能：将 Anthropic 品牌色板与排版体系应用至各类文档与界面产物。',
    category: 'frontend',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/brand-guidelines/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['brand', '品牌', '色板', '规范'],
    iconKey: 'design'
  },
  {
    id: 'academy-guide',
    name: 'Anthropic 学院课程与教程向导',
    description: 'Anthropic 官方技能：针对 Claude 产品与开发问题匹配推荐官方课程与实战教程。',
    category: 'engineering',
    sourceRepo: 'anthropics/skills',
    repoUrl: 'https://github.com/anthropics/skills',
    rawSkillUrl:
      'https://raw.githubusercontent.com/anthropics/skills/main/skills/academy-guide/SKILL.md',
    badge: 'Anthropic 官方',
    tags: ['教程', '课程', 'claude', '学习'],
    iconKey: 'book'
  }
]
