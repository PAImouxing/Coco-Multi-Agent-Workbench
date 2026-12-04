export const COCO_MULTI_MODEL_TEAM_SKILL_ID = 'coco-multi-model-team'

export type MultiModelTeamTemplateId = 'tri-model-gold' | 'dual-model-practical' | 'custom'
export type MultiModelReviewDepth = 'high' | 'xhigh'

export type MultiModelTeamPreset = {
  templateId: MultiModelTeamTemplateId
  commanderAgent: string
  advisorAgent: string
  executorAgent: string
  dualDraftPlans: boolean
  advisorCopyReview: boolean
  twoTierCodeReview: boolean
  maxReviewRounds: number
  defaultReviewDepth: MultiModelReviewDepth
  hardenMistakesIntoChecks: boolean
}

export type MultiModelTeamAgentOption = {
  id: string
  label: string
  strength: string
}

export const MULTI_MODEL_AGENT_OPTIONS: readonly MultiModelTeamAgentOption[] = [
  {
    id: 'claude',
    label: 'Claude Code',
    strength: '沟通主动、审美与 Harness 极强，适合总指挥与前端验收'
  },
  {
    id: 'antigravity',
    label: 'Antigravity (Gemini)',
    strength: '最会聊、创意与文案极佳，适合军师顾问或平替总指挥'
  },
  {
    id: 'codex',
    label: 'Codex (GPT)',
    strength: '极其严谨细致，适合后端硬活、浏览器操控与严格代码审查'
  },
  { id: 'gemini', label: 'Gemini CLI', strength: '长上下文检索与多维度头脑风暴，适合只读军师顾问' },
  {
    id: 'opencode',
    label: 'OpenCode',
    strength: '支持自由接入国产/自定义大模型，灵活适配任意岗位'
  },
  { id: 'cursor', label: 'Cursor Agent', strength: '多模型路由灵活，适合日常协作与快速迭代' },
  { id: 'aider', label: 'Aider', strength: 'Git diff 精确控制，适合独立后端模块实现' }
]

export type MultiModelTeamTemplateDef = {
  id: Exclude<MultiModelTeamTemplateId, 'custom'>
  name: string
  tagline: string
  preset: MultiModelTeamPreset
}

export const DEFAULT_MULTI_MODEL_TEAM_PRESET: MultiModelTeamPreset = {
  templateId: 'tri-model-gold',
  commanderAgent: 'claude',
  advisorAgent: 'antigravity',
  executorAgent: 'codex',
  dualDraftPlans: true,
  advisorCopyReview: true,
  twoTierCodeReview: true,
  maxReviewRounds: 2,
  defaultReviewDepth: 'high',
  hardenMistakesIntoChecks: true
}

export const MULTI_MODEL_TEAM_PRESET_TEMPLATES: readonly MultiModelTeamTemplateDef[] = [
  {
    id: 'tri-model-gold',
    name: '三强黄金组合',
    tagline: 'Claude 总指挥 + Antigravity 军师文案 + Codex 后端硬活与两级审查',
    preset: DEFAULT_MULTI_MODEL_TEAM_PRESET
  },
  {
    id: 'dual-model-practical',
    name: '双模型实战组合（无 Claude 平替）',
    tagline: 'Antigravity (Gemini) 总指挥兼军师 + Codex (GPT) 后端硬活与严审把关',
    preset: {
      templateId: 'dual-model-practical',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      dualDraftPlans: false,
      advisorCopyReview: true,
      twoTierCodeReview: true,
      maxReviewRounds: 2,
      defaultReviewDepth: 'high',
      hardenMistakesIntoChecks: true
    }
  }
]

export function getMultiModelAgentDisplayName(agentId: string): string {
  const matched = MULTI_MODEL_AGENT_OPTIONS.find((item) => item.id === agentId)
  return matched ? matched.label : agentId
}

