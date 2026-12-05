import { MULTI_MODEL_AGENT_OPTIONS } from './multi-model-team-preset'
import { cleanOptionalText } from './team-group-model-options'
import type {
  MultiModelTeamGroup,
  MultiModelTeamWorkspaceState,
  TeamBotEmployee,
  TeamCoreRole
} from './multi-model-team-groups'

const CORE_ROLE_LABELS: Record<TeamCoreRole, string> = {
  commander: '总指挥',
  advisor: '军师顾问',
  executor: '执行审查'
}

function agentDisplayName(agentId: string): string {
  const found = MULTI_MODEL_AGENT_OPTIONS.find((item) => item.id === agentId)
  return found ? found.label : agentId
}

export function normalizeProjectDirKey(projectDir: string | null | undefined): string {
  if (!projectDir) {
    return ''
  }
  return projectDir
    .trim()
    .replace(/[\\/]+/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase()
}

export function hasSharedProjectDir(
  groups: readonly MultiModelTeamGroup[],
  groupId: string
): boolean {
  const target = groups.find((g) => g.id === groupId)
  const targetKey = normalizeProjectDirKey(target?.projectDir)
  if (!targetKey) {
    return false
  }
  return groups.some((g) => g.id !== groupId && normalizeProjectDirKey(g.projectDir) === targetKey)
}

export function syncGroupCoreRoleAgent(
  workspace: MultiModelTeamWorkspaceState,
  groupId: string,
  role: TeamCoreRole,
  nextAgentId: string
): MultiModelTeamWorkspaceState {
  const trimmedAgent = nextAgentId.trim()
  if (!trimmedAgent) {
    return workspace
  }
  const rolePrefix = `${CORE_ROLE_LABELS[role]} · `
  const nextDefaultName = `${rolePrefix}${agentDisplayName(trimmedAgent)}`

  const groups = workspace.groups.map((group) => {
    if (group.id !== groupId) {
      return group
    }
    if (role === 'commander') {
      const next = { ...group, commanderAgent: trimmedAgent, templateId: 'custom' as const }
      delete next.commanderModelId
      delete next.commanderEffort
      return next
    }
    if (role === 'advisor') {
      const next = { ...group, advisorAgent: trimmedAgent, templateId: 'custom' as const }
      delete next.advisorModelId
      delete next.advisorEffort
      return next
    }
    const next = { ...group, executorAgent: trimmedAgent, templateId: 'custom' as const }
    delete next.executorModelId
    delete next.executorEffort
    return next
  })

  const employees = workspace.employees.map((emp) => {
    if (emp.ownerGroupId !== groupId || emp.coreRole !== role) {
      return emp
    }
    const nextName = emp.name.startsWith(rolePrefix) ? nextDefaultName : emp.name
    const next: TeamBotEmployee = { ...emp, agentId: trimmedAgent, name: nextName }
    delete next.modelId
    delete next.effort
    return next
  })

  return { ...workspace, groups, employees }
}

function applyOptionalRoleFields(
  group: MultiModelTeamGroup,
  role: TeamCoreRole,
  modelId: string | undefined,
  effort: string | undefined,
  applyModel: boolean,
  applyEffort: boolean
): MultiModelTeamGroup {
  const next = { ...group, templateId: 'custom' as const }
  const assign = (
    key:
      | 'commanderModelId'
      | 'commanderEffort'
      | 'advisorModelId'
      | 'advisorEffort'
      | 'executorModelId'
      | 'executorEffort',
    value: string | undefined
  ): void => {
    if (value) {
      next[key] = value
    } else {
      delete next[key]
    }
  }
  if (role === 'commander') {
    if (applyModel) {
      assign('commanderModelId', modelId)
    }
    if (applyEffort) {
      assign('commanderEffort', effort)
    }
    return next
  }
  if (role === 'advisor') {
    if (applyModel) {
      assign('advisorModelId', modelId)
    }
    if (applyEffort) {
      assign('advisorEffort', effort)
    }
    return next
  }
  if (applyModel) {
    assign('executorModelId', modelId)
  }
  if (applyEffort) {
    assign('executorEffort', effort)
  }
  return next
}

export function syncGroupCoreRoleModelEffort(
  workspace: MultiModelTeamWorkspaceState,
  groupId: string,
  role: TeamCoreRole,
  patch: { modelId?: string | null; effort?: string | null }
): MultiModelTeamWorkspaceState {
  const hasModel = 'modelId' in patch
  const hasEffort = 'effort' in patch
  const cleanModel = hasModel ? cleanOptionalText(patch.modelId) : undefined
  const cleanEffort = hasEffort ? cleanOptionalText(patch.effort) : undefined

  const groups = workspace.groups.map((group) =>
    group.id === groupId
      ? applyOptionalRoleFields(group, role, cleanModel, cleanEffort, hasModel, hasEffort)
      : group
  )

  const employees = workspace.employees.map((emp) => {
    if (emp.ownerGroupId !== groupId || emp.coreRole !== role) {
      return emp
    }
    const next: TeamBotEmployee = { ...emp }
    if (hasModel) {
      if (cleanModel) {
        next.modelId = cleanModel
      } else {
        delete next.modelId
      }
    }
    if (hasEffort) {
      if (cleanEffort) {
        next.effort = cleanEffort
      } else {
        delete next.effort
      }
    }
    return next
  })

  return { ...workspace, groups, employees }
}

export function syncEmployeeUpdateWithGroup(
  workspace: MultiModelTeamWorkspaceState,
  updated: TeamBotEmployee
): MultiModelTeamWorkspaceState {
  const employees = workspace.employees.map((emp) => (emp.id === updated.id ? updated : emp))
  if (!updated.ownerGroupId || !updated.coreRole) {
    return { ...workspace, employees }
  }
  const cleanModel = cleanOptionalText(updated.modelId)
  const cleanEffort = cleanOptionalText(updated.effort)
  const groups = workspace.groups.map((group) => {
    if (group.id !== updated.ownerGroupId || !updated.coreRole) {
      return group
    }
    const withAgent: MultiModelTeamGroup =
      updated.coreRole === 'commander'
        ? { ...group, commanderAgent: updated.agentId }
        : updated.coreRole === 'advisor'
          ? { ...group, advisorAgent: updated.agentId }
          : { ...group, executorAgent: updated.agentId }
    return applyOptionalRoleFields(withAgent, updated.coreRole, cleanModel, cleanEffort, true, true)
  })
  return { ...workspace, groups, employees }
}

export function deleteTeamGroupAndCleanup(
  workspace: MultiModelTeamWorkspaceState,
  groupId: string
): MultiModelTeamWorkspaceState {
  const remainingGroups = workspace.groups.filter((g) => g.id !== groupId)
  const referencedIds = new Set(remainingGroups.flatMap((g) => g.memberEmployeeIds))
  const employees = workspace.employees.filter((emp) => {
    if (emp.ownerGroupId !== groupId) {
      return true
    }
    return referencedIds.has(emp.id)
  })
  const nextActiveId =
    remainingGroups.length === 0
      ? ''
      : workspace.activeGroupId === groupId
        ? remainingGroups[0]!.id
        : workspace.activeGroupId
  return {
    activeGroupId: nextActiveId,
    groups: remainingGroups,
    employees
  }
}
