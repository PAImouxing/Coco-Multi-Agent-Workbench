import {
  PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC,
  PIPELINE_DEFAULT_SHELL_TIMEOUT_SEC,
  type BotPipelineDefinition,
  type BotPipelineStep,
  type PipelineModelOption,
  type PipelineSlotRole
} from './pipeline-types'

export type PipelineTemplateId = 'plan-code-gate-review' | 'dual-review' | 'bugfix-verify'
export type PipelineTemplateMeta = {
  id: PipelineTemplateId
  name: string
  summary: string
  stepCount: number
}

export const PIPELINE_TEMPLATES: readonly PipelineTemplateMeta[] = [
  {
    id: 'plan-code-gate-review',
    name: '规划 → 隔离写码 → 门禁交付',
    summary:
      '4 步标准研发流：只读方案拆解 + 隔离沙箱写码 + 门禁自动修复（≤2 次）+ 人工审 Diff 应用',
    stepCount: 4
  },
  {
    id: 'dual-review',
    name: '双模型交叉只读代码审查',
    summary: '3 步零写入流：自动错配不同模型交叉只读复核，仅配 1 个模型时自动复用',
    stepCount: 3
  },
  {
    id: 'bugfix-verify',
    name: 'Bug 定位 → 隔离修复 → 验真',
    summary: '4 步排障流：只读根因定位 + 隔离最小修复 + 回归测试门禁 + 人工放行',
    stepCount: 4
  }
] as const

export function pickModelForSlot(
  slotRole: PipelineSlotRole,
  models: readonly PipelineModelOption[],
  usedIds: ReadonlySet<string>
): string {
  const usable = models.filter((item) => item.available && item.channel !== 'web')
  if (usable.length === 0) {
    return ''
  }
  if (slotRole === 'reviewer') {
    const distinct = usable.find((item) => !usedIds.has(item.id))
    if (distinct) {
      return distinct.id
    }
  }
  if (slotRole === 'coder') {
    const isCodeModel = (item: PipelineModelOption): boolean =>
      item.supportsWrite &&
      !/reasoner|\br1\b/i.test(`${item.id} ${item.label}`) &&
      (/codex|gpt-5|deepseek-chat|qwen.*coder|sonnet|v3/i.test(item.id) ||
        /codex|gpt-5|coder|v3/i.test(item.label))
    const hit =
      usable.find((item) => !usedIds.has(item.id) && isCodeModel(item)) ??
      usable.find(isCodeModel) ??
      usable.find((item) => item.supportsWrite)
    if (hit) {
      return hit.id
    }
  }
  if (slotRole === 'planner') {
    const preferred = usable.find(
      (item) =>
        /claude|reasoner|gemini|r1|opus|pro/i.test(item.id) ||
        /claude|gemini|reasoner/i.test(item.label)
    )
    if (preferred) {
      return preferred.id
    }
  }
  return usable[0].id
}

export function autoBindPipelineModels(
  steps: readonly BotPipelineStep[],
  models: readonly PipelineModelOption[]
): BotPipelineStep[] {
  const usableIds = new Set(
    models.filter((item) => item.available && item.channel !== 'web').map((item) => item.id)
  )
  const used = new Set<string>()
  return steps.map((step) => {
    if (step.kind !== 'agent') {
      return { ...step }
    }
    const nextModelId =
      step.modelId && usableIds.has(step.modelId)
        ? step.modelId
        : pickModelForSlot(step.slotRole, models, used)
    if (nextModelId) {
      used.add(nextModelId)
    }
    return { ...step, modelId: nextModelId }
  })
}

const agentStep = (
  id: string,
  permission: 'read-only' | 'workspace-write',
  slotRole: PipelineSlotRole,
  name: string,
  description: string,
  prompt: string,
  inputArtifacts: string[],
  outputArtifact: string
): BotPipelineStep => ({
  id,
  kind: 'agent',
  permission,
  slotRole,
  name,
  description,
  modelId: '',
  prompt,
  inputArtifacts,
  outputArtifact,
  timeoutSec: PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC
})

const shellStep = (
  id: string,
  name: string,
  description: string,
  command: string,
  retryTargetStepId: string,
  outputArtifact: string
): BotPipelineStep => ({
  id,
  kind: 'shell',
  permission: 'shell-gate',
  slotRole: 'gate',
  name,
  description,
  modelId: '',
  prompt: '',
  command,
  retryTargetStepId,
  maxRetries: 2,
  inputArtifacts: [],
  outputArtifact,
  timeoutSec: PIPELINE_DEFAULT_SHELL_TIMEOUT_SEC
})

const approvalStep = (
  id: string,
  name: string,
  description: string,
  inputArtifacts: string[],
  outputArtifact: string
): BotPipelineStep => ({
  id,
  kind: 'approval',
  permission: 'human',
  slotRole: 'human',
  name,
  description,
  modelId: '',
  prompt: '',
  inputArtifacts,
  outputArtifact,
  timeoutSec: 0
})

