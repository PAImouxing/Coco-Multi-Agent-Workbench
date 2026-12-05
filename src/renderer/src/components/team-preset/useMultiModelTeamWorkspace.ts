import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { COCO_MULTI_MODEL_TEAM_SKILL_ID } from '../../../../shared/orchestration/multi-model-team-preset'
import {
  createTeamGroupWithStarterBots,
  deleteEmployeePermanently,
  deleteTeamGroupAndCleanup,
  hasSharedProjectDir,
  importTeamGroupTemplateJson,
  normalizeMultiModelTeamWorkspace,
  removeEmployeeFromGroup,
  syncEmployeeUpdateWithGroup,
  syncGroupCoreRoleAgent,
  syncGroupCoreRoleModelEffort,
  type CreateTeamGroupInput,
  type MultiModelTeamGroup,
  type MultiModelTeamWorkspaceState,
  type TeamBotEmployee,
  type TeamCoreRole,
  type TeamGroupMemoryPaths,
  type TeamGroupRules
} from '../../../../shared/orchestration/multi-model-team-groups'
import { renderTeamGroupSkillMarkdown } from '../../../../shared/orchestration/multi-model-team-group-skill'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { useAppStore } from '@/store/index'
import { cleanupTeamGroupNativeRoomOnDelete } from './teamGroupNativeRoomActions'
import {
  buildSelectableAgentOptions,
  cleanLegacyGlobalTeamSkill,
  copyGroupLaunchPromptAction,
  createNativeBotEmployee,
  exportGroupTemplateAction,
  probeProjectSyncedSkillIds,
  removeTeamGroupSkillAction,
  syncActiveTeamGroupSkill
} from './teamGroupSkillActions'

