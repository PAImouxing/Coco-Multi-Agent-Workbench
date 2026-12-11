import {
  normalizeMultiModelTeamPreset,
  type MultiModelReviewDepth,
  type MultiModelTeamPreset,
  type MultiModelTeamTemplateId
} from './multi-model-team-preset'
import {
  buildCustomEmployeesForGroup,
  buildStarterEmployeesForGroup
} from './multi-model-team-group-custom-members'
import { cleanOptionalText } from './team-group-model-options'

export type TeamBotEmployeeSource = 'custom' | 'coco-bot'
export type TeamCoreRole = 'commander' | 'advisor' | 'executor'
export type TeamGroupChatReplyMode = 'commander' | 'last' | 'sequential' | 'mentions' | 'all'
export type TeamBotAvatarKind = 'pixel' | 'ai' | 'upload'

export type TeamBotAvatar = {
  kind: TeamBotAvatarKind
  value: string
}

export type TeamBotEmployee = {
  id: string
  name: string
  roleTitle: string
  roleTag?: string
  agentId: string
  modelId?: string
  effort?: string
  readOnly: boolean
  duties: string
  customRules: string
  source: TeamBotEmployeeSource
  avatar?: TeamBotAvatar
  nativeBotId?: string
  managedNativeBotId?: string
  ownerGroupId?: string
  coreRole?: TeamCoreRole
}

export type TeamGroupRules = {
  oneTurnAlignmentAndThreeQuestions: boolean
  githubFirstReuse: boolean
  aiComplianceAndSafety: boolean
  projectMemoryLoop: boolean
  dualDraftPlans: boolean
  advisorCopyReview: boolean
  twoTierCodeReview: boolean
  maxReviewRounds: number
  defaultReviewDepth: MultiModelReviewDepth
  hardenMistakesIntoChecks: boolean
  customBehaviorRules: string
}

export type MultiModelTeamGroup = {
  id: string
  skillId: string
  name: string
  description: string
  projectDir: string | null
  templateId: MultiModelTeamTemplateId
  commanderAgent: string
  commanderModelId?: string
  commanderEffort?: string
  advisorAgent: string
  advisorModelId?: string
  advisorEffort?: string
  executorAgent: string
  executorModelId?: string
  executorEffort?: string
  memberEmployeeIds: string[]
  nativeBotGroupId?: string
  chatReplyMode?: TeamGroupChatReplyMode
  /** Auto @-handoff loop-guard limit for the native room; defaults to 3. */
  maxAutoHops?: number
  rules: TeamGroupRules
  createdAt: number
}

export type MultiModelTeamWorkspaceState = {
  activeGroupId: string
  groups: MultiModelTeamGroup[]
  employees: TeamBotEmployee[]
}

export type CustomGroupMemberDraft = {
  name: string
  roleTitle?: string
  roleTag?: string
  agentId: string
  modelId?: string
  effort?: string
  readOnly?: boolean
  duties?: string
  customRules?: string
  avatar?: TeamBotAvatar
}

export type CreateTeamGroupInput = {
  name: string
  description?: string
  templateId?: MultiModelTeamTemplateId
  commanderAgent: string
  commanderModelId?: string
  commanderEffort?: string
  advisorAgent: string
  advisorModelId?: string
  advisorEffort?: string
  executorAgent: string
  executorModelId?: string
  executorEffort?: string
  projectDir?: string | null
  customSlug?: string
  customMembers?: readonly CustomGroupMemberDraft[]
}

export type TeamGroupMemoryPaths = {
  memoryDir: string
  baselinePath: string
  stateLogPath: string
}

export function makeShortToken(seed: string, existing: ReadonlySet<string>): string {
  const ascii = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20)
  let seq = 1
  const base = ascii.length >= 2 ? ascii : 'group'
  let candidate = base
  while (existing.has(candidate)) {
    seq += 1
    candidate = `${base}-${seq}`
  }
  return candidate
}

function makeUniqueId(prefix: string, existing: ReadonlySet<string>): string {
  let seq = existing.size + 1
  let candidate = `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}`
  while (existing.has(candidate)) {
    seq += 1
    candidate = `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}`
  }
  return candidate
}

export function buildDefaultTeamGroupRules(
  legacy?: Partial<MultiModelTeamPreset> | null
): TeamGroupRules {
  const base = normalizeMultiModelTeamPreset(legacy)
  return {
    oneTurnAlignmentAndThreeQuestions: true,
    githubFirstReuse: true,
    aiComplianceAndSafety: true,
    projectMemoryLoop: true,
    dualDraftPlans: base.dualDraftPlans,
    advisorCopyReview: base.advisorCopyReview,
    twoTierCodeReview: base.twoTierCodeReview,
    maxReviewRounds: base.maxReviewRounds,
    defaultReviewDepth: base.defaultReviewDepth,
    hardenMistakesIntoChecks: base.hardenMistakesIntoChecks,
    customBehaviorRules: ''
  }
}

export { buildStarterEmployeesForGroup } from './multi-model-team-group-custom-members'

