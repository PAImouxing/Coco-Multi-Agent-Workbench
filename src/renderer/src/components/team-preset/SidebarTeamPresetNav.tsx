import { useMemo, useState } from 'react'
import { Activity, Hash, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  createTeamGroupWithStarterBots,
  hasSharedProjectDir,
  normalizeMultiModelTeamWorkspace,
  type CreateTeamGroupInput
} from '../../../../shared/orchestration/multi-model-team-groups'
import { MULTI_MODEL_AGENT_OPTIONS } from '../../../../shared/orchestration/multi-model-team-preset'
import { SidebarSectionHeader } from '@/components/sidebar/SidebarSectionHeader'
import { Button } from '@/components/ui/button'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { TeamGroupCreateDialog } from './TeamGroupCreateDialog'
import type { SelectableAgentOption } from './TeamRoleCard'

const TEAM_GROUPS_COLLAPSE_KEY = 'coco-team-groups-section'

export function SidebarTeamPresetNav(): React.JSX.Element {
  const activeView = useAppStore((state) => state.activeView)
  const openTeamPage = useAppStore((state) => state.openTeamPage)
  const openHealthPage = useAppStore((state) => state.openHealthPage)
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const collapsed = useAppStore((state) => state.collapsedGroups.has(TEAM_GROUPS_COLLAPSE_KEY))
  const toggleCollapsedGroup = useAppStore((state) => state.toggleCollapsedGroup)
  const { detectedIds } = useDetectedAgents({ kind: 'local' })
  const [createOpen, setCreateOpen] = useState(false)

  const workspace = useMemo(
    () =>
      normalizeMultiModelTeamWorkspace(
        settings?.multiModelTeamWorkspace,
        settings?.multiModelTeamPreset
      ),
    [settings?.multiModelTeamPreset, settings?.multiModelTeamWorkspace]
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

  const handleSelectGroup = (groupId: string): void => {
    if (workspace.activeGroupId !== groupId || !settings?.multiModelTeamWorkspace) {
      void updateSettings({
        multiModelTeamWorkspace: { ...workspace, activeGroupId: groupId }
      })
    }
    openTeamPage()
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
    toast.success(`已创建协同群「${created.group.name}」并自动建好 3 位初始 Bot 员工与独立记忆库`)
  }

  return (
    <div className="shrink-0 border-t border-worktree-sidebar-border/40 py-1">
      <SidebarSectionHeader
        title="多模型协同"
        sectionId="team-groups"
        fold={{
          collapsed,
          label: collapsed ? '展开多模型协同' : '折叠多模型协同',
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
              aria-label="新建多模型协同群组"
              title="新建多模型协同群组"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="size-3.5" />
            </Button>
          </div>
        }
      />

      {!collapsed ? (
        <div className="max-h-44 space-y-0.5 overflow-y-auto scrollbar-sleek px-2 pb-1">
          {workspace.groups.map((group) => {
            const isSelected = activeView === 'team' && workspace.activeGroupId === group.id
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => handleSelectGroup(group.id)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                  isSelected
                    ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground font-medium'
                    : 'text-worktree-sidebar-foreground/85 hover:bg-worktree-sidebar-accent/60 hover:text-worktree-sidebar-foreground'
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Hash className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{group.name}</span>
                </span>
                <span className="shrink-0 rounded bg-muted/60 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                  {group.memberEmployeeIds.length}
                </span>
              </button>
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
