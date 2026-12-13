import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { TeamCoreRole } from '../../../../shared/orchestration/multi-model-team-groups'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStore } from '@/store/index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { runWithFinally } from './coco-async-finally'
import { useBotGroups } from '@/lib/bot-group-list'
import { readBotsEnabled } from '@/lib/bot-catalog'
import { botHostTarget } from '@/lib/bot-hosts'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { useMultiModelTeamWorkspace } from '@/components/team-preset/useMultiModelTeamWorkspace'
import { launchTeamGroupFromApp } from '@/components/team-preset/teamGroupLaunchActions'
import { syncTeamGroupNativeRoomOnly } from '@/components/team-preset/teamGroupNativeRoomActions'
import { TeamGroupCreateDialog } from '@/components/team-preset/TeamGroupCreateDialog'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { COCO_TEAM_COMMANDER_FALLBACK_ID } from './coco-codex-shell-types'
import { matchGroupRepoAndWorktrees } from './coco-team-room-helper'
import type { GroupInspectorTabKey } from './CocoGroupTimelineInspector'
import { useGroupBaselineAnchor, useGroupTimelineMirror } from './use-group-timeline-mirror'
import {
  CocoTeamEmptyWorkspace,
  CocoTeamNativeManagerShell,
  CocoTeamRoomTopbar,
  type TeamRoomViewTab
} from './CocoTeamRoomHeader'
import {
  CocoTeamChatPanel,
  CocoTeamMemoryPanel,
  CocoTeamOverviewPanel,
  CocoTeamRightPanel,
  CocoTeamRolePopover
} from './CocoTeamRoomPanels'
import { useComposerMenuDismiss } from './CocoComposerMenus'

const MultiModelTeamPage = lazy(() => import('@/components/team-preset/MultiModelTeamPage'))

