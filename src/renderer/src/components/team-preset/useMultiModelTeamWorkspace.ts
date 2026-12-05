import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { COCO_MULTI_MODEL_TEAM_SKILL_ID } from '../../../../shared/orchestration/multi-model-team-preset'
import {
  deleteEmployeePermanently,
  hasSharedProjectDir,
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
import {
  appendEmployeeToGroup,
  createGroupAndInitMemory,
  deleteGroupAndCleanupAll,
  importGroupTemplateIntoWorkspace,
  uninstallPreviousProjectDirSkillIfChanged
} from './teamGroupWorkspaceMutations'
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
    () =>
      workspace.groups.find((g) => g.id === workspace.activeGroupId) ?? workspace.groups[0] ?? null,
    [workspace]
  )
  const inGroupEmployees = useMemo(
    () =>
      activeGroup
        ? workspace.employees.filter((e) => activeGroup.memberEmployeeIds.includes(e.id))
        : [],
    [activeGroup, workspace.employees]
  )
  const isolateWithinProject = useMemo(
    () => (activeGroup ? hasSharedProjectDir(workspace.groups, activeGroup.id) : false),
    [activeGroup, workspace.groups]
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
    if (!activeGroup) {
      setMemoryPaths(null)
      setActiveGroupSkillSynced(false)
      return
    }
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
  }, [activeGroup, isolateWithinProject])

  const agentOptions = useMemo(() => buildSelectableAgentOptions(detectedIds), [detectedIds])

  const persistWorkspace = useCallback(
    (next: MultiModelTeamWorkspaceState) => {
      void updateSettings({ multiModelTeamWorkspace: next })
    },
    [updateSettings]
  )

  const withActive = (fn: (group: MultiModelTeamGroup) => void): void => {
    if (activeGroup) {
      fn(activeGroup)
    }
  }

  const patchActiveGroup = (updates: Partial<MultiModelTeamGroup>): void =>
    withActive((g) => {
      markDirty(g.id)
      persistWorkspace({
        ...workspace,
        groups: workspace.groups.map((item) => (item.id === g.id ? { ...item, ...updates } : item))
      })
    })

  const patchActiveRules = (updates: Partial<TeamGroupRules>): void =>
    withActive((g) => patchActiveGroup({ rules: { ...g.rules, ...updates } }))

  const generatedMarkdown = useMemo(
    () =>
      activeGroup ? renderTeamGroupSkillMarkdown(activeGroup, inGroupEmployees, memoryPaths) : '',
    [activeGroup, inGroupEmployees, memoryPaths]
  )

  const handleCreateGroup = (input: CreateTeamGroupInput): Promise<void> =>
    createGroupAndInitMemory(workspace, input, async (nextWs) => {
      await updateSettings({ multiModelTeamWorkspace: nextWs })
    })

  const handleDeleteGroup = (group: MultiModelTeamGroup): Promise<void> =>
    deleteGroupAndCleanupAll(workspace, group, persistWorkspace, refreshInstalledSkills)

  const handleSelectCoreRoleAgent = (role: TeamCoreRole, agentId: string): void =>
    withActive((g) => {
      markDirty(g.id)
      persistWorkspace(syncGroupCoreRoleAgent(workspace, g.id, role, agentId))
    })

  const handleSelectCoreRoleModelEffort = (
    role: TeamCoreRole,
    patch: { modelId?: string | null; effort?: string | null }
  ): void =>
    withActive((g) => {
      markDirty(g.id)
      persistWorkspace(syncGroupCoreRoleModelEffort(workspace, g.id, role, patch))
    })

  const handleUpdateProjectDir = async (nextProjectDir: string | null): Promise<void> => {
    if (!activeGroup) {
      return
    }
    await uninstallPreviousProjectDirSkillIfChanged(
      activeGroup.skillId,
      activeGroup.projectDir,
      nextProjectDir
    )
    patchActiveGroup({ projectDir: nextProjectDir })
    setActiveGroupSkillSynced(false)
    refreshInstalledSkills()
  }

  const handleSaveEmployee = (payload: Omit<TeamBotEmployee, 'id'> & { id?: string }): void =>
    withActive((g) => {
      markDirty(g.id)
      if (payload.id) {
        const existing = workspace.employees.find((e) => e.id === payload.id)
        persistWorkspace(
          syncEmployeeUpdateWithGroup(workspace, { ...existing, ...payload, id: payload.id })
        )
        toast.success(`已更新员工：${payload.name}`)
        return
      }
      const created: TeamBotEmployee = {
        ...payload,
        id: `emp-${Date.now().toString(36)}`,
        ownerGroupId: g.id
      }
      persistWorkspace(appendEmployeeToGroup(workspace, g.id, created))
      toast.success(`已新建并拉入员工：${created.name}`)
    })

  const handleToggleEmployeeInGroup = (employeeId: string, inGroup: boolean): void =>
    withActive((g) => {
      markDirty(g.id)
      if (!inGroup) {
        persistWorkspace(removeEmployeeFromGroup(workspace, g.id, employeeId))
        return
      }
      patchActiveGroup({
        memberEmployeeIds: Array.from(new Set([...g.memberEmployeeIds, employeeId]))
      })
    })

  const handleDeleteEmployee = (emp: TeamBotEmployee): void => {
    persistWorkspace(deleteEmployeePermanently(workspace, emp.id))
    toast.success(`已永久删除员工：${emp.name}`)
  }

  const handleImportTemplate = (rawJson: string): boolean =>
    importGroupTemplateIntoWorkspace(workspace, rawJson, persistWorkspace)

  const handlePullNativeBot = (nativeBot: { id: string; name: string; agent?: string }): void =>
    withActive((g) => {
      markDirty(g.id)
      persistWorkspace(appendEmployeeToGroup(workspace, g.id, createNativeBotEmployee(nativeBot)))
      toast.success(`已将原生 Bot「${nativeBot.name}」拉入当前群组`)
    })

  const runBusy = async <T>(task: () => Promise<T>): Promise<T> => {
    setBusy(true)
    try {
      return await task()
    } finally {
      setBusy(false)
    }
  }

  const handleApplyAndSync = (): Promise<boolean> =>
    activeGroup
      ? runBusy(() =>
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
      : Promise.resolve(false)

  const handleRemoveSkill = (): Promise<void> =>
    activeGroup
      ? runBusy(() =>
          removeTeamGroupSkillAction(activeGroup, () => {
            setActiveGroupSkillSynced(false)
            refreshInstalledSkills()
          })
        )
      : Promise.resolve()

  const handleCleanLegacySkill = (): Promise<void> =>
    runBusy(() => cleanLegacyGlobalTeamSkill(refreshInstalledSkills))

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
    isActiveGroupDirty: activeGroup ? dirtyGroupIds.has(activeGroup.id) : false,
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
    handleCopyLaunchPrompt: () =>
      activeGroup ? copyGroupLaunchPromptAction(activeGroup, memoryPaths) : Promise.resolve(),
    handleExportTemplate: () =>
      activeGroup ? exportGroupTemplateAction(activeGroup, workspace.employees) : Promise.resolve(),
    handleImportTemplate
  }
}
