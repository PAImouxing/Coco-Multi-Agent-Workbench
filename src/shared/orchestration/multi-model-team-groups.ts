import {
  MULTI_MODEL_AGENT_OPTIONS,
  normalizeMultiModelTeamPreset,
  type MultiModelReviewDepth,
  type MultiModelTeamPreset,
  type MultiModelTeamTemplateId
} from './multi-model-team-preset'
import { buildCustomEmployeesForGroup } from './multi-model-team-group-custom-members'

export type TeamBotEmployeeSource = 'custom' | 'coco-bot'
export type TeamCoreRole = 'commander' | 'advisor' | 'executor'
export type TeamGroupChatReplyMode = 'commander' | 'mentions' | 'all'

export type TeamBotEmployee = {
  id: string
  name: string
  roleTitle: string
  agentId: string
  readOnly: boolean
  duties: string
  customRules: string
  source: TeamBotEmployeeSource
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
  advisorAgent: string
  executorAgent: string
  memberEmployeeIds: string[]
  nativeBotGroupId?: string
  chatReplyMode?: TeamGroupChatReplyMode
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
  agentId: string
  readOnly?: boolean
  duties?: string
  customRules?: string
}

export type CreateTeamGroupInput = {
  name: string
  description?: string
  templateId?: MultiModelTeamTemplateId
  commanderAgent: string
  advisorAgent: string
  executorAgent: string
  projectDir?: string | null
  customSlug?: string
  customMembers?: readonly CustomGroupMemberDraft[]
}

export type TeamGroupMemoryPaths = {
  memoryDir: string
  baselinePath: string
  stateLogPath: string
}

function agentDisplayName(agentId: string): string {
  const found = MULTI_MODEL_AGENT_OPTIONS.find((item) => item.id === agentId)
  return found ? found.label : agentId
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

export function buildStarterEmployeesForGroup(
  input: { commanderAgent: string; advisorAgent: string; executorAgent: string },
  existingIds: Set<string>,
  ownerGroupId?: string
): TeamBotEmployee[] {
  const specs: Omit<TeamBotEmployee, 'id'>[] = [
    {
      name: `总指挥 · ${agentDisplayName(input.commanderAgent)}`,
      roleTitle: '总指挥',
      agentId: input.commanderAgent,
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
      readOnly: false,
      duties: '承接接口定死的独立后端/算法/数据模块，并在合并前做两级代码审查。',
      customRules: '先跑红灯单测再写实现，严格区分阻断级与建议级问题，不放宽已有测试。',
      source: 'custom',
      coreRole: 'executor',
      ...(ownerGroupId ? { ownerGroupId } : {})
    }
  ]

  return specs.map((spec) => {
    const id = makeUniqueId('emp', existingIds)
    existingIds.add(id)
    return { id, ...spec }
  })
}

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
    : buildStarterEmployeesForGroup(input, existingEmpIds, groupId)
  const resolvedCommander = customBuilt?.commanderAgent ?? (input.commanderAgent.trim() || 'claude')
  const resolvedAdvisor = customBuilt?.advisorAgent ?? (input.advisorAgent.trim() || 'antigravity')
  const resolvedExecutor = customBuilt?.executorAgent ?? (input.executorAgent.trim() || 'codex')
  const group: MultiModelTeamGroup = {
    id: groupId,
    skillId,
    name: input.name.trim() || '新建群组',
    description: input.description?.trim() || '独立隔离的群组空间',
    projectDir: input.projectDir?.trim() ? input.projectDir.trim() : null,
    templateId: input.templateId ?? 'custom',
    commanderAgent: resolvedCommander,
    advisorAgent: resolvedAdvisor,
    executorAgent: resolvedExecutor,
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
  syncGroupCoreRoleAgent
} from './multi-model-team-group-sync'