export function createStepsFromTemplate(
  templateId: PipelineTemplateId,
  models: readonly PipelineModelOption[],
  recommendedGateCommand?: string | null
): BotPipelineStep[] {
  const gateCommand = recommendedGateCommand?.trim() || ''
  const rawSteps: BotPipelineStep[] =
    templateId === 'dual-review'
      ? [
          agentStep(
            'step-1',
            'read-only',
            'planner',
            '架构与风险一审',
            '只读扫描目标目录或最新变更，输出边界风险、安全与可维护性评审报告。',
            '请只读审阅目标工作区内容，围绕正确性、安全边界与潜在故障点输出结构化 Markdown 评审报告，禁止修改文件。',
            [],
            '01-review-a.md'
          ),
          agentStep(
            'step-2',
            'read-only',
            'reviewer',
            '异构模型交叉复审',
            '清零上下文独立复核一审报告，剔除误报并补充遗漏的高危缺陷。',
            '请独立复核 01-review-a.md 中的结论，核验源码事实、删除误报、补充遗漏风险并输出最终合并评审意见。',
            ['01-review-a.md'],
            '02-review-b.md'
          ),
          approvalStep(
            'step-3',
            '人工确认审查结论',
            '审阅合并后的双模型审查产物，确认签收。',
            ['01-review-a.md', '02-review-b.md'],
            '03-signoff.json'
          )
        ]
      : templateId === 'bugfix-verify'
        ? [
            agentStep(
              'step-1',
              'read-only',
              'planner',
              '根因定位与复现契约',
              '只读定位故障原因、涉及文件与最小修复验收标准，落盘 01-root-cause.md。',
              '请根据任务目标只读定位问题根因，明确需要修改的文件清单、最小改动策略与回归测试要点，禁止修改工作区文件。',
              [],
              '01-root-cause.md'
            ),
            agentStep(
              'step-2',
              'workspace-write',
              'coder',
              '隔离沙箱最小修复',
              '在新建隔离 Git Worktree（非 Git 自动切快照沙箱）内按契约完成最小修复。',
              '请严格依据 01-root-cause.md 在当前隔离工作区内实施最小修复并补充回归单测，结束后总结改动文件与验证方式。',
              ['01-root-cause.md'],
              '02-fix-summary.md'
            ),
            shellStep(
              'step-3',
              '回归测试门禁',
              '零 Token 机械验真；失败时自动截取报错尾段回退第 2 步修复（硬上限 2 次）。',
              gateCommand,
              'step-2',
              '03-gate.log'
            ),
            approvalStep(
              'step-4',
              '人工审阅 Diff 与交付',
              '审阅真实隔离 Diff 与门禁结果后，再决定应用回主工作区、保留分支或丢弃清理。',
              ['02-fix-summary.md', '03-gate.log'],
              '04-delivery.json'
            )
          ]
        : [
            agentStep(
              'step-1',
              'read-only',
              'planner',
              '方案拆解与边界契约',
              '上下文完全清零；只读分析目标目录并落盘改动清单与验收标准。',
              '请围绕任务目标只读调研当前目录结构与关键文件，输出清晰、可执行的分步实现方案、受影响文件清单及验收标准，禁止改写文件。',
              [],
              '01-plan.md'
            ),
            agentStep(
              'step-2',
              'workspace-write',
              'coder',
              '隔离写码实现',
              '在新建隔离 Git Worktree（非 Git 自动切快照沙箱）内按契约写码并自检。',
              '请严格按照 01-plan.md 在当前隔离工作区内完成代码实现与对应测试，不要做计划外改动，完成后输出简明改动摘要。',
              ['01-plan.md'],
              '02-impl-summary.md'
            ),
            shellStep(
              'step-3',
              '确定性质量门禁',
              '零 Token 跑真实测试/检查；不通过时仅把截断报错喂回第 2 步自动修复（硬限 2 次）。',
              gateCommand,
              'step-2',
              '03-gate.log'
            ),
            approvalStep(
              'step-4',
              '人工审阅 Diff 与交付',
              '审阅隔离环境产生的真实代码 Diff 与门禁回执，经你确认后再应用回主工作区。',
              ['01-plan.md', '02-impl-summary.md', '03-gate.log'],
              '04-delivery.json'
            )
          ]

  return autoBindPipelineModels(rawSteps, models)
}

export function createPipelineFromTemplate(params: {
  id: string
  name?: string
  templateId: PipelineTemplateId
  projectDir: string
  goal?: string
  models: readonly PipelineModelOption[]
  recommendedGateCommand?: string | null
  now?: number
}): BotPipelineDefinition {
  const now = params.now ?? Date.now()
  const meta =
    PIPELINE_TEMPLATES.find((item) => item.id === params.templateId) ?? PIPELINE_TEMPLATES[0]
  return {
    id: params.id,
    name: params.name?.trim() || meta.name,
    projectDir: params.projectDir.trim(),
    goal: params.goal?.trim() || '',
    steps: createStepsFromTemplate(params.templateId, params.models, params.recommendedGateCommand),
    createdAt: now,
    updatedAt: now
  }
}
