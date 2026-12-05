import { toast } from 'sonner'
import {
  createTeamGroupWithStarterBots,
  deleteTeamGroupAndCleanup,
  hasSharedProjectDir,
  importTeamGroupTemplateJson,
  type CreateTeamGroupInput,
  type MultiModelTeamGroup,
  type MultiModelTeamWorkspaceState,
  type TeamBotEmployee
} from '../../../../shared/orchestration/multi-model-team-groups'
import { cleanupTeamGroupNativeRoomOnDelete } from './teamGroupNativeRoomActions'

export async function createGroupAndInitMemory(
  workspace: MultiModelTeamWorkspaceState,
  input: CreateTeamGroupInput,
  saveWorkspace: (next: MultiModelTeamWorkspaceState) => Promise<void>
): Promise<void> {
  const { group, workspace: nextWs } = createTeamGroupWithStarterBots(workspace, input)
  await saveWorkspace(nextWs)
  await window.api.skills.teamGroupInitMemory({
    groupId: group.id,
    groupName: group.name,
    projectDir: group.projectDir,
    isolateWithinProject: hasSharedProjectDir(nextWs.groups, group.id)
  })
  toast.success(`已创建群组「${group.name}」（${group.memberEmployeeIds.length} 人）`)
}

export async function deleteGroupAndCleanupAll(
  workspace: MultiModelTeamWorkspaceState,
  group: MultiModelTeamGroup,
  persistWorkspace: (next: MultiModelTeamWorkspaceState) => void,
  refreshInstalledSkills: () => void
): Promise<void> {
  await window.api.skills.marketplaceUninstall(group.skillId, { projectDir: group.projectDir })
  await cleanupTeamGroupNativeRoomOnDelete(workspace, group.id)
  persistWorkspace(deleteTeamGroupAndCleanup(workspace, group.id))
  refreshInstalledSkills()
  toast.success(`已删除群组「${group.name}」、专属员工与技能（磁盘记忆库文件已安全保留）`)
}

export async function uninstallPreviousProjectDirSkillIfChanged(
  skillId: string,
  prevProjectDir: string | null,
  nextProjectDir: string | null
): Promise<void> {
  if (prevProjectDir && prevProjectDir !== nextProjectDir) {
    await window.api.skills.marketplaceUninstall(skillId, { projectDir: prevProjectDir })
  }
}

export function importGroupTemplateIntoWorkspace(
  workspace: MultiModelTeamWorkspaceState,
  rawJson: string,
  persistWorkspace: (next: MultiModelTeamWorkspaceState) => void
): boolean {
  const res = importTeamGroupTemplateJson(rawJson, workspace)
  if (!res.ok) {
    toast.error(res.error)
    return false
  }
  persistWorkspace(res.workspace)
  toast.success(`已导入群组「${res.group.name}」`)
  return true
}

export function appendEmployeeToGroup(
  workspace: MultiModelTeamWorkspaceState,
  groupId: string,
  created: TeamBotEmployee
): MultiModelTeamWorkspaceState {
  return {
    ...workspace,
    employees: [...workspace.employees, created],
    groups: workspace.groups.map((item) =>
      item.id === groupId
        ? { ...item, memberEmployeeIds: [...item.memberEmployeeIds, created.id] }
        : item
    )
  }
}
