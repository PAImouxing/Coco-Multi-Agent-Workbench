import { COCO_PLAIN_HUMAN_TONE_PROTOCOL } from './plain-human-tone'
import type {
  MultiModelTeamGroup,
  MultiModelTeamWorkspaceState,
  TeamBotEmployee,
  TeamGroupRules
} from './multi-model-team-groups'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function makeShortToken(seed: string, existing: ReadonlySet<string>): string {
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

function normalizeImportedRules(raw: unknown): TeamGroupRules {
  if (!isRecord(raw)) {
    return {
      oneTurnAlignmentAndThreeQuestions: true,
      githubFirstReuse: true,
      aiComplianceAndSafety: true,
      projectMemoryLoop: true,
      dualDraftPlans: true,
      advisorCopyReview: true,
      twoTierCodeReview: true,
      maxReviewRounds: 2,
      defaultReviewDepth: 'high',
      hardenMistakesIntoChecks: true,
      customBehaviorRules: ''
    }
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
    dualDraftPlans: typeof raw.dualDraftPlans === 'boolean' ? raw.dualDraftPlans : true,
    advisorCopyReview: typeof raw.advisorCopyReview === 'boolean' ? raw.advisorCopyReview : true,
    twoTierCodeReview: typeof raw.twoTierCodeReview === 'boolean' ? raw.twoTierCodeReview : true,
    maxReviewRounds: Math.min(5, Math.max(1, rounds)),
    defaultReviewDepth: raw.defaultReviewDepth === 'xhigh' ? 'xhigh' : 'high',
    hardenMistakesIntoChecks:
      typeof raw.hardenMistakesIntoChecks === 'boolean' ? raw.hardenMistakesIntoChecks : true,
    customBehaviorRules: typeof raw.customBehaviorRules === 'string' ? raw.customBehaviorRules : ''
  }
}

export function buildGroupLaunchPrompt(group: MultiModelTeamGroup, memoryDirPath: string): string {
  return [
    `进入协同群「${group.name}」，先读取本群独立记忆库（${memoryDirPath} 下的 BASELINE.md 与 STATE_LOG.md）报锚点，之后按 /${group.skillId} 调度在群助手分工协作。`,
    COCO_PLAIN_HUMAN_TONE_PROTOCOL
  ].join('\n\n')
}

export function exportTeamGroupTemplateJson(
  group: MultiModelTeamGroup,
  allEmployees: readonly TeamBotEmployee[]
): string {
  const members = allEmployees
    .filter((e) => group.memberEmployeeIds.includes(e.id))
    .map(({ name, roleTitle, agentId, readOnly, duties, customRules }) => ({
      name,
      roleTitle,
      agentId,
      readOnly,
      duties,
      customRules
    }))
  return JSON.stringify(
    {
      schemaVersion: 1,
      group: {
        name: group.name,
        description: group.description,
        templateId: group.templateId,
        commanderAgent: group.commanderAgent,
        advisorAgent: group.advisorAgent,
        executorAgent: group.executorAgent,
        rules: group.rules
      },
      employees: members
    },
    null,
    2
  )
}

export function importTeamGroupTemplateJson(
  jsonText: string,
  workspace: MultiModelTeamWorkspaceState
):
  | { ok: true; workspace: MultiModelTeamWorkspaceState; group: MultiModelTeamGroup }
  | { ok: false; error: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    return { ok: false, error: '模板 JSON 格式无效，无法解析。' }
  }
  if (!isRecord(parsed) || !isRecord(parsed.group)) {
    return { ok: false, error: '缺少有效的 group 配置字段。' }
  }
  const rawGroup = parsed.group
  const name =
    typeof rawGroup.name === 'string' && rawGroup.name.trim() ? rawGroup.name.trim() : '导入协同群'
  const existingGroupIds = new Set(workspace.groups.map((g) => g.id))
  const existingSkillSlugs = new Set(
    workspace.groups.map((g) => g.skillId.replace(/^coco-team-/, ''))
  )
  const existingEmpIds = new Set(workspace.employees.map((e) => e.id))

  const importedEmployees: TeamBotEmployee[] = []
  if (Array.isArray(parsed.employees)) {
    for (const item of parsed.employees) {
      if (!isRecord(item)) {
        continue
      }
      const id = makeUniqueId('emp', existingEmpIds)
      existingEmpIds.add(id)
      importedEmployees.push({
        id,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : '协作成员',
        roleTitle:
          typeof item.roleTitle === 'string' && item.roleTitle.trim()
            ? item.roleTitle.trim()
            : '协作成员',
        agentId:
          typeof item.agentId === 'string' && item.agentId.trim()
            ? item.agentId.trim()
            : 'antigravity',
        readOnly: item.readOnly === true,
        duties: typeof item.duties === 'string' ? item.duties : '',
        customRules: typeof item.customRules === 'string' ? item.customRules : '',
        source: 'custom'
      })
    }
  }

  const groupId = makeUniqueId('grp', existingGroupIds)
  const skillId = `coco-team-${makeShortToken(name, existingSkillSlugs)}`
  const group: MultiModelTeamGroup = {
    id: groupId,
    skillId,
    name,
    description: typeof rawGroup.description === 'string' ? rawGroup.description : '',
    projectDir: null,
    templateId: 'custom',
    commanderAgent:
      typeof rawGroup.commanderAgent === 'string' && rawGroup.commanderAgent.trim()
        ? rawGroup.commanderAgent.trim()
        : 'claude',
    advisorAgent:
      typeof rawGroup.advisorAgent === 'string' && rawGroup.advisorAgent.trim()
        ? rawGroup.advisorAgent.trim()
        : 'antigravity',
    executorAgent:
      typeof rawGroup.executorAgent === 'string' && rawGroup.executorAgent.trim()
        ? rawGroup.executorAgent.trim()
        : 'codex',
    memberEmployeeIds: importedEmployees.map((e) => e.id),
    rules: normalizeImportedRules(rawGroup.rules),
    createdAt: Date.now()
  }

  return {
    ok: true,
    group,
    workspace: {
      activeGroupId: group.id,
      groups: [...workspace.groups, group],
      employees: [...workspace.employees, ...importedEmployees]
    }
  }
}