export function useMultiModelTeamWorkspace() {
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const closeTeamPage = useAppStore((state) => state.closeTeamPage)
  const { detectedIds } = useDetectedAgents({ kind: 'local' })

  const workspace = useMemo(
    () =>
      normalizeMultiModelTeamWorkspace(
        settings?.multiModelTeamWorkspace,
        settings?.multiModelTeamPreset
      ),
    [settings?.multiModelTeamPreset, settings?.multiModelTeamWorkspace]
  )
  const activeGroup = useMemo(
    () => workspace.groups.find((g) => g.id === workspace.activeGroupId) ?? workspace.groups[0]!,
    [workspace]
  )
  const inGroupEmployees = useMemo(
    () => workspace.employees.filter((e) => activeGroup.memberEmployeeIds.includes(e.id)),
    [activeGroup.memberEmployeeIds, workspace.employees]
  )
  const isolateWithinProject = useMemo(
    () => hasSharedProjectDir(workspace.groups, activeGroup.id),
    [activeGroup.id, workspace.groups]
  )

  const [syncedSkillIds, setSyncedSkillIds] = useState<Set<string>>(() => new Set())
  const [projectSyncedSkillIds, setProjectSyncedSkillIds] = useState<Set<string>>(() => new Set())
  const [dirtyGroupIds, setDirtyGroupIds] = useState<Set<string>>(() => new Set())
  const [activeGroupSkillSynced, setActiveGroupSkillSynced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [memoryPaths, setMemoryPaths] = useState<TeamGroupMemoryPaths | null>(null)

  const markDirty = (id: string): void =>
    setDirtyGroupIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))
  const clearDirty = (id: string): void =>
    setDirtyGroupIds((prev) => new Set(Array.from(prev).filter((item) => item !== id)))

  const refreshInstalledSkills = useCallback(() => {
    void window.api.skills
      .marketplaceListInstalled()
      .then((ids) => setSyncedSkillIds(new Set(ids)))
      .catch(() => {})
    void probeProjectSyncedSkillIds(workspace.groups).then(setProjectSyncedSkillIds)
  }, [workspace.groups])

  useEffect(() => {
    refreshInstalledSkills()
  }, [refreshInstalledSkills])

  useEffect(() => {
    let cancelled = false
    void window.api.skills
      .teamGroupReadMemory({
        groupId: activeGroup.id,
        projectDir: activeGroup.projectDir,
        isolateWithinProject,
        skillId: activeGroup.skillId
      })
      .then((res) => {
        if (!cancelled && res.ok) {
          setMemoryPaths(res.paths)
          setActiveGroupSkillSynced(res.skillSynced === true)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [activeGroup.id, activeGroup.projectDir, activeGroup.skillId, isolateWithinProject])

  const agentOptions = useMemo(() => buildSelectableAgentOptions(detectedIds), [detectedIds])

  const persistWorkspace = useCallback(
    (next: MultiModelTeamWorkspaceState) => {
      void updateSettings({ multiModelTeamWorkspace: next })
    },
    [updateSettings]
  )

  const patchActiveGroup = (updates: Partial<MultiModelTeamGroup>): void => {
    markDirty(activeGroup.id)
    persistWorkspace({
      ...workspace,
      groups: workspace.groups.map((g) => (g.id === activeGroup.id ? { ...g, ...updates } : g))
    })
  }

  const patchActiveRules = (updates: Partial<TeamGroupRules>): void => {
    patchActiveGroup({ rules: { ...activeGroup.rules, ...updates } })
  }

  const generatedMarkdown = useMemo(
    () => renderTeamGroupSkillMarkdown(activeGroup, inGroupEmployees, memoryPaths),
    [activeGroup, inGroupEmployees, memoryPaths]
  )

  const handleCreateGroup = async (input: CreateTeamGroupInput): Promise<void> => {
    const { group, workspace: nextWs } = createTeamGroupWithStarterBots(workspace, input)
    await updateSettings({ multiModelTeamWorkspace: nextWs })
    await window.api.skills.teamGroupInitMemory({
      groupId: group.id,
      groupName: group.name,
      projectDir: group.projectDir,
      isolateWithinProject: hasSharedProjectDir(nextWs.groups, group.id)
    })
    toast.success(`已创建群组「${group.name}」（${group.memberEmployeeIds.length} 人）`)
  }

  const handleDeleteGroup = async (group: MultiModelTeamGroup): Promise<void> => {
    if (workspace.groups.length <= 1) {
      return
    }
    await window.api.skills.marketplaceUninstall(group.skillId, { projectDir: group.projectDir })
    await cleanupTeamGroupNativeRoomOnDelete(workspace, group.id)
    persistWorkspace(deleteTeamGroupAndCleanup(workspace, group.id))
    refreshInstalledSkills()
    toast.success(`已删除群组「${group.name}」、专属员工与技能（磁盘记忆库文件已安全保留）`)
  }

  const handleSelectCoreRoleAgent = (role: TeamCoreRole, agentId: string): void => {
    markDirty(activeGroup.id)
    persistWorkspace(syncGroupCoreRoleAgent(workspace, activeGroup.id, role, agentId))
  }

  const handleSelectCoreRoleModelEffort = (
    role: TeamCoreRole,
    patch: { modelId?: string | null; effort?: string | null }
  ): void => {
    markDirty(activeGroup.id)
    persistWorkspace(syncGroupCoreRoleModelEffort(workspace, activeGroup.id, role, patch))
  }

  const handleUpdateProjectDir = async (nextProjectDir: string | null): Promise<void> => {
    const prevProjectDir = activeGroup.projectDir
    if (prevProjectDir && prevProjectDir !== nextProjectDir) {
      await window.api.skills.marketplaceUninstall(activeGroup.skillId, {
        projectDir: prevProjectDir
      })
    }
    patchActiveGroup({ projectDir: nextProjectDir })
    setActiveGroupSkillSynced(false)
    refreshInstalledSkills()
  }

  const handleSaveEmployee = (payload: Omit<TeamBotEmployee, 'id'> & { id?: string }): void => {
    markDirty(activeGroup.id)
    if (payload.id) {
      const existing = workspace.employees.find((e) => e.id === payload.id)
      const updated: TeamBotEmployee = { ...existing, ...payload, id: payload.id }
      persistWorkspace(syncEmployeeUpdateWithGroup(workspace, updated))
      toast.success(`已更新员工：${payload.name}`)
      return
    }
    const newId = `emp-${Date.now().toString(36)}`
    const created: TeamBotEmployee = { ...payload, id: newId, ownerGroupId: activeGroup.id }
    persistWorkspace({
      ...workspace,
      employees: [...workspace.employees, created],
      groups: workspace.groups.map((g) =>
        g.id === activeGroup.id ? { ...g, memberEmployeeIds: [...g.memberEmployeeIds, newId] } : g
      )
    })
    toast.success(`已新建并拉入员工：${created.name}`)
  }

  const handleToggleEmployeeInGroup = (employeeId: string, inGroup: boolean): void => {
    markDirty(activeGroup.id)
    if (!inGroup) {
      persistWorkspace(removeEmployeeFromGroup(workspace, activeGroup.id, employeeId))
      return
    }
    patchActiveGroup({
      memberEmployeeIds: Array.from(new Set([...activeGroup.memberEmployeeIds, employeeId]))
    })
  }

  const handleDeleteEmployee = (emp: TeamBotEmployee): void => {
    persistWorkspace(deleteEmployeePermanently(workspace, emp.id))
    toast.success(`已永久删除员工：${emp.name}`)
  }

  const handlePullNativeBot = (nativeBot: { id: string; name: string; agent?: string }): void => {
    markDirty(activeGroup.id)
    const created = createNativeBotEmployee(nativeBot)
    persistWorkspace({
      ...workspace,
      employees: [...workspace.employees, created],
      groups: workspace.groups.map((g) =>
        g.id === activeGroup.id
          ? { ...g, memberEmployeeIds: [...g.memberEmployeeIds, created.id] }
          : g
      )
    })
    toast.success(`已将原生 Bot「${nativeBot.name}」拉入当前群组`)
  }

  const runBusy = async <T>(task: () => Promise<T>): Promise<T> => {
    setBusy(true)
    try {
      return await task()
    } finally {
      setBusy(false)
    }
  }

  const handleApplyAndSync = (): Promise<boolean> =>
    runBusy(() =>
      syncActiveTeamGroupSkill({
        workspace,
        activeGroup,
        inGroupEmployees,
        isolateWithinProject,
        memoryPaths,
        updateSettings,
        onMemoryPaths: setMemoryPaths,
        onSynced: () => {
          setActiveGroupSkillSynced(true)
          clearDirty(activeGroup.id)
          refreshInstalledSkills()
        }
      })
    )

  const handleRemoveSkill = (): Promise<void> =>
    runBusy(() =>
      removeTeamGroupSkillAction(activeGroup, () => {
        setActiveGroupSkillSynced(false)
        refreshInstalledSkills()
      })
    )

  const handleCleanLegacySkill = (): Promise<void> =>
    runBusy(() => cleanLegacyGlobalTeamSkill(refreshInstalledSkills))

  const handleImportTemplate = (rawJson: string): boolean => {
    const res = importTeamGroupTemplateJson(rawJson, workspace)
    if (!res.ok) {
      toast.error(res.error)
      return false
    }
    persistWorkspace(res.workspace)
    toast.success(`已导入协同群「${res.group.name}」`)
    return true
  }

  const allSyncedSkillIds = useMemo(
    () => new Set([...syncedSkillIds, ...projectSyncedSkillIds]),
    [projectSyncedSkillIds, syncedSkillIds]
  )

  return {
    workspace,
    activeGroup,
    inGroupEmployees,
    isolateWithinProject,
    agentOptions,
    detectedIds,
    memoryPaths,
    syncedSkillIds: allSyncedSkillIds,
    activeGroupSkillSynced,
    isActiveGroupDirty: dirtyGroupIds.has(activeGroup.id),
    hasLegacyGlobalSkill: syncedSkillIds.has(COCO_MULTI_MODEL_TEAM_SKILL_ID),
    busy,
    generatedMarkdown,
    closeTeamPage,
    persistWorkspace,
    setMemoryPaths,
    setActiveGroupSkillSynced,
    selectGroup: (id: string) => persistWorkspace({ ...workspace, activeGroupId: id }),
    patchActiveGroup,
    patchActiveRules,
    handleCreateGroup,
    handleDeleteGroup,
    handleSelectCoreRoleAgent,
    handleSelectCoreRoleModelEffort,
    handleUpdateProjectDir,
    handleSaveEmployee,
    handleToggleEmployeeInGroup,
    handleDeleteEmployee,
    handlePullNativeBot,
    handleApplyAndSync,
    handleRemoveSkill,
    handleCleanLegacySkill,
    handleCopyLaunchPrompt: () => copyGroupLaunchPromptAction(activeGroup, memoryPaths),
    handleExportTemplate: () => exportGroupTemplateAction(activeGroup, workspace.employees),
    handleImportTemplate
  }
}
