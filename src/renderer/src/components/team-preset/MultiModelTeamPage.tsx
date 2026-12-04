import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Database, Eye, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { MULTI_MODEL_AGENT_OPTIONS } from '../../../../shared/orchestration/multi-model-team-preset'
import {
  buildGroupLaunchPrompt,
  createTeamGroupWithStarterBots,
  deleteEmployeePermanently,
  exportTeamGroupTemplateJson,
  importTeamGroupTemplateJson,
  normalizeMultiModelTeamWorkspace,
  removeEmployeeFromGroup,
  type CreateTeamGroupInput,
  type MultiModelTeamGroup,
  type MultiModelTeamWorkspaceState,
  type TeamBotEmployee,
  type TeamGroupMemoryPaths,
  type TeamGroupRules
} from '../../../../shared/orchestration/multi-model-team-groups'
import { renderTeamGroupSkillMarkdown } from '../../../../shared/orchestration/multi-model-team-group-skill'
import { Button } from '@/components/ui/button'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { TeamBotEmployeeDialog } from './TeamBotEmployeeDialog'
import { TeamGroupCreateDialog } from './TeamGroupCreateDialog'
import { TeamGroupHeaderBar, TeamGroupImportDialog } from './TeamGroupHeaderBar'
import { TeamGroupLeftPanel } from './TeamGroupLeftPanel'
import { TeamGroupMemoryTab } from './TeamGroupMemoryTab'
import { TeamGroupRulesTab } from './TeamGroupRulesTab'
import type { SelectableAgentOption } from './TeamRoleCard'

type ActiveTab = 'rules' | 'memory' | 'preview'

