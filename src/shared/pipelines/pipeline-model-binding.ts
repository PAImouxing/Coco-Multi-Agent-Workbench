import type { BotPipelineStep, PipelineModelOption, PipelineSlotRole } from './pipeline-types'

export const PIPELINE_GOAL_STRUCTURED_TEMPLATE = [
  '【要达成的目标】',
  '- （用一句话写清可观察的结果或指标）',
  '',
  '【禁改边界】',
  '- （列出不可触碰的文件、外部契约或行为红线）',
  '',
  '【验收标准与防作弊红线】',
  '- 必须通过真实测试/门禁命令，严禁通过 .skip、删除测试、放宽断言或 || true 伪造通过，测试数量不得低于基线。'
].join('\n')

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
