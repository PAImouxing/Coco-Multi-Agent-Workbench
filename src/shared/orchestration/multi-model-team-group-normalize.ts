import { normalizeMultiModelTeamPreset, type MultiModelTeamPreset } from './multi-model-team-preset'
import {
  buildDefaultTeamGroupRules,
  buildStarterEmployeesForGroup,
  makeShortToken,
  type MultiModelTeamGroup,
  type MultiModelTeamWorkspaceState,
  type TeamBotAvatar,
  type TeamBotEmployee,
  type TeamGroupRules
} from './multi-model-team-groups'

const MAX_UPLOAD_AVATAR_DATA_URL_LEN = 18_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeTeamBotAvatar(raw: unknown): TeamBotAvatar | undefined {
  if (!isRecord(raw) || typeof raw.value !== 'string') {
    return undefined
  }
  const value = raw.value.trim()
  if (!value) {
    return undefined
  }
  if (raw.kind === 'pixel' || raw.kind === 'ai') {
    return value.length <= 64 ? { kind: raw.kind, value } : undefined
  }
  if (raw.kind === 'upload') {
    if (!/^data:image\/(webp|png|jpeg);base64,/i.test(value)) {
      return undefined
    }
    return value.length <= MAX_UPLOAD_AVATAR_DATA_URL_LEN ? { kind: 'upload', value } : undefined
  }
  return undefined
}

function normalizeEmployee(raw: unknown): TeamBotEmployee | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) {
    return null
  }
  const avatar = normalizeTeamBotAvatar(raw.avatar)
  return {
    id: raw.id.trim(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '未命名员工',
    roleTitle:
      typeof raw.roleTitle === 'string' && raw.roleTitle.trim() ? raw.roleTitle.trim() : '协作成员',
    ...(typeof raw.roleTag === 'string' && raw.roleTag.trim()
      ? { roleTag: raw.roleTag.trim().slice(0, 12) }
      : {}),
    agentId:
      typeof raw.agentId === 'string' && raw.agentId.trim() ? raw.agentId.trim() : 'antigravity',
    ...(typeof raw.modelId === 'string' && raw.modelId.trim()
      ? { modelId: raw.modelId.trim() }
      : {}),
    ...(typeof raw.effort === 'string' && raw.effort.trim() ? { effort: raw.effort.trim() } : {}),
    readOnly: raw.readOnly === true,
    duties: typeof raw.duties === 'string' ? raw.duties : '',
    customRules: typeof raw.customRules === 'string' ? raw.customRules : '',
    source: raw.source === 'coco-bot' ? 'coco-bot' : 'custom',
    ...(avatar ? { avatar } : {}),
    ...(typeof raw.nativeBotId === 'string' && raw.nativeBotId.trim()
      ? { nativeBotId: raw.nativeBotId.trim() }
      : {}),
    ...(typeof raw.managedNativeBotId === 'string' && raw.managedNativeBotId.trim()
      ? { managedNativeBotId: raw.managedNativeBotId.trim() }
      : {}),
    ...(typeof raw.ownerGroupId === 'string' && raw.ownerGroupId.trim()
      ? { ownerGroupId: raw.ownerGroupId.trim() }
      : {}),
    ...(raw.coreRole === 'commander' || raw.coreRole === 'advisor' || raw.coreRole === 'executor'
      ? { coreRole: raw.coreRole }
      : {})
  }
}

export function normalizeTeamGroupRules(raw: unknown): TeamGroupRules {
  const defaults = buildDefaultTeamGroupRules()
  if (!isRecord(raw)) {
    return defaults
  }
  const rounds = typeof raw.maxReviewRounds === 'number' ? Math.round(raw.maxReviewRounds) : 2
  return {
    oneTurnAlignmentAndThreeQuestions:
      typeof raw.oneTurnAlignmentAndThreeQuestions === 'boolean'
        ? raw.oneTurnAlignmentAndThreeQuestions
        : true,
    githubFirstReuse: typeof raw.githubFirstReuse === 'boolean' ? raw.githubFirstReuse : true,
    aiComplianceAndSafety:
      typeof raw.aiComplianceAndSafety === 'boolean' ? raw.aiComplianceAndSafety : true,
    projectMemoryLoop: typeof raw.projectMemoryLoop === 'boolean' ? raw.projectMemoryLoop : true,
    dualDraftPlans:
      typeof raw.dualDraftPlans === 'boolean' ? raw.dualDraftPlans : defaults.dualDraftPlans,
    advisorCopyReview:
      typeof raw.advisorCopyReview === 'boolean'
        ? raw.advisorCopyReview
        : defaults.advisorCopyReview,
    twoTierCodeReview:
      typeof raw.twoTierCodeReview === 'boolean'
        ? raw.twoTierCodeReview
        : defaults.twoTierCodeReview,
    maxReviewRounds: Math.min(5, Math.max(1, rounds)),
    defaultReviewDepth: raw.defaultReviewDepth === 'xhigh' ? 'xhigh' : 'high',
    hardenMistakesIntoChecks:
      typeof raw.hardenMistakesIntoChecks === 'boolean'
        ? raw.hardenMistakesIntoChecks
        : defaults.hardenMistakesIntoChecks,
    customBehaviorRules: typeof raw.customBehaviorRules === 'string' ? raw.customBehaviorRules : ''
  }
}

