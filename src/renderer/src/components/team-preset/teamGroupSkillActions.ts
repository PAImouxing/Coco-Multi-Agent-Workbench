import { toast } from 'sonner'
import {
  COCO_MULTI_MODEL_TEAM_SKILL_ID,
  MULTI_MODEL_AGENT_OPTIONS
} from '../../../../shared/orchestration/multi-model-team-preset'
import {
  buildGroupLaunchPrompt,
  exportTeamGroupTemplateJson,
  type MultiModelTeamGroup,
  type MultiModelTeamWorkspaceState,
  type TeamBotEmployee,
  type TeamGroupMemoryPaths
} from '../../../../shared/orchestration/multi-model-team-groups'
import { renderTeamGroupSkillMarkdown } from '../../../../shared/orchestration/multi-model-team-group-skill'
import type { SelectableAgentOption } from './TeamRoleCard'

export function buildSelectableAgentOptions(
  detectedIds: readonly string[] | null | undefined
): SelectableAgentOption[] {
  const installedIds = detectedIds ?? []
  const installedSet = new Set<string>(installedIds)
  const list: SelectableAgentOption[] = MULTI_MODEL_AGENT_OPTIONS.map((item) => ({
    id: item.id,
    label: item.label,
    strength: item.strength,
    installed: installedSet.has(item.id)
  }))
  const known = new Set(list.map((item) => item.id))
  for (const id of installedIds) {
    if (!known.has(id)) {
      list.push({ id, label: id, installed: true })
      known.add(id)
    }
  }
  return list
}

export async function copyGroupLaunchPromptAction(
  group: MultiModelTeamGroup,
  memoryPaths: TeamGroupMemoryPaths | null
): Promise<void> {
  const dir = memoryPaths?.memoryDir ?? `~/.coco/team-groups/${group.id}/memory`
  await navigator.clipboard.writeText(buildGroupLaunchPrompt(group, dir))
  toast.success('已复制本群启动口令，可直接粘贴到新对话激活本群（防串群）')
}

export async function exportGroupTemplateAction(
  group: MultiModelTeamGroup,
  employees: readonly TeamBotEmployee[]
): Promise<void> {
  await navigator.clipboard.writeText(exportTeamGroupTemplateJson(group, employees))
  toast.success('已复制群配置模板 JSON（已自动剥离本机路径）')
}

export async function syncActiveTeamGroupSkill(params: {
  workspace: MultiModelTeamWorkspaceState
  activeGroup: MultiModelTeamGroup
  inGroupEmployees: readonly TeamBotEmployee[]
  isolateWithinProject: boolean
  memoryPaths: TeamGroupMemoryPaths | null
  updateSettings: (partial: {
    multiModelTeamWorkspace: MultiModelTeamWorkspaceState
  }) => Promise<void>
  onMemoryPaths: (paths: TeamGroupMemoryPaths) => void
  onSynced: () => void
}): Promise<void> {
  await params.updateSettings({ multiModelTeamWorkspace: params.workspace })
  const initRes = await window.api.skills.teamGroupInitMemory({
    groupId: params.activeGroup.id,
    groupName: params.activeGroup.name,
    projectDir: params.activeGroup.projectDir,
    isolateWithinProject: params.isolateWithinProject
  })
  const resolvedPaths = initRes.ok ? initRes.paths : params.memoryPaths
  if (initRes.ok) {
    params.onMemoryPaths(initRes.paths)
  }
  const targetAgentIds = Array.from(
    new Set([
      params.activeGroup.commanderAgent,
      params.activeGroup.advisorAgent,
      params.activeGroup.executorAgent,
      ...params.inGroupEmployees.map((e) => e.agentId)
    ])
  )
  const content = renderTeamGroupSkillMarkdown(
    params.activeGroup,
    params.inGroupEmployees,
    resolvedPaths
  )
  const result = await window.api.skills.marketplaceWriteLocal({
    skillId: params.activeGroup.skillId,
    content,
    targetAgentIds,
    projectDir: params.activeGroup.projectDir,
    cleanOtherRoots: true
  })
  if (result.ok) {
    params.onSynced()
    const count = result.installedPaths?.length ?? 1
    const scopeText = params.activeGroup.projectDir ? '项目级目录（零全局污染）' : '全局代理目录'
    toast.success(`已同步 /${params.activeGroup.skillId} 至 ${count} 个${scopeText}并清理旧残留`)
  } else {
    toast.error(result.error)
  }
}

export async function removeTeamGroupSkillAction(
  group: MultiModelTeamGroup,
  onRemoved: () => void
): Promise<void> {
  const res = await window.api.skills.marketplaceUninstall(group.skillId, {
    projectDir: group.projectDir
  })
  if (res.ok) {
    onRemoved()
    toast.success(`已移除本群技能 /${group.skillId}`)
  } else {
    toast.error(res.error)
  }
}

export async function cleanLegacyGlobalTeamSkill(onCleaned: () => void): Promise<void> {
  const res = await window.api.skills.marketplaceUninstall(COCO_MULTI_MODEL_TEAM_SKILL_ID)
  if (res.ok) {
    onCleaned()
    toast.success('已清理旧版全局单团队技能 coco-multi-model-team')
  } else {
    toast.error(res.error)
  }
}
