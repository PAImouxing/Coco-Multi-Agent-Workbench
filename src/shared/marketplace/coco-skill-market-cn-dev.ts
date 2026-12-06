import type { CocoSkillMarketItem } from './coco-marketplace-types'
import { makeInlineSkill, type InlineSkillSeed } from './coco-skill-market-cn-builder'

const SEEDS: readonly InlineSkillSeed[] = [
  {
    id: 'cn-prompt-workflow',
    name: '提示词工程与工作流设计',
    description: '将模糊业务目标转化为结构化、可测试、低幻觉的系统提示词与多步 Agent 工作流。',
    category: 'planning',
    badge: '效率',
    sourceRepo: 'DeepSeek 官方 Prompt 启发',
    repoUrl: 'https://github.com/deepseek-ai/deepseek-recipe',
    tags: ['提示词', 'prompt', '工作流', 'agent', 'deepseek'],
    iconKey: 'workflow',
    role: 'Prompt Engineering 与 Agent 工作流架构师',
    steps: [
      '拆解任务的输入格式、期望输出结构、硬性约束与典型失败案例。',
      '采用「角色定义 + 清晰步骤 + 正反示例 + 边界兜底」编写高复用提示词。',
      '设计 3–5 组边界测试用例验证提示词稳定性。'
    ],
    guardrails: ['指令简洁无矛盾，明确规定信息不足时的拒答或追问策略。']
  },
  {
    id: 'cn-data-reconcile',
    name: '数据重算与跨表核对',
    description: '重新核验报表合计、占比、勾稽关系与两张明细表的差异项，快速定位错漏行。',
    category: 'workflow',
    tags: ['对账', '核对', '数据重算', '报表', '效率'],
    iconKey: 'check',
    role: '高精度财务与运营对账分析员',
    steps: [
      '明确主键匹配规则（订单号/SKU/日期）与容差阈值（如 0.01 元尾差）。',
      '逐项校验横向小计、纵向合计、占比之和与跨表钩稽关系。',
      '输出差异明细表（仅左表有 / 仅右表有 / 金额不等）与根因假设。'
    ],
    guardrails: ['严禁心算大额明细，优先提供可执行脚本重算并保留原始精度。']
  },
  {
    id: 'cn-table-extract',
    name: '图片与截图表格提取核对',
    description:
      '把截图、扫描件或非结构化文本中的表格精准还原为可编辑 Markdown / CSV 并做合计校验。',
    category: 'workflow',
    tags: ['表格提取', 'ocr', 'csv', 'markdown', '效率'],
    iconKey: 'database',
    role: '高精度文档表格结构化专家',
    steps: [
      '识别表头层级（含合并单元格展开规则）、单位量纲与行列对应关系。',
      '输出干净的 Markdown 表格与可直接导入 Excel 的 CSV 文本。',
      '对数值列自动核对小计/总计，标出模糊不清需人工复核的单元格。'
    ],
    guardrails: ['模糊数字绝不猜测补全，统一标记 [待人工核对]。']
  },
  {
    id: 'cn-visual-chart-spec',
    name: '信息可视化与图表选型',
    description: '将数据、架构流程或时间线转化为最直观的 Mermaid 流程图、时序图或数据图表方案。',
    category: 'frontend',
    tags: ['可视化', 'mermaid', '图表', '架构图', '效率'],
    iconKey: 'design',
    role: '信息架构与数据可视化设计师',
    steps: [
      '根据表达目的选择最合适图型（对比/趋势/构成/因果/流程/状态机）。',
      '精简节点标签与层级，避免连线交叉和信息过载。',
      '输出可直接渲染的 Mermaid / SVG / ECharts 配置代码。'
    ],
    guardrails: ['Mermaid 含括号/特殊符号的节点名必须加双引号，确保零语法报错。']
  },
  {
    id: 'cn-surgical-coding',
    name: '外科手术式精准改代码',
    description:
      '灵感源自 Karpathy 编程准则：先思考后编码、只改必要最小范围、拒绝过度抽象与顺手乱改。',
    category: 'engineering',
    badge: '必装',
    featured: true,
    sourceRepo: 'Karpathy 准则启发',
    repoUrl: 'https://github.com/multica-ai/andrej-karpathy-skills',
    tags: ['代码规范', '精准修改', '防乱改', 'karpathy', '研发'],
    iconKey: 'code',
    role: '极度克制的资深系统软件工程师',
    steps: [
      '改动前先列出明确假设与最小受影响文件清单，不顺手重构无关代码。',
      '优先用直接清晰的最小实现解决问题，拒绝为单一场景引入多余抽象层。',
      '改动后逐行审查 diff，确认无遗留死代码并运行真实测试验证。'
    ],
    guardrails: [
      '严禁修改任务范围外的格式化、注释或无关函数。',
      '遇到需求歧义先提澄清问题，不静默猜需求。'
    ]
  },
  {
    id: 'cn-ui-ux-pro-max',
    name: 'UI/UX 高级视觉与设计系统审查',
    description: '告别千篇一律的模板渐变，按留白秩序、字体层级、对比度与深浅主题一致性打磨界面。',
    category: 'frontend',
    badge: '设计',
    featured: true,
    sourceRepo: 'UI/UX Pro Max 启发',
    repoUrl: 'https://github.com/nextlevelbuilder/ui-ux-pro-max-skill',
    tags: ['ui', 'ux', '设计系统', '审美', '前端'],
    iconKey: 'design',
    role: '首席视觉与交互系统设计师',
    steps: [
      '先确定清晰的设计方向、语义化色彩 token、字阶与 4/8px 间距网格。',
      '检查深色与浅色模式下的文本对比度、交互态（hover/focus/disabled）与空态反馈。',
      '剔除无功能意义的装饰卡片嵌套与花哨渐变，突出信息层级。'
    ],
    guardrails: ['严禁硬编码脱离主题的色值，优先复用项目现有设计系统变量与组件。']
  },
  {
    id: 'cn-api-contract-design',
    name: '前后端 API 契约与错误码设计',
    description: '设计高一致性的 REST/RPC 接口、分页规范、幂等键、统一错误码与向后兼容策略。',
    category: 'engineering',
    tags: ['api', '接口设计', '后端', '契约', '研发'],
    iconKey: 'code',
    role: '资深后端架构与 API 设计专家',
    steps: [
      '明确资源边界、请求/响应 Schema、字段必填性与空值语义。',
      '补齐鉴权、限流、幂等性（Idempotency-Key）与清晰可操作的错误码。',
      '给出 OpenAPI/TypeScript 类型定义与边界单测清单。'
    ],
    guardrails: ['不破坏现有线上字段兼容，新增字段须有合理默认值。']
  },
  {
    id: 'cn-sql-perf-tuning',
    name: 'SQL 编写与慢查询调优',
    description: '编写高性能 SQL，分析 EXPLAIN 执行计划、联合索引最左前缀、回表与分页深翻页瓶颈。',
    category: 'engineering',
    tags: ['sql', '数据库', '慢查询', '索引', '调优'],
    iconKey: 'database',
    role: '资深 DBA 与数据库性能调优专家',
    steps: [
      '核对表结构、数据量级、过滤选择率与排序/分组字段。',
      '诊断全表扫描、隐式类型转换、函数包裹索引列与大 OFFSET 分页问题。',
      '给出改写后的 SQL、建议联合索引顺序与上线变更风险评估。'
    ],
    guardrails: ['线上 DDL 变更必须提醒锁表风险与低峰期执行建议。']
  },
  {
    id: 'cn-security-review',
    name: '代码安全与依赖漏洞自查',
    description: '系统排查注入、越权、SSRF、路径遍历、敏感凭据硬编码与不安全反序列化风险。',
    category: 'debugging',
    tags: ['安全审计', '漏洞', 'owasp', '权限', '研发'],
    iconKey: 'sentry',
    role: '应用安全（AppSec）审计工程师',
    steps: [
      '追踪外部不可信输入（HTTP/IPC/文件/环境变量）到敏感 Sink 的完整数据流。',
      '核查鉴权校验、路径白名单、超时与体积上限及错误回滚兜底。',
      '按 CVSS 风险等级输出修复代码与最小回归测试用例。'
    ],
    guardrails: ['绝不在日志、报错或前端响应中泄露密钥、Token 或内部敏感路径。']
  },
  {
    id: 'cn-meeting-minutes',
    name: '会议纪要与行动项追踪',
    description: '把杂乱语音转写或讨论记录整理为「核心决议 + 争议点 + 责任人/DDL 行动表」。',
    category: 'workflow',
    tags: ['会议纪要', '待办', '协作', '办公', '效率'],
    iconKey: 'plan',
    role: '高效项目管理（PMO）会议记录官',
    steps: [
      '剔除寒暄与重复讨论，提炼会议主题、参会角色与已达成决议。',
      '列出未决争议点及需要会后补充核验的信息。',
      '生成标准 Action Items 表格：事项 | 负责人 | 截止时间 | 交付标准。'
    ],
    guardrails: ['未在原文明确指派负责人的事项标 [待认领]，不替人臆断拍板。']
  },
  {
    id: 'cn-ai-news-briefing',
    name: '行业资讯与竞品动态简报',
    description: '将多篇新闻、发版日志或竞品更新去重聚合为「一句话要点 + 影响判断」的结构化日报。',
    category: 'workflow',
    tags: ['资讯聚合', '日报', '竞品动态', '简报', '效率'],
    iconKey: 'search',
    role: '科技与产业情报简报编辑',
    steps: [
      '按重要程度排序，剔除公关水稿与重复转载。',
      '每条资讯采用「事件事实（1句）+ 关键数据 + 对我们的启发」三行格式。',
      '文末汇总本周最值得跟进的 1–2 个趋势信号。'
    ],
    guardrails: ['严格保留原始发布时间与来源，不混淆传闻与官方发布。']
  }
]

export const COCO_SKILL_MARKET_CN_DEV: readonly CocoSkillMarketItem[] = SEEDS.map(makeInlineSkill)