export function createTeamGroupWithStarterBots(
  workspace: MultiModelTeamWorkspaceState,
  input: CreateTeamGroupInput
): { workspace: MultiModelTeamWorkspaceState; group: MultiModelTeamGroup } {
  const existingGroupIds = new Set(workspace.groups.map((g) => g.id))
  const existingSkillIds = new Set(workspace.groups.map((g) => g.skillId))
  const existingEmpIds = new Set(workspace.employees.map((e) => e.id))

  const groupId = makeUniqueId('grp', existingGroupIds)
  const slugBase = makeShortToken(
    input.customSlug?.trim() || input.name,
    new Set(Array.from(existingSkillIds).map((id) => id.replace(/^coco-team-/, '')))
  )
  const skillId = `coco-team-${slugBase}`
  const customBuilt =
    input.customMembers && input.customMembers.length > 0
      ? buildCustomEmployeesForGroup(input.customMembers, existingEmpIds, groupId, makeUniqueId)
      : null
  const starters = customBuilt
    ? customBuilt.employees
    : buildStarterEmployeesForGroup(input, existingEmpIds, groupId, makeUniqueId)
  const resolvedCommander = customBuilt?.commanderAgent ?? (input.commanderAgent.trim() || 'claude')
  const resolvedAdvisor = customBuilt?.advisorAgent ?? (input.advisorAgent.trim() || 'antigravity')
  const resolvedExecutor = customBuilt?.executorAgent ?? (input.executorAgent.trim() || 'codex')
  const cModel = customBuilt
    ? customBuilt.commanderModelId
    : cleanOptionalText(input.commanderModelId)
  const cEffort = customBuilt
    ? customBuilt.commanderEffort
    : cleanOptionalText(input.commanderEffort)
  const aModel = customBuilt ? customBuilt.advisorModelId : cleanOptionalText(input.advisorModelId)
  const aEffort = customBuilt ? customBuilt.advisorEffort : cleanOptionalText(input.advisorEffort)
  const eModel = customBuilt
    ? customBuilt.executorModelId
    : cleanOptionalText(input.executorModelId)
  const eEffort = customBuilt ? customBuilt.executorEffort : cleanOptionalText(input.executorEffort)
  const group: MultiModelTeamGroup = {
    id: groupId,
    skillId,
    name: input.name.trim() || '新建群组',
    description: input.description?.trim() || '独立隔离的群组空间',
    projectDir: input.projectDir?.trim() ? input.projectDir.trim() : null,
    templateId: input.templateId ?? 'custom',
    commanderAgent: resolvedCommander,
    ...(cModel ? { commanderModelId: cModel } : {}),
    ...(cEffort ? { commanderEffort: cEffort } : {}),
    advisorAgent: resolvedAdvisor,
    ...(aModel ? { advisorModelId: aModel } : {}),
    ...(aEffort ? { advisorEffort: aEffort } : {}),
    executorAgent: resolvedExecutor,
    ...(eModel ? { executorModelId: eModel } : {}),
    ...(eEffort ? { executorEffort: eEffort } : {}),
    memberEmployeeIds: starters.map((e) => e.id),
    rules: buildDefaultTeamGroupRules({
      commanderAgent: resolvedCommander,
      advisorAgent: resolvedAdvisor,
      executorAgent: resolvedExecutor
    }),
    createdAt: Date.now()
  }

  return {
    group,
    workspace: {
      activeGroupId: group.id,
      groups: [...workspace.groups, group],
      employees: [...workspace.employees, ...starters]
    }
  }
}

export function removeEmployeeFromGroup(
  workspace: MultiModelTeamWorkspaceState,
  groupId: string,
  employeeId: string
): MultiModelTeamWorkspaceState {
  return {
    ...workspace,
    groups: workspace.groups.map((group) =>
      group.id === groupId
        ? {
            ...group,
            memberEmployeeIds: group.memberEmployeeIds.filter((id) => id !== employeeId)
          }
        : group
    )
  }
}

export function deleteEmployeePermanently(
  workspace: MultiModelTeamWorkspaceState,
  employeeId: string
): MultiModelTeamWorkspaceState {
  return {
    ...workspace,
    employees: workspace.employees.filter((emp) => emp.id !== employeeId),
    groups: workspace.groups.map((group) => ({
      ...group,
      memberEmployeeIds: group.memberEmployeeIds.filter((id) => id !== employeeId)
    }))
  }
}

export type CocoTeamSettings = {
  multiModelTeamPreset?: MultiModelTeamPreset
  multiModelTeamWorkspace?: MultiModelTeamWorkspaceState
}

export { normalizeMultiModelTeamWorkspace } from './multi-model-team-group-normalize'
export {
  buildGroupLaunchPrompt,
  exportTeamGroupTemplateJson,
  importTeamGroupTemplateJson
} from './multi-model-team-group-io'
export {
  deleteTeamGroupAndCleanup,
  hasSharedProjectDir,
  normalizeProjectDirKey,
  syncEmployeeUpdateWithGroup,
  syncGroupCoreRoleAgent,
  syncGroupCoreRoleModelEffort
} from './multi-model-team-group-sync'
