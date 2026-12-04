import { MULTI_MODEL_AGENT_OPTIONS } from './multi-model-team-preset'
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
      return { ...group, commanderAgent: trimmedAgent, templateId: 'custom' as const }
    }
    if (role === 'advisor') {
      return { ...group, advisorAgent: trimmedAgent, templateId: 'custom' as const }
    }
    return { ...group, executorAgent: trimmedAgent, templateId: 'custom' as const }
  })

  const employees = workspace.employees.map((emp) => {
    if (emp.ownerGroupId !== groupId || emp.coreRole !== role) {
      return emp
    }
    const nextName = emp.name.startsWith(rolePrefix) ? nextDefaultName : emp.name
    return { ...emp, agentId: trimmedAgent, name: nextName }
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
  const groups = workspace.groups.map((group) => {
    if (group.id !== updated.ownerGroupId) {
      return group
    }
    if (updated.coreRole === 'commander') {
      return { ...group, commanderAgent: updated.agentId, templateId: 'custom' as const }
    }
    if (updated.coreRole === 'advisor') {
      return { ...group, advisorAgent: updated.agentId, templateId: 'custom' as const }
    }
    return { ...group, executorAgent: updated.agentId, templateId: 'custom' as const }
  })
  return { ...workspace, groups, employees }
}

export function deleteTeamGroupAndCleanup(
  workspace: MultiModelTeamWorkspaceState,
  groupId: string
): MultiModelTeamWorkspaceState {
  const remainingGroups = workspace.groups.filter((g) => g.id !== groupId)
  if (remainingGroups.length === 0) {
    return workspace
  }
  const referencedIds = new Set(remainingGroups.flatMap((g) => g.memberEmployeeIds))
  const employees = workspace.employees.filter((emp) => {
    if (emp.ownerGroupId !== groupId) {
      return true
    }
    return referencedIds.has(emp.id)
  })
  return {
    activeGroupId:
      workspace.activeGroupId === groupId ? remainingGroups[0]!.id : workspace.activeGroupId,
    groups: remainingGroups,
    employees
  }
}