export function CocoTeamRoomView(props: {
  onOpenDiff: () => void
  onOpenTerminal: () => void
}): React.JSX.Element {
  const { onOpenDiff, onOpenTerminal } = props
  const team = useMultiModelTeamWorkspace()
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const selectedTeamMemberId = useCocoCodexShellStore((s) => s.selectedTeamMemberId)
  const setSelectedTeamMemberId = useCocoCodexShellStore((s) => s.setSelectedTeamMemberId)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const openModal = useAppStore((s) => s.openModal)
  const nativeBotGroups = useBotGroups()

  const [viewTab, setViewTab] = useState<TeamRoomViewTab>('chat')
  const [inspectorTab, setInspectorTab] = useState<GroupInspectorTabKey>('timeline')
  const [showNativeManager, setShowNativeManager] = useState(false)
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [roomSyncing, setRoomSyncing] = useState(false)
  const [roomSyncError, setRoomSyncError] = useState<string | null>(null)
  const [roleMenu, setRoleMenu] = useState<{
    role: TeamCoreRole
    left: number
    top: number
  } | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const autoSyncedGroupIdsRef = useRef<Set<string>>(new Set())

  const activeGroup = team.activeGroup
  const activeGroupId = activeGroup?.id ?? null
  const activeProjectDir = activeGroup?.projectDir ?? null
  const activeSkillId = activeGroup?.skillId ?? null
  const timelineScopeKey = activeGroup
    ? `${activeGroup.id}:${activeGroup.nativeBotGroupId ?? ''}`
    : null
  const {
    chatHostRef,
    timelineSnapshot,
    observedTurnDurationsMs,
    handleTimelineSnapshot,
    handleJumpToTimelineAnchor
  } = useGroupTimelineMirror(timelineScopeKey)
  const closeRoleMenu = useCallback(() => setRoleMenu(null), [])
  useComposerMenuDismiss(roleMenu ? 'agent' : null, menuRef, closeRoleMenu)

  const matchedWorktrees = useMemo(
    () =>
      activeGroup
        ? matchGroupRepoAndWorktrees({
            group: activeGroup,
            repos,
            worktreesByRepo,
            activeWorktreeId
          })
        : { repo: null, worktrees: [], explicitlyBound: false },
    [activeGroup, repos, worktreesByRepo, activeWorktreeId]
  )
  const activeNativeBotGroupId = activeGroup?.nativeBotGroupId ?? null
  const activeNativeGroup = useMemo(
    () =>
      activeNativeBotGroupId
        ? (nativeBotGroups.find(
            (g) => g.id === activeNativeBotGroupId && g.hostId === LOCAL_EXECUTION_HOST_ID
          ) ?? null)
        : null,
    [activeNativeBotGroupId, nativeBotGroups]
  )
  const agentLabelMap = useMemo(
    () => new Map(team.agentOptions.map((opt) => [opt.id, opt.label])),
    [team.agentOptions]
  )
  const activeCommanderMember = useMemo(
    () => team.inGroupEmployees.find((item) => item.coreRole === 'commander') ?? null,
    [team.inGroupEmployees]
  )
  const drawerTarget = useMemo(() => {
    if (!activeGroup || !selectedTeamMemberId) {
      return null
    }
    if (selectedTeamMemberId === COCO_TEAM_COMMANDER_FALLBACK_ID) {
      return {
        key: `${activeGroup.id}:${activeCommanderMember?.id ?? COCO_TEAM_COMMANDER_FALLBACK_ID}`,
        member: activeCommanderMember,
        isCommanderFallback: !activeCommanderMember
      }
    }
    const found = team.inGroupEmployees.find((item) => item.id === selectedTeamMemberId) ?? null
    return found
      ? { key: `${activeGroup.id}:${found.id}`, member: found, isCommanderFallback: false }
      : null
  }, [activeCommanderMember, activeGroup, selectedTeamMemberId, team.inGroupEmployees])

  const isSynced = Boolean(
    activeGroup &&
    (activeGroup.projectDir
      ? team.activeGroupSkillSynced
      : team.syncedSkillIds.has(activeGroup.skillId) || team.activeGroupSkillSynced)
  )

  const baselineAnchor = useGroupBaselineAnchor({
    groupId: activeGroupId,
    projectDir: activeProjectDir,
    isolateWithinProject: team.isolateWithinProject,
    skillId: activeSkillId,
    viewTab
  })

  const handleSyncInPlaceRoom = useCallback(
    async (silent = false): Promise<void> => {
      if (!activeGroup) {
        return
      }
      setRoomSyncing(true)
      setRoomSyncError(null)
      await runWithFinally(
        async () => {
          const res = await syncTeamGroupNativeRoomOnly({
            workspace: team.workspace,
            groupId: activeGroup.id,
            isSynced,
            isDirty: team.isActiveGroupDirty,
            memoryDir: team.memoryPaths?.memoryDir,
            syncGroupSkill: team.handleApplyAndSync,
            persistWorkspace: team.persistWorkspace,
            silent
          })
          if (!res.ok) {
            setRoomSyncError(res.message)
          } else if (!silent) {
            toast.success(`已就绪原位指挥群聊「${activeGroup.name}」`)
          }
        },
        () => setRoomSyncing(false)
      )
    },
    [
      activeGroup,
      isSynced,
      team.handleApplyAndSync,
      team.isActiveGroupDirty,
      team.memoryPaths?.memoryDir,
      team.persistWorkspace,
      team.workspace
    ]
  )

  useEffect(() => {
    if (
      viewTab !== 'chat' ||
      !activeGroup ||
      activeNativeGroup ||
      roomSyncing ||
      !readBotsEnabled() ||
      autoSyncedGroupIdsRef.current.has(activeGroup.id)
    ) {
      return
    }
    autoSyncedGroupIdsRef.current.add(activeGroup.id)
    void handleSyncInPlaceRoom(true)
  }, [activeGroup, activeNativeGroup, handleSyncInPlaceRoom, roomSyncing, viewTab])

  const handleStopAll = useCallback(async () => {
    if (!activeNativeGroup) {
      toast.info('当前群聊尚未连接原生房间。')
      return
    }
    try {
      await callRuntimeRpc(botHostTarget(LOCAL_EXECUTION_HOST_ID), 'bots.groups.stop', {
        groupId: activeNativeGroup.id
      })
      toast.success(`已停止「${activeNativeGroup.name}」全部运行中成员，下一轮不会自动续跑`)
    } catch (error) {
      toast.error(`停止失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }, [activeNativeGroup])

  const openRolePicker = (role: TeamCoreRole, target: HTMLElement): void => {
    if (roleMenu?.role === role) {
      setRoleMenu(null)
      return
    }
    const rect = target.getBoundingClientRect()
    setRoleMenu({
      role,
      left: Math.max(16, Math.min(rect.left, window.innerWidth - 236)),
      top: rect.bottom + 6
    })
  }

  const handlePickProjectDir = async (): Promise<void> => {
    const picked = await window.api.skills.teamGroupPickProjectDir()
    if (picked) {
      await team.handleUpdateProjectDir(picked)
    }
  }

  const handleWorktreeAction = (worktreeId: string, action: 'chat' | 'terminal' | 'diff'): void => {
    setActiveWorktree(worktreeId)
    if (action === 'chat') {
      setActiveDrawer(null)
      setActiveSection('chat')
      return
    }
    if (action === 'terminal') {
      setActiveSection('chat')
      onOpenTerminal()
      return
    }
    onOpenDiff()
  }

  if (showNativeManager) {
    return (
      <CocoTeamNativeManagerShell onBack={() => setShowNativeManager(false)}>
        <Suspense fallback={null}>
          <MultiModelTeamPage />
        </Suspense>
      </CocoTeamNativeManagerShell>
    )
  }

  if (!activeGroup) {
    return (
      <>
        <CocoTeamEmptyWorkspace
          onOpenCreate={() => setCreateGroupOpen(true)}
          onOpenNativeManager={() => setShowNativeManager(true)}
        />
        <TeamGroupCreateDialog
          open={createGroupOpen}
          onOpenChange={setCreateGroupOpen}
          agentOptions={team.agentOptions}
          onCreate={team.handleCreateGroup}
        />
      </>
    )
  }

  const currentRoleAgentId = (role: TeamCoreRole): string =>
    role === 'commander'
      ? activeGroup.commanderAgent
      : role === 'advisor'
        ? activeGroup.advisorAgent
        : activeGroup.executorAgent

  return (
    <div className="coco-v2-team-workspace-layout">
      <div className="coco-v2-team-room-column">
        <CocoTeamRoomTopbar
          group={activeGroup}
          memberCount={team.inGroupEmployees.length}
          isSyncedClean={isSynced && !team.isActiveGroupDirty}
          viewTab={viewTab}
          canStopAll={Boolean(activeNativeGroup)}
          onSelectTab={setViewTab}
          onPickProjectDir={() => void handlePickProjectDir()}
          onStopAll={() => void handleStopAll()}
          onOpenNativeManager={() => setShowNativeManager(true)}
        />

        {viewTab === 'chat' ? (
          <CocoTeamChatPanel
            group={activeGroup}
            members={team.inGroupEmployees}
            activeNativeGroup={activeNativeGroup}
            baselineAnchor={baselineAnchor}
            roomSyncing={roomSyncing}
            roomSyncError={roomSyncError}
            busy={team.busy}
            onOpenMemory={() => setViewTab('memory')}
            onOpenDiff={onOpenDiff}
            onOpenOverview={() => setViewTab('overview')}
            onSelectMember={(memberId) => setSelectedTeamMemberId(memberId)}
            onSyncRoom={() => void handleSyncInPlaceRoom(false)}
            chatHostRef={chatHostRef}
            onTimelineSnapshot={handleTimelineSnapshot}
          />
        ) : viewTab === 'overview' ? (
          <CocoTeamOverviewPanel
            group={activeGroup}
            members={team.inGroupEmployees}
            selectedMemberId={selectedTeamMemberId}
            isSynced={isSynced}
            isDirty={team.isActiveGroupDirty}
            busy={team.busy}
            roomSyncing={roomSyncing}
            agentLabelMap={agentLabelMap}
            matchedWorktrees={matchedWorktrees}
            activeWorktreeId={activeWorktreeId}
            onSyncRoom={() => void handleSyncInPlaceRoom(false)}
            onLaunchCommander={() =>
              void launchTeamGroupFromApp({
                group: activeGroup,
                isSynced,
                isDirty: team.isActiveGroupDirty,
                detectedAgentIds: team.detectedIds,
                memoryDir: team.memoryPaths?.memoryDir,
                syncGroup: team.handleApplyAndSync,
                onOpenHealthCenter: () => useAppStore.getState().openHealthPage()
              })
            }
            onOpenRolePicker={openRolePicker}
            onSelectMember={(memberId) => setSelectedTeamMemberId(memberId)}
            onCreateWorktree={() => openModal('create-worktree')}
            onImportRepo={() => openModal('add-repo')}
            onWorktreeAction={handleWorktreeAction}
          />
        ) : (
          <CocoTeamMemoryPanel
            group={activeGroup}
            isolateWithinProject={team.isolateWithinProject}
            memoryPaths={team.memoryPaths}
            onMemoryPathsChange={team.setMemoryPaths}
            onSkillSyncedChange={team.setActiveGroupSkillSynced}
          />
        )}

        {roleMenu ? (
          <CocoTeamRolePopover
            menuRef={menuRef}
            left={roleMenu.left}
            top={roleMenu.top}
            agentOptions={team.agentOptions}
            selectedAgentId={currentRoleAgentId(roleMenu.role)}
            onSelect={(agentId) => {
              team.handleSelectCoreRoleAgent(roleMenu.role, agentId)
              setRoleMenu(null)
            }}
          />
        ) : null}

        <TeamGroupCreateDialog
          open={createGroupOpen}
          onOpenChange={setCreateGroupOpen}
          agentOptions={team.agentOptions}
          onCreate={team.handleCreateGroup}
        />
      </div>

      <CocoTeamRightPanel
        group={activeGroup}
        nativeGroupId={activeNativeGroup?.id ?? null}
        viewTab={viewTab}
        drawerTarget={drawerTarget}
        commanderMember={activeCommanderMember}
        commanderLabel={agentLabelMap.get(activeGroup.commanderAgent) ?? activeGroup.commanderAgent}
        agentOptions={team.agentOptions}
        isDirty={team.isActiveGroupDirty}
        busy={team.busy}
        timelineSnapshot={timelineSnapshot}
        observedTurnDurationsMs={observedTurnDurationsMs}
        matchedWorktrees={matchedWorktrees}
        activeWorktreeId={activeWorktreeId}
        inspectorTab={inspectorTab}
        onSelectInspectorTab={setInspectorTab}
        onJumpToAnchor={handleJumpToTimelineAnchor}
        onWorktreeAction={handleWorktreeAction}
        onCloseDrawer={() => setSelectedTeamMemberId(null)}
        onSaveMember={(payload) => {
          team.handleSaveEmployee(payload)
          if (drawerTarget?.isCommanderFallback) {
            team.handleSelectCoreRoleAgent('commander', payload.agentId)
          }
        }}
        onRemoveMember={(employeeId) => {
          team.handleToggleEmployeeInGroup(employeeId, false)
          setSelectedTeamMemberId(null)
        }}
        onSyncGroup={() => void handleSyncInPlaceRoom(false)}
      />
    </div>
  )
}