export function normalizeMultiModelTeamPreset(
  raw: Partial<MultiModelTeamPreset> | null | undefined
): MultiModelTeamPreset {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MULTI_MODEL_TEAM_PRESET }
  }
  const templateId: MultiModelTeamTemplateId =
    raw.templateId === 'tri-model-gold' ||
    raw.templateId === 'dual-model-practical' ||
    raw.templateId === 'custom'
      ? raw.templateId
      : DEFAULT_MULTI_MODEL_TEAM_PRESET.templateId
  const commanderAgent =
    typeof raw.commanderAgent === 'string' && raw.commanderAgent.trim().length > 0
      ? raw.commanderAgent.trim()
      : DEFAULT_MULTI_MODEL_TEAM_PRESET.commanderAgent
  const advisorAgent =
    typeof raw.advisorAgent === 'string' && raw.advisorAgent.trim().length > 0
      ? raw.advisorAgent.trim()
      : DEFAULT_MULTI_MODEL_TEAM_PRESET.advisorAgent
  const executorAgent =
    typeof raw.executorAgent === 'string' && raw.executorAgent.trim().length > 0
      ? raw.executorAgent.trim()
      : DEFAULT_MULTI_MODEL_TEAM_PRESET.executorAgent
  const rawRounds =
    typeof raw.maxReviewRounds === 'number' && Number.isFinite(raw.maxReviewRounds)
      ? Math.round(raw.maxReviewRounds)
      : DEFAULT_MULTI_MODEL_TEAM_PRESET.maxReviewRounds
  const maxReviewRounds = Math.min(5, Math.max(1, rawRounds))
  const defaultReviewDepth: MultiModelReviewDepth =
    raw.defaultReviewDepth === 'xhigh' ? 'xhigh' : 'high'

  return {
    templateId,
    commanderAgent,
    advisorAgent,
    executorAgent,
    dualDraftPlans:
      typeof raw.dualDraftPlans === 'boolean'
        ? raw.dualDraftPlans
        : DEFAULT_MULTI_MODEL_TEAM_PRESET.dualDraftPlans,
    advisorCopyReview:
      typeof raw.advisorCopyReview === 'boolean'
        ? raw.advisorCopyReview
        : DEFAULT_MULTI_MODEL_TEAM_PRESET.advisorCopyReview,
    twoTierCodeReview:
      typeof raw.twoTierCodeReview === 'boolean'
        ? raw.twoTierCodeReview
        : DEFAULT_MULTI_MODEL_TEAM_PRESET.twoTierCodeReview,
    maxReviewRounds,
    defaultReviewDepth,
    hardenMistakesIntoChecks:
      typeof raw.hardenMistakesIntoChecks === 'boolean'
        ? raw.hardenMistakesIntoChecks
        : DEFAULT_MULTI_MODEL_TEAM_PRESET.hardenMistakesIntoChecks
  }
}

