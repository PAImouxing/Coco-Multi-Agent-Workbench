import { MULTI_MODEL_AGENT_OPTIONS } from './multi-model-team-preset'
import { cleanOptionalText } from './team-group-model-options'
import type { CustomGroupMemberDraft, TeamBotEmployee } from './multi-model-team-groups'

function agentDisplayName(agentId: string): string {
  const found = MULTI_MODEL_AGENT_OPTIONS.find((item) => item.id === agentId)
  return found ? found.label : agentId
}

export function buildStarterEmployeesForGroup(
  input: {
    commanderAgent: string
    commanderModelId?: string
    commanderEffort?: string
    advisorAgent: string
    advisorModelId?: string
    advisorEffort?: string
    executorAgent: string
    executorModelId?: string
    executorEffort?: string
  },
  existingIds: Set<string>,
  ownerGroupId?: string,
  makeUniqueId?: (prefix: string, existing: ReadonlySet<string>) => string
): TeamBotEmployee[] {
  const nextId =
    makeUniqueId ??
    ((prefix: string, existing: ReadonlySet<string>) => {
      let seq = existing.size + 1
      let candidate = `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}`
      while (existing.has(candidate)) {
        seq += 1
        candidate = `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}`
      }
      return candidate
    })
  const cModel = cleanOptionalText(input.commanderModelId)
  const cEffort = cleanOptionalText(input.commanderEffort)
  const aModel = cleanOptionalText(input.advisorModelId)
  const aEffort = cleanOptionalText(input.advisorEffort)
  const eModel = cleanOptionalText(input.executorModelId)
  const eEffort = cleanOptionalText(input.executorEffort)
  const specs: Omit<TeamBotEmployee, 'id'>[] = [
    {
      name: `总指挥 · ${agentDisplayName(input.commanderAgent)}`,
      roleTitle: '总指挥',
      agentId: input.commanderAgent,
      ...(cModel ? { modelId: cModel } : {}),
      ...(cEffort ? { effort: cEffort } : {}),
      readOnly: false,
      duties: '理解需求、任务拆解、前端与交互验收、调度群内其他员工并汇总汇报。',
      customRules:
        '一轮合一先对齐目标、隐患与验收标准；硬活拆清契约派给执行员工，合并前必复核 diff。',
      source: 'custom',
      coreRole: 'commander',
      ...(ownerGroupId ? { ownerGroupId } : {})
    },
    {
      name: `军师顾问 · ${agentDisplayName(input.advisorAgent)}`,
      roleTitle: '军师顾问',
      agentId: input.advisorAgent,
      ...(aModel ? { modelId: aModel } : {}),
      ...(aEffort ? { effort: aEffort } : {}),
      readOnly: true,
      duties: '大方案双路独立出稿、界面文案与交互润色、盲区风险排查。',
      customRules: '只读分析，严禁修改任何业务文件；结论必须基于原始代码与事实依据。',
      source: 'custom',
      coreRole: 'advisor',
      ...(ownerGroupId ? { ownerGroupId } : {})
    },
    {
      name: `执行审查 · ${agentDisplayName(input.executorAgent)}`,
      roleTitle: '执行与审查',
      agentId: input.executorAgent,
      ...(eModel ? { modelId: eModel } : {}),
      ...(eEffort ? { effort: eEffort } : {}),
      readOnly: false,
      duties: '承接接口定死的独立后端/算法/数据模块，并在合并前做两级代码审查。',
      customRules: '先跑红灯单测再写实现，严格区分阻断级与建议级问题，不放宽已有测试。',
      source: 'custom',
      coreRole: 'executor',
      ...(ownerGroupId ? { ownerGroupId } : {})
    }
  ]

  return specs.map((spec) => {
    const id = nextId('emp', existingIds)
    existingIds.add(id)
    return { id, ...spec }
  })
}

export function buildCustomEmployeesForGroup(
  drafts: readonly CustomGroupMemberDraft[],
  existingIds: Set<string>,
  ownerGroupId: string,
  makeUniqueId: (prefix: string, existing: ReadonlySet<string>) => string
): {
  employees: TeamBotEmployee[]
  commanderAgent: string
  commanderModelId?: string
  commanderEffort?: string
  advisorAgent: string
  advisorModelId?: string
  advisorEffort?: string
  executorAgent: string
  executorModelId?: string
  executorEffort?: string
} | null {
  const validDrafts = drafts
    .map((draft) => ({
      ...draft,
      agentId: draft.agentId.trim(),
      modelId: cleanOptionalText(draft.modelId),
      effort: cleanOptionalText(draft.effort),
      name: draft.name.trim(),
      roleTitle: draft.roleTitle?.trim() ?? '',
      duties: draft.duties?.trim() ?? '',
      customRules: draft.customRules?.trim() ?? ''
    }))
    .filter((draft) => draft.agentId.length > 0)

  if (validDrafts.length === 0) {
    return null
  }

  const writableIndex = validDrafts.findIndex((draft) => draft.readOnly !== true)
  const commanderIndex = Math.max(writableIndex, 0)

  const employees: TeamBotEmployee[] = validDrafts.map((draft, index) => {
    const id = makeUniqueId('emp', existingIds)
    existingIds.add(id)
    const fallbackName = `成员 ${index + 1} · ${agentDisplayName(draft.agentId)}`
    const readOnly = draft.readOnly === true
    return {
      id,
      name: draft.name || fallbackName,
      roleTitle: draft.roleTitle || (index === commanderIndex ? '群组主责' : '自定义成员'),
      agentId: draft.agentId,
      ...(draft.modelId ? { modelId: draft.modelId } : {}),
      ...(draft.effort ? { effort: draft.effort } : {}),
      readOnly,
      duties:
        draft.duties ||
        (readOnly ? '只读分析、方案评审与建议输出。' : '负责执行分配的任务并汇总结果。'),
      customRules: draft.customRules,
      source: 'custom',
      ownerGroupId,
      ...(index === commanderIndex ? { coreRole: 'commander' as const } : {})
    }
  })

  const commander = employees[commanderIndex]!
  const advisor =
    employees.find((emp) => emp.readOnly) ??
    employees.find((_, idx) => idx !== commanderIndex) ??
    commander
  const executor =
    employees.find((emp, idx) => !emp.readOnly && idx !== commanderIndex) ??
    employees.find((emp) => !emp.readOnly) ??
    commander

  return {
    employees,
    commanderAgent: commander.agentId,
    ...(commander.modelId ? { commanderModelId: commander.modelId } : {}),
    ...(commander.effort ? { commanderEffort: commander.effort } : {}),
    advisorAgent: advisor.agentId,
    ...(advisor.modelId ? { advisorModelId: advisor.modelId } : {}),
    ...(advisor.effort ? { advisorEffort: advisor.effort } : {}),
    executorAgent: executor.agentId,
    ...(executor.modelId ? { executorModelId: executor.modelId } : {}),
    ...(executor.effort ? { executorEffort: executor.effort } : {})
  }
}
