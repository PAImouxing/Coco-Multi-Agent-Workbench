import { useMemo, useRef, useState } from 'react'
import {
  Activity,
  Hash,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2
} from 'lucide-react'
import { toast } from 'sonner'
import { findBotGroupRoom } from '../../../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import {
  createTeamGroupWithStarterBots,
  deleteTeamGroupAndCleanup,
  hasSharedProjectDir,
  normalizeMultiModelTeamWorkspace,
  type CreateTeamGroupInput,
  type MultiModelTeamGroup,
  type MultiModelTeamWorkspaceState
} from '../../../../shared/orchestration/multi-model-team-groups'
import { MULTI_MODEL_AGENT_OPTIONS } from '../../../../shared/orchestration/multi-model-team-preset'
import { SidebarSectionHeader } from '@/components/sidebar/SidebarSectionHeader'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { openBotGroup, selectActiveBotGroupRoomId } from '@/lib/bot-group-catalog'
import { readBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { useBotGroups } from '@/lib/bot-group-list'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { useCocoWorkspaceModeStore } from '@/store/coco-workspace-mode'
import { TeamGroupCreateDialog } from './TeamGroupCreateDialog'
import type { SelectableAgentOption } from './TeamRoleCard'
import { launchTeamGroupFromApp } from './teamGroupLaunchActions'
import {
  cleanupTeamGroupNativeRoomOnDelete,
  openOrSyncTeamGroupNativeRoom
} from './teamGroupNativeRoomActions'
import {
  createSidebarTeamGroupOpener,
  isSidebarTeamGroupHighlighted
} from './teamGroupSidebarActions'
import { syncActiveTeamGroupSkill } from './teamGroupSkillActions'

const TEAM_GROUPS_COLLAPSE_KEY = 'coco-team-groups-section'

export function SidebarTeamPresetNav(): React.JSX.Element {
  const activeView = useAppStore((state) => state.activeView)
  const openTeamPage = useAppStore((state) => state.openTeamPage)
  const openHealthPage = useAppStore((state) => state.openHealthPage)
  const setActiveView = useAppStore((state) => state.setActiveView)
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const collapsed = useAppStore((state) => state.collapsedGroups.has(TEAM_GROUPS_COLLAPSE_KEY))
  const toggleCollapsedGroup = useAppStore((state) => state.toggleCollapsedGroup)
  const activeRoomId = useAppStore(selectActiveBotGroupRoomId)
  const botGroups = useBotGroups()
  const { detectedIds } = useDetectedAgents({ kind: 'local' })
  const [createOpen, setCreateOpen] = useState(false)
  const [openingGroupId, setOpeningGroupId] = useState<string | null>(null)
  const openerRef = useRef(createSidebarTeamGroupOpener())

  const workspace = useMemo(
    () =>
      normalizeMultiModelTeamWorkspace(
        settings?.multiModelTeamWorkspace,
        settings?.multiModelTeamPreset
      ),
    [settings?.multiModelTeamPreset, settings?.multiModelTeamWorkspace]
  )

  const activeNativeBotGroupId = useMemo(
    () => (activeRoomId ? (findBotGroupRoom(botGroups, activeRoomId)?.group.id ?? null) : null),
    [activeRoomId, botGroups]
  )

  const agentOptions = useMemo<SelectableAgentOption[]>(() => {
    const installedSet = new Set<string>(detectedIds ?? [])
    return MULTI_MODEL_AGENT_OPTIONS.map((item) => ({
      id: item.id,
      label: item.label,
      strength: item.strength,
      installed: installedSet.has(item.id)
    }))
  }, [detectedIds])

  const persistWorkspace = (next: MultiModelTeamWorkspaceState): void => {
    void updateSettings({ multiModelTeamWorkspace: next })
  }

  const handleOpenGroupSettings = (groupId: string): void => {
    if (workspace.activeGroupId !== groupId || !settings?.multiModelTeamWorkspace) {
      persistWorkspace({ ...workspace, activeGroupId: groupId })
    }
    useCocoWorkspaceModeStore.getState().setCollaborationHubTab('manage')
    openTeamPage()
  }

  const syncSkillForGroup = async (group: MultiModelTeamGroup): Promise<boolean> => {
    const inGroupEmployees = workspace.employees.filter((e) =>
      group.memberEmployeeIds.includes(e.id)
    )
    return syncActiveTeamGroupSkill({
      workspace: { ...workspace, activeGroupId: group.id },
      activeGroup: group,
      inGroupEmployees,
      isolateWithinProject: hasSharedProjectDir(workspace.groups, group.id),
      memoryPaths: null,
      updateSettings: async (partial) => {
        await updateSettings(partial)
      },
      onMemoryPaths: () => {},
      onSynced: () => {}
    })
  }

  const handleEnterGroupChat = async (group: MultiModelTeamGroup): Promise<void> => {
    if (openerRef.current.isOpening(group.id)) {
      return
    }
    setOpeningGroupId(group.id)
    try {
      await openerRef.current.open({
        group,
        findExistingNativeGroup: (nativeId) =>
          readBotGroups().find((g) => g.id === nativeId && g.hostId === LOCAL_EXECUTION_HOST_ID) ??
          null,
        openExistingNativeGroup: async (nativeGroup) => {
          if (workspace.activeGroupId !== group.id) {
            persistWorkspace({ ...workspace, activeGroupId: group.id })
          }
          setActiveView('terminal')
          await openBotGroup(nativeGroup)
          return true
        },
        syncAndOpenNativeRoom: async () =>
          openOrSyncTeamGroupNativeRoom({
            workspace: { ...workspace, activeGroupId: group.id },
            groupId: group.id,
            isSynced: false,
            isDirty: false,
            syncGroupSkill: () => syncSkillForGroup(group),
            persistWorkspace
          }),
        openGroupSettings: handleOpenGroupSettings
      })
    } finally {
      setOpeningGroupId((current) => (current === group.id ? null : current))
    }
  }

  const handleSingleSessionLaunch = async (group: MultiModelTeamGroup): Promise<void> => {
    await launchTeamGroupFromApp({
      group,
      isSynced: false,
      isDirty: false,
      detectedAgentIds: detectedIds,
      syncGroup: () => syncSkillForGroup(group),
      onOpenHealthCenter: openHealthPage
    })
  }

  const handleDeleteGroup = async (group: MultiModelTeamGroup): Promise<void> => {
    if (!window.confirm(`确认删除群组「${group.name}」及其专属员工、技能和托管群聊？`)) {
      return
    }
    await window.api.skills.marketplaceUninstall(group.skillId, { projectDir: group.projectDir })
    await cleanupTeamGroupNativeRoomOnDelete(workspace, group.id)
    persistWorkspace(deleteTeamGroupAndCleanup(workspace, group.id))
    toast.success(`已删除群组「${group.name}」、专属员工与技能（磁盘记忆库文件已安全保留）`)
  }

  const handleCreateGroup = async (input: CreateTeamGroupInput): Promise<void> => {
    const created = createTeamGroupWithStarterBots(workspace, input)
    await updateSettings({ multiModelTeamWorkspace: created.workspace })
    await window.api.skills.teamGroupInitMemory({
      groupId: created.group.id,
      groupName: created.group.name,
      projectDir: created.group.projectDir,
      isolateWithinProject: hasSharedProjectDir(created.workspace.groups, created.group.id)
    })
    openTeamPage()
    toast.success(
      `已创建群组「${created.group.name}」（${created.group.memberEmployeeIds.length} 位成员）并初始化独立记忆库`
    )
  }

  return (
    <div className="shrink-0 border-t border-worktree-sidebar-border/40 py-1">
      <SidebarSectionHeader
        title="群组"
        sectionId="team-groups"
        fold={{
          collapsed,
          label: collapsed ? '展开群组' : '折叠群组',
          onToggle: () => toggleCollapsedGroup(TEAM_GROUPS_COLLAPSE_KEY)
        }}
        actions={
          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              variant={activeView === 'health' ? 'secondary' : 'ghost-muted'}
              size="icon-xs"
              aria-label="环境体检与自愈中心"
              title="环境体检与自愈中心"
              onClick={openHealthPage}
            >
              <Activity className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              aria-label="新建群组"
              title="新建群组"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="size-3.5" />
            </Button>
          </div>
        }
      />

      {!collapsed ? (
        <div className="max-h-44 space-y-0.5 overflow-y-auto scrollbar-sleek px-2 pb-1">
          {workspace.groups.length === 0 ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex w-full items-center justify-center rounded-md border border-dashed border-border/60 px-2 py-1.5 text-[11px] text-muted-foreground transition-colors hover:border-border hover:text-foreground"
            >
              暂无群组，点击新建
            </button>
          ) : null}
          {workspace.groups.map((group) => {
            const isSelected = isSidebarTeamGroupHighlighted({
              group,
              activeView,
              activeTeamGroupId: workspace.activeGroupId,
              activeNativeBotGroupId
            })
            const isOpening = openingGroupId === group.id
            return (
              <ContextMenu key={group.id}>
                <ContextMenuTrigger asChild>
                  <button
                    type="button"
                    disabled={isOpening}
                    title="左键直接进入群聊 · 右键打开群详细设置"
                    onClick={() => void handleEnterGroupChat(group)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                      isSelected
                        ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground font-medium'
                        : 'text-worktree-sidebar-foreground/85 hover:bg-worktree-sidebar-accent/60 hover:text-worktree-sidebar-foreground',
                      isOpening && 'opacity-70'
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Hash className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{group.name}</span>
                    </span>
                    {isOpening ? (
                      <Loader2 className="size-3 shrink-0 animate-spin text-muted-foreground" />
                    ) : (
                      <span className="shrink-0 rounded bg-muted/60 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                        {group.memberEmployeeIds.length}
                      </span>
                    )}
                  </button>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-48">
                  <ContextMenuItem onSelect={() => void handleEnterGroupChat(group)}>
                    <MessageSquare className="size-3.5" />
                    进入群聊
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => handleOpenGroupSettings(group.id)}>
                    <SlidersHorizontal className="size-3.5" />
                    群详细设置…
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => void handleSingleSessionLaunch(group)}>
                    <Play className="size-3.5" />
                    单会话发起
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    variant="destructive"
                    onSelect={() => void handleDeleteGroup(group)}
                  >
                    <Trash2 className="size-3.5" />
                    删除群组
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            )
          })}
        </div>
      ) : null}

      <TeamGroupCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        agentOptions={agentOptions}
        onCreate={handleCreateGroup}
      />
    </div>
  )
}
