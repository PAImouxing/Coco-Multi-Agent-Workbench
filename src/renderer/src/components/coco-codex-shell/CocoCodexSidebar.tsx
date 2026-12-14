import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { CocoCollaborationTabs } from './CocoCollaborationTabs'
import React, { useCallback, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import {
  deleteTeamGroupAndCleanup,
  normalizeMultiModelTeamWorkspace,
  type MultiModelTeamGroup
} from '../../../../shared/orchestration/multi-model-team-groups'
import { useAppStore } from '@/store/index'
import {
  appendEmployeeToGroup,
  createGroupAndInitMemory
} from '@/components/team-preset/teamGroupWorkspaceMutations'
import {
  getAllCocoAgents,
  useCocoCodexShellStore,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { formatCocoProjectDisplayName } from './coco-codex-shell-persistence'
import { filterAvailableVaultSessions } from './coco-vault-session-actions'
import { useCocoSidebarSelection } from './use-coco-sidebar-selection'
import { CocoAddTeamBotModal } from './CocoAddTeamBotModal'
import { CocoSidebarPopovers } from './CocoSidebarPopovers'
import { CocoSidebarArchivedSection } from './CocoSidebarArchivedSection'
import { CocoSidebarAgentList } from './CocoSidebarAgentList'
import { CocoSidebarRecentSection } from './CocoSidebarRecentSection'
import { CocoSidebarCustomizeSection } from './CocoSidebarCustomizeSection'
import { CocoSidebarSettingsSection } from './CocoSidebarSettingsSection'
import { CocoSidebarStatusBar } from './CocoSidebarStatusBar'
import { CocoSidebarTeamSection } from './CocoSidebarTeamSection'
import { useCocoSidebarPipelines } from './use-coco-sidebar-pipelines'

export function CocoCodexSidebar(props: { widthOverride?: number } = {}): React.JSX.Element | null {
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const storeSidebarWidth = useCocoCodexShellStore((s) => s.sidebarWidth)
  const sidebarWidth = props.widthOverride ?? storeSidebarWidth
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const activeSettingsTab = useCocoCodexShellStore((s) => s.activeSettingsTab)
  const setActiveSettingsTab = useCocoCodexShellStore((s) => s.setActiveSettingsTab)
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const removeCustomAgent = useCocoCodexShellStore((s) => s.removeCustomAgent)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const hiddenVaultKeys = useCocoCodexShellStore((s) => s.hiddenVaultKeys)
  const showExternalVaultHistory = useCocoCodexShellStore((s) => s.showExternalVaultHistory)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const openVaultSession = useCocoCodexShellStore((s) => s.openVaultSession)
  const archiveVaultSession = useCocoCodexShellStore((s) => s.archiveVaultSession)
  const hideVaultSessions = useCocoCodexShellStore((s) => s.hideVaultSessions)
  const setShowExternalVaultHistory = useCocoCodexShellStore((s) => s.setShowExternalVaultHistory)
  const toggleExternalVaultHistory = useCocoCodexShellStore((s) => s.toggleExternalVaultHistory)
  const selectSession = useCocoCodexShellStore((s) => s.selectSession)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const renameSession = useCocoCodexShellStore((s) => s.renameSession)
  const archiveSession = useCocoCodexShellStore((s) => s.archiveSession)
  const restoreSession = useCocoCodexShellStore((s) => s.restoreSession)
  const deleteSession = useCocoCodexShellStore((s) => s.deleteSession)
  const removeVaultSessionById = useCocoCodexShellStore((s) => s.removeVaultSessionById)
  const setCustomAgentModalOpen = useCocoCodexShellStore((s) => s.setCustomAgentModalOpen)
  const selectedTeamMemberId = useCocoCodexShellStore((s) => s.selectedTeamMemberId)
  const setSelectedTeamMemberId = useCocoCodexShellStore((s) => s.setSelectedTeamMemberId)
  const teamPipelines = useCocoSidebarPipelines(activeSection)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const openModal = useAppStore((s) => s.openModal)
  const rawTeamWorkspace = useAppStore((s) => s.settings?.multiModelTeamWorkspace)
  const updateSettings = useAppStore((s) => s.updateSettings)

  const teamWorkspace = useMemo(
    () => normalizeMultiModelTeamWorkspace(rawTeamWorkspace),
    [rawTeamWorkspace]
  )

  const [repoMenuOpen, setRepoMenuOpen] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [renameTarget, setRenameTarget] = useState<CocoRecentSession | null>(null)
  const [newTeamModalOpen, setNewTeamModalOpen] = useState(false)
  const [addBotTargetGroup, setAddBotTargetGroup] = useState<MultiModelTeamGroup | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const closeRepoMenu = useCallback(() => setRepoMenuOpen(false), [])
  const { automationSummary } = teamPipelines

  const allAgents = useMemo(() => getAllCocoAgents(customAgents), [customAgents])
  const agentMap = useMemo(() => new Map(allAgents.map((a) => [a.id, a])), [allAgents])

  const activeRepo = useMemo(() => {
    if (activeWorktreeId) {
      const hit = repos.find((r) =>
        (worktreesByRepo[r.id] ?? []).some((wt) => wt.id === activeWorktreeId)
      )
      if (hit) {
        return hit
      }
    }
    return repos[0] ?? null
  }, [repos, worktreesByRepo, activeWorktreeId])

  const visibleSessions = useMemo(
    () => recentSessions.filter((item) => !item.archived),
    [recentSessions]
  )
  const archivedSessions = useMemo(
    () => recentSessions.filter((item) => item.archived),
    [recentSessions]
  )
  const availableVaultSessions = useMemo(
    () => filterAvailableVaultSessions(vaultSessions, recentSessions, hiddenVaultKeys),
    [vaultSessions, recentSessions, hiddenVaultKeys]
  )
  const topVaultSessions = useMemo(
    () => (showExternalVaultHistory ? availableVaultSessions : []),
    [showExternalVaultHistory, availableVaultSessions]
  )
  const allWorktrees = useMemo(
    () =>
      repos.flatMap((repo) =>
        (worktreesByRepo[repo.id] ?? []).map((wt) => ({
          id: wt.id,
          repoName: repo.displayName,
          branch: wt.branch || 'main',
          displayName: wt.displayName || wt.branch || repo.displayName
        }))
      ),
    [repos, worktreesByRepo]
  )

  const sel = useCocoSidebarSelection({
    visibleSessions,
    archivedSessions,
    topVaultSessions,
    availableVaultSessions,
    recentSessions,
    vaultSessions,
    activeSessionId,
    agentMap,
    fallbackAgent: allAgents[0],
    repoMenuOpen,
    hasExternalModalOpen: Boolean(renameTarget || newTeamModalOpen || addBotTargetGroup),
    menuRef,
    onCloseRepoMenu: closeRepoMenu,
    archiveVaultSession,
    hideVaultSessions,
    setShowExternalVaultHistory,
    archiveSession,
    restoreSession,
    deleteSession,
    removeVaultSessionById
  })

  if (sidebarCollapsed) {
    return null
  }

  const handleActivateSessionRow = (session: CocoRecentSession): void => {
    selectSession(session.id)
    const appState = useAppStore.getState()
    const targetWtId = session.worktreeId ?? activeWorktreeId ?? undefined
    if (session.worktreeId) {
      setActiveWorktree(session.worktreeId)
    }
    if (session.nativeTabId && appState.getTab(session.nativeTabId)) {
      appState.activateTab(session.nativeTabId, { worktreeId: targetWtId })
      setActiveDrawer(null)
      return
    }
    if (session.ptyTabId) {
      appState.setActiveTab(session.ptyTabId)
    }
    setActiveDrawer(null)
  }

  const handleSelectWorktree = (worktreeId: string): void => {
    setActiveWorktree(worktreeId)
    setActiveView('terminal')
    setActiveSection('chat')
    setRepoMenuOpen(false)
  }

  const selectTeamTarget = (groupId: string, memberId: string | null): void => {
    setSelectedTeamMemberId(memberId)
    if (teamWorkspace.activeGroupId !== groupId) {
      void updateSettings({ multiModelTeamWorkspace: { ...teamWorkspace, activeGroupId: groupId } })
    }
    if (activeSection !== 'team') {
      setActiveSection('team')
    }
  }

  return (
    <aside className="coco-v2-sidebar" aria-label="二级侧栏" style={{ width: `${sidebarWidth}px` }}>
      <div className="coco-v2-sidebar-header">
        <button
          type="button"
          className="coco-v2-brand-trigger"
          onClick={() => setRepoMenuOpen((v) => !v)}
          title="切换或导入项目"
        >
          <span>{formatCocoProjectDisplayName(activeRepo?.displayName)}</span>
          <ChevronDown size={13} strokeWidth={1.8} />
        </button>
      </div>

      <div className="coco-v2-sidebar-scroll">
        {activeSection === 'chat' ? (
          <>
            <CocoSidebarAgentList
              allAgents={allAgents}
              activeAgentId={activeAgentId}
              onOpenCustomAgent={() => setCustomAgentModalOpen(true)}
              onSelectAgent={setActiveAgentId}
              onRemoveCustomAgent={removeCustomAgent}
            />

            <CocoSidebarRecentSection
              visibleSessions={visibleSessions}
              topVaultSessions={topVaultSessions}
              showExternalVaultHistory={showExternalVaultHistory}
              externalVaultCount={availableVaultSessions.length}
              activeSessionId={activeSessionId}
              selectedIds={sel.recentSelectedSet}
              agentMap={agentMap}
              fallbackAgent={allAgents[0]}
              onRowClick={sel.handleRecentRowClick}
              onActivateSession={handleActivateSessionRow}
              onOpenVaultSession={openVaultSession}
              onToggleExternalVaultHistory={() => {
                const next = !showExternalVaultHistory
                if (!next && sel.selectionScope === 'recent') {
                  sel.clearSelection()
                }
                toggleExternalVaultHistory()
                sel.showFeedback(
                  next
                    ? '已按需展开本机外部历史（删除默认仅从 Coco 移除）'
                    : '已收起外部历史，仅展示 Coco 自身对话'
                )
              }}
              onClearAllExternalVault={sel.handleClearAllExternalVault}
              onDeleteSelected={() => sel.handleDeleteSelected('recent')}
              onClearSelection={sel.clearSelection}
              onContextMenu={(session, x, y, isRawVault) =>
                sel.handleOpenRowContextMenu(session, x, y, 'recent', isRawVault)
              }
            />

            <CocoSidebarArchivedSection
              archivedSessions={archivedSessions}
              showArchived={showArchived}
              selectedIds={sel.archivedSelectedSet}
              agentMap={agentMap}
              fallbackAgent={allAgents[0]}
              onToggleShow={() => {
                setShowArchived((v) => {
                  const next = !v
                  if (!next && sel.selectionScope === 'archived') {
                    sel.clearSelection()
                  }
                  return next
                })
              }}
              onRowClick={sel.handleArchivedRowClick}
              onDeleteSelected={() => sel.handleDeleteSelected('archived')}
              onClearSelection={sel.clearSelection}
              onRestore={(id) => {
                restoreSession(id)
                const found = archivedSessions.find((item) => item.id === id)
                const appState = useAppStore.getState()
                if (found?.nativeTabId && appState.getTab(found.nativeTabId)) {
                  appState.activateTab(found.nativeTabId, { worktreeId: found.worktreeId })
                  setActiveDrawer(null)
                } else if (found?.ptyTabId) {
                  appState.setActiveTab(found.ptyTabId)
                }
              }}
              onContextMenu={(session, x, y) =>
                sel.handleOpenRowContextMenu(session, x, y, 'archived')
              }
            />
          </>
        ) : null}

        {activeSection === 'team' || activeSection === 'automations' ? (
          <>
            <CocoCollaborationTabs />
            {activeSection === 'team' ? (
              <CocoSidebarTeamSection
                workspace={teamWorkspace}
                activeTeamArea={teamPipelines.activeTeamArea}
                selectedMemberId={
                  teamPipelines.activeTeamArea === 'group' ? selectedTeamMemberId : null
                }
                pipelines={teamPipelines.botPipelines}
                activePipelineId={teamPipelines.activePipelineId}
                onOpenNewTeamModal={() => setNewTeamModalOpen(true)}
                onSelectGroup={(id) => {
                  teamPipelines.setActiveTeamArea('group')
                  selectTeamTarget(id, null)
                }}
                onSelectMember={(id, mid) => {
                  teamPipelines.setActiveTeamArea('group')
                  selectTeamTarget(id, mid)
                }}
                onOpenAddBotModal={setAddBotTargetGroup}
                onSelectPipeline={teamPipelines.selectPipeline}
                onOpenNewPipelineModal={teamPipelines.openNewPipelineModal}
                onDeleteGroup={(g) => {
                  void updateSettings({
                    multiModelTeamWorkspace: deleteTeamGroupAndCleanup(teamWorkspace, g.id)
                  })
                  toast.success(`已删除群聊「${g.name}」`)
                }}
                onDeletePipeline={(p) => {
                  void teamPipelines
                    .deletePipeline(p.id)
                    .then((ok) => ok && toast.success(`已删除团队「${p.name}」`))
                    .catch(() => toast.error('删除团队失败'))
                }}
              />
            ) : (
              <div className="coco-v2-popover-note">
                已启用 {automationSummary.enabled} 项，共 {automationSummary.total}{' '}
                项。执行结果见任务列表。
              </div>
            )}
          </>
        ) : null}

        {activeSection === 'settings' ? (
          <CocoSidebarSettingsSection
            activeTab={activeSettingsTab}
            onSelectTab={setActiveSettingsTab}
          />
        ) : null}

        {activeSection === 'customize' ? <CocoSidebarCustomizeSection /> : null}
      </div>

      {activeSection === 'team' || activeSection === 'automations' ? (
        <CocoSidebarStatusBar
          enabledAutomations={automationSummary.enabled}
          totalAutomations={automationSummary.total}
          employeeCount={teamWorkspace.employees.length}
          onClick={() => setActiveSection('automations')}
        />
      ) : null}

      {addBotTargetGroup ? (
        <CocoAddTeamBotModal
          group={addBotTargetGroup}
          existingCount={addBotTargetGroup.memberEmployeeIds.length}
          onClose={() => setAddBotTargetGroup(null)}
          onSubmit={(employee) => {
            const nextWs = appendEmployeeToGroup(teamWorkspace, addBotTargetGroup.id, employee)
            void updateSettings({ multiModelTeamWorkspace: nextWs })
            setAddBotTargetGroup(null)
            toast.success(`已将「${employee.name}」加入群组「${addBotTargetGroup.name}」`)
          }}
        />
      ) : null}

      <CocoSidebarPopovers
        menuRef={menuRef}
        repoMenuOpen={repoMenuOpen}
        allWorktrees={allWorktrees}
        contextMenu={sel.contextMenu}
        renameTarget={renameTarget}
        deleteTarget={sel.deleteTarget}
        deleting={sel.deleting}
        deleteError={sel.deleteError}
        newTeamModalOpen={newTeamModalOpen}
        activeRepoName={activeRepo?.displayName || 'Coco'}
        onSelectWorktree={handleSelectWorktree}
        onCloseRepoMenu={closeRepoMenu}
        onCloseContextMenu={sel.closeContextMenu}
        onClearSelection={sel.clearSelection}
        onOpenAddRepo={() => openModal('add-repo')}
        onOpenCreateWorktree={() => openModal('create-worktree')}
        onStartRename={setRenameTarget}
        onArchiveSessions={sel.handleArchiveSessions}
        onRestoreSessions={sel.handleRestoreSessions}
        onRequestDelete={sel.requestDeleteSessions}
        onCancelDelete={sel.closeDeleteDialog}
        onConfirmDelete={(options) => void sel.handleConfirmDelete(options)}
        onForceRemoveFromCoco={sel.handleForceRemoveFromCoco}
        onSwitchDeleteToArchive={sel.switchDeleteToArchive}
        onCancelRename={() => setRenameTarget(null)}
        onConfirmRename={renameSession}
        onCancelNewTeam={() => setNewTeamModalOpen(false)}
        onConfirmNewTeam={(name) => {
          void createGroupAndInitMemory(
            teamWorkspace,
            {
              name,
              commanderAgent: 'claude',
              advisorAgent: 'antigravity',
              executorAgent: 'codex',
              projectDir: activeRepo?.path ?? null
            },
            async (nextWs) => {
              await updateSettings({ multiModelTeamWorkspace: nextWs })
            }
          )
        }}
      />
      {sel.feedbackNotice ? (
        <div className="coco-v2-toast" role="status" aria-live="polite">
          {sel.feedbackNotice}
        </div>
      ) : null}
    </aside>
  )
}