export default function MultiModelTeamPage(): React.JSX.Element {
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

  const [activeTab, setActiveTab] = useState<ActiveTab>('rules')
  const [syncedSkillIds, setSyncedSkillIds] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const [memoryPaths, setMemoryPaths] = useState<TeamGroupMemoryPaths | null>(null)
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [employeeDialogOpen, setEmployeeDialogOpen] = useState(false)
  const [editingEmployee, setEditingEmployee] = useState<TeamBotEmployee | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importJson, setImportJson] = useState('')

  const refreshInstalledSkills = useCallback(() => {
    void window.api.skills
      .marketplaceListInstalled()
      .then((ids) => setSyncedSkillIds(new Set(ids)))
      .catch(() => {})
  }, [])

  useEffect(() => {
    refreshInstalledSkills()
  }, [refreshInstalledSkills])

  const agentOptions = useMemo<SelectableAgentOption[]>(() => {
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
  }, [detectedIds])

  const persistWorkspace = useCallback(
    (next: MultiModelTeamWorkspaceState) => {
      void updateSettings({ multiModelTeamWorkspace: next })
    },
    [updateSettings]
  )

  const patchActiveGroup = (updates: Partial<MultiModelTeamGroup>): void => {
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
    const created = createTeamGroupWithStarterBots(workspace, input)
    await updateSettings({ multiModelTeamWorkspace: created.workspace })
    await window.api.skills.teamGroupInitMemory({
      groupId: created.group.id,
      groupName: created.group.name,
      projectDir: created.group.projectDir
    })
    toast.success(`已创建协同群「${created.group.name}」并自动建好 3 位初始 Bot 员工与独立记忆库`)
  }

  const handleDeleteGroup = async (group: MultiModelTeamGroup): Promise<void> => {
    const remaining = workspace.groups.filter((g) => g.id !== group.id)
    if (remaining.length === 0) {
      return
    }
    await window.api.skills.marketplaceUninstall(group.skillId)
    persistWorkspace({
      ...workspace,
      activeGroupId:
        workspace.activeGroupId === group.id ? remaining[0]!.id : workspace.activeGroupId,
      groups: remaining
    })
    refreshInstalledSkills()
    toast.success(`已删除群组「${group.name}」配置与技能（磁盘记忆库文件已安全保留）`)
  }

  const handleSaveEmployee = (payload: Omit<TeamBotEmployee, 'id'> & { id?: string }): void => {
    if (payload.id) {
      persistWorkspace({
        ...workspace,
        employees: workspace.employees.map((e) =>
          e.id === payload.id ? { ...e, ...payload, id: payload.id } : e
        )
      })
      toast.success(`已更新员工：${payload.name}`)
      return
    }
    const newId = `emp-${Date.now().toString(36)}`
    const created: TeamBotEmployee = { ...payload, id: newId }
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
    if (!inGroup) {
      persistWorkspace(removeEmployeeFromGroup(workspace, activeGroup.id, employeeId))
      return
    }
    patchActiveGroup({
      memberEmployeeIds: Array.from(new Set([...activeGroup.memberEmployeeIds, employeeId]))
    })
  }

  const handlePullNativeBot = (nativeBot: { id: string; name: string; agent?: string }): void => {
    const newId = `emp-bot-${Date.now().toString(36)}`
    const created: TeamBotEmployee = {
      id: newId,
      name: nativeBot.name,
      roleTitle: 'Coco 原生 Bot',
      agentId: nativeBot.agent || 'antigravity',
      readOnly: false,
      duties: `由 Coco 原生 Bot「${nativeBot.name}」接入协同群`,
      customRules: '',
      source: 'coco-bot',
      nativeBotId: nativeBot.id
    }
    persistWorkspace({
      ...workspace,
      employees: [...workspace.employees, created],
      groups: workspace.groups.map((g) =>
        g.id === activeGroup.id ? { ...g, memberEmployeeIds: [...g.memberEmployeeIds, newId] } : g
      )
    })
    toast.success(`已将原生 Bot「${nativeBot.name}」拉入当前群组`)
  }

  const handleApplyAndSync = async (): Promise<void> => {
    setBusy(true)
    try {
      await updateSettings({ multiModelTeamWorkspace: workspace })
      const initRes = await window.api.skills.teamGroupInitMemory({
        groupId: activeGroup.id,
        groupName: activeGroup.name,
        projectDir: activeGroup.projectDir
      })
      const resolvedPaths = initRes.ok ? initRes.paths : memoryPaths
      if (initRes.ok) {
        setMemoryPaths(initRes.paths)
      }
      const targetAgentIds = Array.from(
        new Set([
          activeGroup.commanderAgent,
          activeGroup.advisorAgent,
          activeGroup.executorAgent,
          ...inGroupEmployees.map((e) => e.agentId)
        ])
      )
      const content = renderTeamGroupSkillMarkdown(activeGroup, inGroupEmployees, resolvedPaths)
      const result = await window.api.skills.marketplaceWriteLocal({
        skillId: activeGroup.skillId,
        content,
        targetAgentIds
      })
      if (result.ok) {
        refreshInstalledSkills()
        const count = result.installedPaths?.length ?? 1
        toast.success(`已同步本群技能 /${activeGroup.skillId} 至 ${count} 个代理目录并就绪记忆库`)
      } else {
        toast.error(result.error)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveSkill = async (): Promise<void> => {
    setBusy(true)
    try {
      const res = await window.api.skills.marketplaceUninstall(activeGroup.skillId)
      if (res.ok) {
        refreshInstalledSkills()
        toast.success(`已移除本群技能 /${activeGroup.skillId}`)
      } else {
        toast.error(res.error)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleCopyLaunchPrompt = async (): Promise<void> => {
    const dir = memoryPaths?.memoryDir ?? `~/.coco/team-groups/${activeGroup.id}/memory`
    await navigator.clipboard.writeText(buildGroupLaunchPrompt(activeGroup, dir))
    toast.success('已复制本群启动口令，可直接粘贴到新对话激活本群（防串群）')
  }

  const handleExportTemplate = async (): Promise<void> => {
    await navigator.clipboard.writeText(
      exportTeamGroupTemplateJson(activeGroup, workspace.employees)
    )
    toast.success('已复制群配置模板 JSON（已自动剥离本机路径）')
  }

  const handleImportTemplate = (): void => {
    const res = importTeamGroupTemplateJson(importJson, workspace)
    if (!res.ok) {
      toast.error(res.error)
      return
    }
    persistWorkspace(res.workspace)
    setImportJson('')
    setImportOpen(false)
    toast.success(`已导入协同群「${res.group.name}」`)
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background text-foreground">
      <TeamGroupHeaderBar
        group={activeGroup}
        isSynced={syncedSkillIds.has(activeGroup.skillId)}
        busy={busy}
        onRename={(name) => patchActiveGroup({ name })}
        onCopyLaunchPrompt={() => void handleCopyLaunchPrompt()}
        onExportTemplate={() => void handleExportTemplate()}
        onOpenImport={() => setImportOpen(true)}
        onRemoveSkill={() => void handleRemoveSkill()}
        onApplyAndSync={() => void handleApplyAndSync()}
        onClose={closeTeamPage}
      />

      <div className="flex min-h-0 flex-1">
        <TeamGroupLeftPanel
          groups={workspace.groups}
          activeGroup={activeGroup}
          employees={workspace.employees}
          syncedSkillIds={syncedSkillIds}
          onSelectGroup={(id) => persistWorkspace({ ...workspace, activeGroupId: id })}
          onOpenCreateGroup={() => setCreateGroupOpen(true)}
          onDeleteGroup={(g) => void handleDeleteGroup(g)}
          onToggleEmployeeInGroup={handleToggleEmployeeInGroup}
          onOpenNewEmployee={() => {
            setEditingEmployee(null)
            setEmployeeDialogOpen(true)
          }}
          onEditEmployee={(emp) => {
            setEditingEmployee(emp)
            setEmployeeDialogOpen(true)
          }}
          onDeleteEmployee={(emp) => {
            persistWorkspace(deleteEmployeePermanently(workspace, emp.id))
            toast.success(`已永久删除员工：${emp.name}`)
          }}
          onPullNativeBot={handlePullNativeBot}
        />

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-1 border-b border-border/50 px-5 py-2">
            {(
              [
                ['rules', '成员与群规则', SlidersHorizontal],
                ['memory', '群独立记忆库', Database],
                ['preview', '本群规范预览', Eye]
              ] as const
            ).map(([tabKey, label, Icon]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  activeTab === tabKey
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek px-5 py-4">
            <div className="mx-auto max-w-4xl">
              {activeTab === 'rules' ? (
                <TeamGroupRulesTab
                  group={activeGroup}
                  inGroupEmployees={inGroupEmployees}
                  agentOptions={agentOptions}
                  onPatchGroup={patchActiveGroup}
                  onPatchRules={patchActiveRules}
                  onEditEmployee={(emp) => {
                    setEditingEmployee(emp)
                    setEmployeeDialogOpen(true)
                  }}
                  onRemoveEmployee={(id) => handleToggleEmployeeInGroup(id, false)}
                />
              ) : null}

              {activeTab === 'memory' ? (
                <TeamGroupMemoryTab
                  group={activeGroup}
                  onUpdateProjectDir={(projectDir) => patchActiveGroup({ projectDir })}
                  onMemoryPathsChange={setMemoryPaths}
                />
              ) : null}

              {activeTab === 'preview' ? (
                <div className="space-y-3 pb-10">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">
                      专属规范路径：~/.agents/skills/{activeGroup.skillId}/SKILL.md
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        void navigator.clipboard.writeText(generatedMarkdown)
                        toast.success('已复制本群完整规范 Markdown')
                      }}
                    >
                      <Copy className="size-3" />
                      复制全文
                    </Button>
                  </div>
                  <pre className="whitespace-pre-wrap break-words rounded-lg border border-border/60 bg-muted/20 p-4 font-mono text-xs leading-relaxed text-foreground/90">
                    {generatedMarkdown}
                  </pre>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <TeamGroupCreateDialog
        open={createGroupOpen}
        onOpenChange={setCreateGroupOpen}
        agentOptions={agentOptions}
        onCreate={handleCreateGroup}
      />

      <TeamBotEmployeeDialog
        open={employeeDialogOpen}
        onOpenChange={setEmployeeDialogOpen}
        initialEmployee={editingEmployee}
        agentOptions={agentOptions}
        onSave={handleSaveEmployee}
      />

      <TeamGroupImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        value={importJson}
        onChange={setImportJson}
        onConfirm={handleImportTemplate}
      />
    </div>
  )
}
