import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Check, FolderOpen, MessagesSquare, Plus, Rocket, SlidersHorizontal } from 'lucide-react'
import type { TeamCoreRole } from '../../../../shared/orchestration/multi-model-team-groups'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStore } from '@/store/index'
import { useMultiModelTeamWorkspace } from '@/components/team-preset/useMultiModelTeamWorkspace'
import { launchTeamGroupFromApp } from '@/components/team-preset/teamGroupLaunchActions'
import { openOrSyncTeamGroupNativeRoom } from '@/components/team-preset/teamGroupNativeRoomActions'
import { TeamGroupCreateDialog } from '@/components/team-preset/TeamGroupCreateDialog'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { COCO_TEAM_COMMANDER_FALLBACK_ID } from './coco-codex-shell-types'
import { matchGroupRepoAndWorktrees } from './coco-team-room-helper'
import { CocoTeamRolesCard } from './CocoTeamRolesCard'
import { CocoTeamMemoryCard } from './CocoTeamMemoryCard'
import { CocoTeamWorktreesCard } from './CocoTeamWorktreesCard'
import { CocoTeamMemberDrawer } from './CocoTeamMemberDrawer'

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
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const openModal = useAppStore((s) => s.openModal)

  const [showNativeManager, setShowNativeManager] = useState(false)
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [roleMenu, setRoleMenu] = useState<{
    role: TeamCoreRole
    left: number
    top: number
  } | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const activeGroup = team.activeGroup

  useEffect(() => {
    if (!roleMenu) {
      return
    }
    const onOutside = (event: MouseEvent): void => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        setRoleMenu(null)
      }
    }
    window.addEventListener('mousedown', onOutside)
    return () => window.removeEventListener('mousedown', onOutside)
  }, [roleMenu])

  const matchedWorktrees = useMemo(() => {
    if (!activeGroup) {
      return { repo: null, worktrees: [], explicitlyBound: false }
    }
    return matchGroupRepoAndWorktrees({
      group: activeGroup,
      repos,
      worktreesByRepo,
      activeWorktreeId
    })
  }, [activeGroup, repos, worktreesByRepo, activeWorktreeId])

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
    if (!found) {
      return null
    }
    return {
      key: `${activeGroup.id}:${found.id}`,
      member: found,
      isCommanderFallback: false
    }
  }, [activeCommanderMember, activeGroup, selectedTeamMemberId, team.inGroupEmployees])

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
      <div className="coco-v2-embedded-surface">
        <div className="coco-v2-compliance-banner">
          <span>正在使用宿主完整多模型协同群管理视图</span>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => setShowNativeManager(false)}
          >
            返回协同工作区
          </button>
        </div>
        <Suspense fallback={null}>
          <MultiModelTeamPage />
        </Suspense>
      </div>
    )
  }

  if (!activeGroup) {
    return (
      <div className="coco-v2-page-scroll">
        <div className="coco-v2-page-inner">
          <div className="coco-v2-page-header">
            <div>
              <h1 className="coco-v2-page-title">多模型协同工作区</h1>
              <p className="coco-v2-page-subtitle">
                与宿主多模型协同群共享唯一数据源，按项目绑定角色、独立记忆库与真实 Git Worktree
              </p>
            </div>
            <div className="coco-v2-canvas-actions">
              <button
                type="button"
                className="coco-v2-btn-secondary"
                onClick={() => setShowNativeManager(true)}
              >
                <SlidersHorizontal size={14} />
                <span>完整群管理</span>
              </button>
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={() => setCreateGroupOpen(true)}
              >
                <Plus size={14} />
                <span>新建协同群组</span>
              </button>
            </div>
          </div>

          <div className="coco-v2-empty-card">
            <h2 className="coco-v2-empty-title">当前暂无多模型协同群组</h2>
            <p className="coco-v2-empty-desc">
              新建群组后即可配置总指挥、军师与执行代理，初始化本群独立记忆库（BASELINE.md /
              STATE_LOG.md），并在真实隔离 Git Worktree 中启动多模型协作。
            </p>
            <div className="coco-v2-empty-actions">
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={() => setCreateGroupOpen(true)}
              >
                <Plus size={14} />
                <span>新建协同群组</span>
              </button>
              <button
                type="button"
                className="coco-v2-btn-secondary"
                onClick={() => setShowNativeManager(true)}
              >
                打开完整原生群管理
              </button>
            </div>
          </div>
        </div>

        <TeamGroupCreateDialog
          open={createGroupOpen}
          onOpenChange={setCreateGroupOpen}
          agentOptions={team.agentOptions}
          onCreate={team.handleCreateGroup}
        />
      </div>
    )
  }

  const isSynced = activeGroup.projectDir
    ? team.activeGroupSkillSynced
    : team.syncedSkillIds.has(activeGroup.skillId) || team.activeGroupSkillSynced

  const currentRoleAgentId = (role: TeamCoreRole): string => {
    if (role === 'commander') {
      return activeGroup.commanderAgent
    }
    if (role === 'advisor') {
      return activeGroup.advisorAgent
    }
    return activeGroup.executorAgent
  }

  return (
    <div className="coco-v2-team-workspace-layout">
      <div className="coco-v2-page-scroll">
        <div className="coco-v2-page-inner">
          <div className="coco-v2-page-header">
            <div>
              <div className="coco-v2-auto-title-row">
                <h1 className="coco-v2-page-title">{activeGroup.name}</h1>
                <span
                  className={`coco-v2-tag ${
                    isSynced && !team.isActiveGroupDirty
                      ? 'coco-v2-tag-success'
                      : 'coco-v2-tag-warn'
                  }`}
                >
                  {isSynced && !team.isActiveGroupDirty
                    ? `已同步 /${activeGroup.skillId}`
                    : '有未同步变更'}
                </span>
              </div>
              <div className="coco-v2-auto-meta-row">
                <button
                  type="button"
                  className="coco-v2-tag"
                  title={activeGroup.projectDir || '点击绑定项目目录'}
                  onClick={() => void handlePickProjectDir()}
                >
                  <FolderOpen size={11} />
                  <span>{activeGroup.projectDir || '未绑定项目目录（点击选择）'}</span>
                </button>
                <span>成员数：{team.inGroupEmployees.length}</span>
              </div>
            </div>

            <div className="coco-v2-canvas-actions">
              <button
                type="button"
                className="coco-v2-btn-secondary"
                disabled={team.busy}
                onClick={() =>
                  void openOrSyncTeamGroupNativeRoom({
                    workspace: team.workspace,
                    groupId: activeGroup.id,
                    isSynced,
                    isDirty: team.isActiveGroupDirty,
                    memoryDir: team.memoryPaths?.memoryDir,
                    syncGroupSkill: team.handleApplyAndSync,
                    persistWorkspace: team.persistWorkspace
                  })
                }
              >
                <MessagesSquare size={14} />
                <span>原生群聊</span>
              </button>
              <button
                type="button"
                className="coco-v2-btn-secondary"
                onClick={() => setShowNativeManager(true)}
              >
                <SlidersHorizontal size={14} />
                <span>完整群管理</span>
              </button>
              <button
                type="button"
                className="coco-v2-btn-primary"
                disabled={team.busy}
                onClick={() =>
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
              >
                <Rocket size={14} />
                <span>启动总指挥协作</span>
              </button>
            </div>
          </div>

          <CocoTeamRolesCard
            group={activeGroup}
            members={team.inGroupEmployees}
            selectedMemberId={selectedTeamMemberId}
            isSynced={isSynced}
            isDirty={team.isActiveGroupDirty}
            busy={team.busy}
            agentLabelMap={agentLabelMap}
            onSync={() => void team.handleApplyAndSync()}
            onOpenRolePicker={openRolePicker}
            onSelectMember={(memberId) => setSelectedTeamMemberId(memberId)}
          />

          <CocoTeamMemoryCard
            group={activeGroup}
            isolateWithinProject={team.isolateWithinProject}
            memoryPaths={team.memoryPaths}
            onMemoryPathsChange={team.setMemoryPaths}
            onSkillSyncedChange={team.setActiveGroupSkillSynced}
          />

          <CocoTeamWorktreesCard
            matched={matchedWorktrees}
            activeWorktreeId={activeWorktreeId}
            onCreateWorktree={() => openModal('create-worktree')}
            onImportRepo={() => openModal('add-repo')}
            onWorktreeAction={handleWorktreeAction}
          />
        </div>

        {roleMenu ? (
          <div
            ref={menuRef}
            className="coco-v2-popover"
            style={{ left: roleMenu.left, top: roleMenu.top, minWidth: 224 }}
            role="menu"
          >
            <div className="coco-v2-popover-title">指派宿主真实代理</div>
            {team.agentOptions.map((option) => {
              const selected = currentRoleAgentId(roleMenu.role) === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  className="coco-v2-popover-btn"
                  onClick={() => {
                    team.handleSelectCoreRoleAgent(roleMenu.role, option.id)
                    setRoleMenu(null)
                  }}
                >
                  <span className="coco-v2-item-title">{option.label}</span>
                  {selected ? <Check size={14} /> : null}
                </button>
              )
            })}
          </div>
        ) : null}

        <TeamGroupCreateDialog
          open={createGroupOpen}
          onOpenChange={setCreateGroupOpen}
          agentOptions={team.agentOptions}
          onCreate={team.handleCreateGroup}
        />
      </div>

      {drawerTarget ? (
        <CocoTeamMemberDrawer
          key={drawerTarget.key}
          group={activeGroup}
          member={drawerTarget.member}
          isCommanderFallback={drawerTarget.isCommanderFallback}
          agentOptions={team.agentOptions}
          isDirty={team.isActiveGroupDirty}
          busy={team.busy}
          onClose={() => setSelectedTeamMemberId(null)}
          onSave={(payload) => {
            team.handleSaveEmployee(payload)
            if (drawerTarget.isCommanderFallback) {
              team.handleSelectCoreRoleAgent('commander', payload.agentId)
            }
          }}
          onRemoveFromGroup={(employeeId) => {
            team.handleToggleEmployeeInGroup(employeeId, false)
            setSelectedTeamMemberId(null)
          }}
          onSyncGroup={() => void team.handleApplyAndSync()}
        />
      ) : null}
    </div>
  )
}
