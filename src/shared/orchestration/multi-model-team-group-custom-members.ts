import { MULTI_MODEL_AGENT_OPTIONS } from './multi-model-team-preset'
import type { CustomGroupMemberDraft, TeamBotEmployee } from './multi-model-team-groups'

function agentDisplayName(agentId: string): string {
  const found = MULTI_MODEL_AGENT_OPTIONS.find((item) => item.id === agentId)
  return found ? found.label : agentId
}

export function buildCustomEmployeesForGroup(
  drafts: readonly CustomGroupMemberDraft[],
  existingIds: Set<string>,
  ownerGroupId: string,
  makeUniqueId: (prefix: string, existing: ReadonlySet<string>) => string
): {
  employees: TeamBotEmployee[]
  commanderAgent: string
  advisorAgent: string
  executorAgent: string
} | null {
  const validDrafts = drafts
    .map((draft) => ({
      ...draft,
      agentId: draft.agentId.trim(),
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

  const commanderAgent = employees[commanderIndex]!.agentId
  const advisorAgent =
    employees.find((emp) => emp.readOnly)?.agentId ??
    employees.find((_, idx) => idx !== commanderIndex)?.agentId ??
    commanderAgent
  const executorAgent =
    employees.find((emp, idx) => !emp.readOnly && idx !== commanderIndex)?.agentId ??
    employees.find((emp) => !emp.readOnly)?.agentId ??
    commanderAgent

  return { employees, commanderAgent, advisorAgent, executorAgent }
}