export function normalizeMultiModelTeamWorkspace(
  rawWorkspace: unknown,
  legacyPreset?: Partial<MultiModelTeamPreset> | null
): MultiModelTeamWorkspaceState {
  if (isRecord(rawWorkspace) && Array.isArray(rawWorkspace.groups)) {
    const employees = Array.isArray(rawWorkspace.employees)
      ? rawWorkspace.employees
          .map(normalizeEmployee)
          .filter((e): e is TeamBotEmployee => e !== null)
      : []
    const validEmpIds = new Set(employees.map((e) => e.id))
    const groups: MultiModelTeamGroup[] = []
    for (const rawGroup of rawWorkspace.groups) {
      if (!isRecord(rawGroup) || typeof rawGroup.id !== 'string' || !rawGroup.id.trim()) {
        continue
      }
      const memberIds = Array.isArray(rawGroup.memberEmployeeIds)
        ? rawGroup.memberEmployeeIds.filter(
            (id): id is string => typeof id === 'string' && validEmpIds.has(id)
          )
        : []
      const skillId =
        typeof rawGroup.skillId === 'string' && /^coco-team-[a-z0-9-]+$/i.test(rawGroup.skillId)
          ? rawGroup.skillId
          : `coco-team-${makeShortToken(rawGroup.id, new Set())}`
      groups.push({
        id: rawGroup.id.trim(),
        skillId,
        name:
          typeof rawGroup.name === 'string' && rawGroup.name.trim()
            ? rawGroup.name.trim()
            : '默认协同群',
        description: typeof rawGroup.description === 'string' ? rawGroup.description : '',
        projectDir:
          typeof rawGroup.projectDir === 'string' && rawGroup.projectDir.trim()
            ? rawGroup.projectDir.trim()
            : null,
        templateId:
          rawGroup.templateId === 'tri-model-gold' || rawGroup.templateId === 'dual-model-practical'
            ? rawGroup.templateId
            : 'custom',
        commanderAgent:
          typeof rawGroup.commanderAgent === 'string' && rawGroup.commanderAgent.trim()
            ? rawGroup.commanderAgent.trim()
            : 'claude',
        ...(typeof rawGroup.commanderModelId === 'string' && rawGroup.commanderModelId.trim()
          ? { commanderModelId: rawGroup.commanderModelId.trim() }
          : {}),
        ...(typeof rawGroup.commanderEffort === 'string' && rawGroup.commanderEffort.trim()
          ? { commanderEffort: rawGroup.commanderEffort.trim() }
          : {}),
        advisorAgent:
          typeof rawGroup.advisorAgent === 'string' && rawGroup.advisorAgent.trim()
            ? rawGroup.advisorAgent.trim()
            : 'antigravity',
        ...(typeof rawGroup.advisorModelId === 'string' && rawGroup.advisorModelId.trim()
          ? { advisorModelId: rawGroup.advisorModelId.trim() }
          : {}),
        ...(typeof rawGroup.advisorEffort === 'string' && rawGroup.advisorEffort.trim()
          ? { advisorEffort: rawGroup.advisorEffort.trim() }
          : {}),
        executorAgent:
          typeof rawGroup.executorAgent === 'string' && rawGroup.executorAgent.trim()
            ? rawGroup.executorAgent.trim()
            : 'codex',
        ...(typeof rawGroup.executorModelId === 'string' && rawGroup.executorModelId.trim()
          ? { executorModelId: rawGroup.executorModelId.trim() }
          : {}),
        ...(typeof rawGroup.executorEffort === 'string' && rawGroup.executorEffort.trim()
          ? { executorEffort: rawGroup.executorEffort.trim() }
          : {}),
        memberEmployeeIds: Array.from(new Set(memberIds)),
        ...(typeof rawGroup.nativeBotGroupId === 'string' && rawGroup.nativeBotGroupId.trim()
          ? { nativeBotGroupId: rawGroup.nativeBotGroupId.trim() }
          : {}),
        ...(rawGroup.chatReplyMode === 'commander' ||
        rawGroup.chatReplyMode === 'mentions' ||
        rawGroup.chatReplyMode === 'sequential'
          ? { chatReplyMode: rawGroup.chatReplyMode }
          : {}),
        ...(typeof rawGroup.maxAutoHops === 'number' && Number.isFinite(rawGroup.maxAutoHops)
          ? { maxAutoHops: Math.min(10, Math.max(1, Math.round(rawGroup.maxAutoHops))) }
          : {}),
        rules: normalizeTeamGroupRules(rawGroup.rules),
        createdAt: typeof rawGroup.createdAt === 'number' ? rawGroup.createdAt : Date.now()
      })
    }
    if (groups.length > 0) {
      const activeGroupId =
        typeof rawWorkspace.activeGroupId === 'string' &&
        groups.some((g) => g.id === rawWorkspace.activeGroupId)
          ? rawWorkspace.activeGroupId
          : groups[0]!.id
      return { activeGroupId, groups, employees }
    }
    if (rawWorkspace.groups.length === 0) {
      return { activeGroupId: '', groups: [], employees }
    }
  }

  const migrated = normalizeMultiModelTeamPreset(legacyPreset)
  const existingEmpIds = new Set<string>()
  const starters = buildStarterEmployeesForGroup(migrated, existingEmpIds, 'grp-default')
  const defaultGroup: MultiModelTeamGroup = {
    id: 'grp-default',
    skillId: 'coco-team-default',
    name: '默认主力协同群',
    description: '默认多模型协同群组，支持自定义角色、群规则与独立记忆库',
    projectDir: null,
    templateId: migrated.templateId,
    commanderAgent: migrated.commanderAgent,
    advisorAgent: migrated.advisorAgent,
    executorAgent: migrated.executorAgent,
    memberEmployeeIds: starters.map((e) => e.id),
    rules: buildDefaultTeamGroupRules(migrated),
    createdAt: Date.now()
  }
  return {
    activeGroupId: defaultGroup.id,
    groups: [defaultGroup],
    employees: starters
  }
}