export function renderMultiModelTeamSkillMarkdown(input: MultiModelTeamPreset): string {
  const preset = normalizeMultiModelTeamPreset(input)
  const commander = getMultiModelAgentDisplayName(preset.commanderAgent)
  const advisor = getMultiModelAgentDisplayName(preset.advisorAgent)
  const executor = getMultiModelAgentDisplayName(preset.executorAgent)

  const sections: string[] = [
    '---',
    `name: ${COCO_MULTI_MODEL_TEAM_SKILL_ID}`,
    `description: Coco 多模型协同调度规范（总指挥：${commander}｜军师：${advisor}｜执行与审查：${executor}）。用于统筹大方案、前端交互、独立硬活派发与合并前严格审查。`,
    '---',
    '',
    '# Coco 多模型协同调度团队规范',
    '',
    '## 1. 团队分工',
    `- **负责人（用户）**：提出目标、方向与关键取舍拍板，尽量只在需求对齐与分歧决策处介入。`,
    `- **总指挥（${commander} / \`${preset.commanderAgent}\`）**：理解需求、任务拆解、前端与视觉验收、分派子任务、复核结果并用简明中文向负责人汇报。`,
    `- **军师顾问（${advisor} / \`${preset.advisorAgent}\`）**：只读分析不改文件，提供独立方案视角、界面文案与交互优化建议；其结论须经总指挥对照代码核实后采纳。`,
    `- **执行与把关（${executor} / \`${preset.executorAgent}\`）**：承接接口已定死的独立后端、算法、数据处理、性能模块、浏览器复杂操控与合并前严格代码审查。`
  ]

  if (preset.dualDraftPlans) {
    sections.push(
      '',
      '## 2. 大方案双路独立出稿',
      `- 遇到架构定型、数据模型变更或系统级改造时：总指挥自己出一版方案，同时后台派发 **${advisor}** 基于用户原话与必要背景**独立**出一版方案（不给总指挥草稿与倾向，禁止改文件）。`,
      `- 两份方案汇总后，总指挥以真实代码与数据核实分歧，合并为一份清晰方案汇报：标明一致点、采纳了哪些建议、不采纳的理由以及需负责人拍板的分歧。`
    )
  }

  if (preset.advisorCopyReview) {
    sections.push(
      '',
      '## 3. 文案与交互顾问',
      `- 前端界面与交互由总指挥先做初版；面向用户的长文案、引导页、空状态与报错说明，请 **${advisor}** 以「给谁用、要让人做成什么」为输入润色一轮，总指挥核实功能准确后采纳（仅改几个字的小修无需派发）。`
    )
  }

  sections.push(
    '',
    '## 4. 硬活派发边界',
    `- 几十行小修改、修审查发现的问题、需与页面来回联调的功能由总指挥直接完成，避免沟通成本高于开发成本。`,
    `- 接口已定死、成块的后端/算法/数据处理/性能优化任务，通过 Coco 编排能力在独立工作树派给 **${executor}** 后台执行；任务书中写清接口契约、验收标准与同类需同步改动处。`,
    `- 执行代理交回后，总指挥必须先审 diff 并实跑测试通过后再合并。`
  )

  if (preset.twoTierCodeReview) {
    const depthLabel =
      preset.defaultReviewDepth === 'xhigh'
        ? 'xhigh（全量深审）'
        : 'high（涉及钱、权限登录、对外发消息、关键数据写入时升为 xhigh）'
    sections.push(
      '',
      '## 5. 两级代码审查把关',
      `- 合并与发版前由 **${executor}** 执行代码审查，推理档位：${depthLabel}。`,
      `- 严格分为两级：**阻断级**（会算错钱、丢数据、越权、发错消息、导致发布事故且能讲清触发路径）必须修复；其余归为**建议级**记录即可，不阻塞上线。`,
      `- 审查**最多 ${preset.maxReviewRounds} 轮**；若达到上限仍未通过，停止死循环，直接列出遗留项交由负责人拍板放行或继续修。`
    )
  }

  if (preset.hardenMistakesIntoChecks) {
    sections.push(
      '',
      '## 6. 错误沉淀为硬性检查',
      `- 负责人纠正一次或审查退回一条，在同一改动中把同类错误拦住：能机械判断的写成类型约束或守卫单测，报错写清改法；仅当无法机械拦截时才补充文字规则。`
    )
  }

  sections.push(
    '',
    '## 7. Coco 原生编排执行契约',
    `- 分派跨模型子任务时，优先使用 Coco 内置 \`orchestration\` 技能拉起 Worker：`,
    `  - 军师顾问任务：显式指定 \`agent: ${preset.advisorAgent}\`，并在任务说明中声明**只读分析、严禁修改任何文件**，仅返回方案或文案建议。`,
    `  - 硬活与审查任务：显式指定 \`agent: ${preset.executorAgent}\`，在独立工作树执行实现或基于当前分支 diff 执行两级代码审查并返回结论。`,
    `- 若目标代理暂未在本机安装或在线，先明确提示负责人，不得伪造其他代理的审查或结论。`,
    `- 跨宿主降级：若当前在**非 Coco 桌面端**（如外部 IDE 或独立终端）触发本技能，自动降级为当前宿主的原生子代理机制，严禁硬调用不可用的 \`orca\` 编排命令。`
  )

  sections.push('')
  return sections.join('\n')
}
