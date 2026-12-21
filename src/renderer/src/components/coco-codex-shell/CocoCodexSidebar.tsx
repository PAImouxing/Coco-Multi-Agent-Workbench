import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import React, { useCallback, useMemo, useRef, useState } from 'react'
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
import { planSidebarTeamCreation } from './coco-agent-migration'
import { openCocoSettingsByTab } from './coco-api-tokens-client'
import { useCocoCodexShellStore, type CocoRecentSession } from './coco-codex-shell-store'
import { useCocoVisibleAgents } from './coco-agent-capability-routing'
import { GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'
import {
  acceptDiscoveredSidebarAgents,
  formatRemovedAgentNotice
} from './coco-gemini-desktop-remediation'
import { filterAvailableVaultSessions } from './coco-vault-session-actions'
import { useCocoSidebarSelection } from './use-coco-sidebar-selection'
import { CocoAddTeamBotModal } from './CocoAddTeamBotModal'
import { CocoSidebarPopovers } from './CocoSidebarPopovers'
import { CocoSidebarArchivedSection } from './CocoSidebarArchivedSection'
import { CocoSidebarAgentList } from './CocoSidebarAgentList'
import { CocoSidebarRecentSection } from './CocoSidebarRecentSection'
import { CocoSidebarCustomizeSection } from './CocoSidebarCustomizeSection'
import { CocoSidebarTeamSection } from './CocoSidebarTeamSection'
import { CocoSidebarOrcaFooter, CocoSidebarOrcaNav } from './CocoSidebarOrcaChrome'
import { useCocoSidebarPipelines } from './use-coco-sidebar-pipelines'

export function CocoCodexSidebar(props: { widthOverride?: number } = {}): React.JSX.Element | null {
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const storeSidebarWidth = useCocoCodexShellStore((s) => s.sidebarWidth)
  const sidebarWidth = props.widthOverride ?? storeSidebarWidth
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const activeTeamArea = useCocoCodexShellStore((s) => s.activeTeamArea)
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const discoveredBuiltinAgentIds = useCocoCodexShellStore((s) => s.discoveredBuiltinAgentIds)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const hiddenVaultKeys = useCocoCodexShellStore((s) => s.hiddenVaultKeys)
  const showExternalVaultHistory = useCocoCodexShellStore((s) => s.showExternalVaultHistory)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const selectedTeamMemberId = useCocoCodexShellStore((s) => s.selectedTeamMemberId)
  const shellActions = useCocoCodexShellStore.getState()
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

  const [showArchived, setShowArchived] = useState(false)
  const [renameTarget, setRenameTarget] = useState<CocoRecentSession | null>(null)
  const [newTeamModalOpen, setNewTeamModalOpen] = useState(false)
  const [addBotTargetGroup, setAddBotTargetGroup] = useState<MultiModelTeamGroup | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const closeRepoMenu = useCallback(() => {}, [])
  const { automationSummary } = teamPipelines

  const allAgents = useCocoVisibleAgents()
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

  const visibleSessions = useMemo(() => recentSessions.filter((i) => !i.archived), [recentSessions])
  const archivedSessions = useMemo(() => recentSessions.filter((i) => i.archived), [recentSessions])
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
    fallbackAgent: allAgents[0] ?? null,
    repoMenuOpen: false,
    hasExternalModalOpen: Boolean(renameTarget || newTeamModalOpen || addBotTargetGroup),
    menuRef,
    onCloseRepoMenu: closeRepoMenu,
    archiveVaultSession: shellActions.archiveVaultSession,
    hideVaultSessions: shellActions.hideVaultSessions,
    setShowExternalVaultHistory: shellActions.setShowExternalVaultHistory,
    archiveSession: shellActions.archiveSession,
    restoreSession: shellActions.restoreSession,
    deleteSession: shellActions.deleteSession,
    removeVaultSessionById: shellActions.removeVaultSessionById
  })

  if (sidebarCollapsed) {
    return null
  }

  const handleActivateSessionRow = (session: CocoRecentSession): void => {
    shellActions.selectSession(session.id)
    const appState = useAppStore.getState()
    const targetWtId = session.worktreeId ?? activeWorktreeId ?? undefined
    if (session.worktreeId) {
      setActiveWorktree(session.worktreeId)
    }
    if (session.nativeTabId && appState.getTab(session.nativeTabId)) {
      appState.activateTab(session.nativeTabId, { worktreeId: targetWtId })
      shellActions.setActiveDrawer(null)
      return
    }
    if (session.ptyTabId) {
      appState.setActiveTab(session.ptyTabId)
    }
    shellActions.setActiveDrawer(null)
  }

  const handleSelectWorktree = (worktreeId: string): void => {
    setActiveWorktree(worktreeId)
    setActiveView('terminal')
    shellActions.setActiveSection('chat')
  }

  const ensureExitHealth = (): void => {
    const appState = useAppStore.getState()
    if (appState.activeView === 'health') {
      appState.closeHealthPage()
    }
  }

  const handleOpenSearchPalette = (): void => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
  }

  const selectTeamTarget = (groupId: string, memberId: string | null): void => {
    shellActions.setSelectedTeamMemberId(memberId)
    if (teamWorkspace.activeGroupId !== groupId) {
      void updateSettings({ multiModelTeamWorkspace: { ...teamWorkspace, activeGroupId: groupId } })
    }
    if (activeSection !== 'team') {
      shellActions.setActiveSection('team')
    }
  }

  return (
    <aside className="coco-v2-sidebar" aria-label="侧栏导航" style={{ width: `${sidebarWidth}px` }}>
      <CocoSidebarOrcaNav
        activeSection={activeSection}
        activeTeamArea={activeTeamArea}
        onOpenSearch={handleOpenSearchPalette}
        onSelectSection={(section, teamArea) => {
          ensureExitHealth()
          if (section === 'chat') {
            shellActions.setActiveDrawer(null)
          }
          if (teamArea) {
            shellActions.setActiveTeamArea(teamArea)
          }
          shellActions.setActiveSection(section)
        }}
      />

      <div className="coco-v2-sidebar-scroll">
        {activeSection === 'chat' ? (
          <>
            <CocoSidebarAgentList
              allAgents={allAgents}
              activeAgentId={activeAgentId}
              discoveredAgentIds={discoveredBuiltinAgentIds}
              onOpenCustomAgent={() => shellActions.openAddAgentModal('builtin')}
              onOpenDetectModal={() => shellActions.setOnboardingDetectModalOpen(true)}
              onSelectAgent={(agentId) => {
                shellActions.setActiveDrawer(null)
                shellActions.setActiveAgentId(agentId)
              }}
              onAcceptDiscoveredAgents={(agentIds) =>
                acceptDiscoveredSidebarAgents({
                  agentIds,
                  addBuiltinAgents: shellActions.addBuiltinAgents,
                  onActivateGeminiDesktop: () => {
                    shellActions.setActiveDrawer(null)
                    shellActions.setActiveAgentId(GEMINI_DESKTOP_AGENT_ID)
                  }
                })
              }
              onDismissDiscoveredAgents={shellActions.dismissDiscoveredBuiltinAgents}
              onRemoveAgent={(agentId) => {
                const target = agentMap.get(agentId)
                shellActions.removeAgent(
                  agentId,
                  allAgents.map((item) => item.id)
                )
                if (target) {
                  toast.info(formatRemovedAgentNotice(target))
                }
              }}
            />

            <CocoSidebarRecentSection
              visibleSessions={visibleSessions}
              topVaultSessions={topVaultSessions}
              showExternalVaultHistory={showExternalVaultHistory}
              externalVaultCount={availableVaultSessions.length}
              activeSessionId={activeSessionId}
              selectedIds={sel.recentSelectedSet}
              agentMap={agentMap}
              fallbackAgent={allAgents[0] ?? null}
              onRowClick={sel.handleRecentRowClick}
              onActivateSession={handleActivateSessionRow}
              onOpenVaultSession={shellActions.openVaultSession}
              onToggleExternalVaultHistory={() => {
                const next = !showExternalVaultHistory
                if (!next && sel.selectionScope === 'recent') {
                  sel.clearSelection()
                }
                shellActions.toggleExternalVaultHistory()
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
              fallbackAgent={allAgents[0] ?? null}
              onToggleShow={() =>
                setShowArchived((v) => {
                  if (v && sel.selectionScope === 'archived') {
                    sel.clearSelection()
                  }
                  return !v
                })
              }
              onRowClick={sel.handleArchivedRowClick}
              onDeleteSelected={() => sel.handleDeleteSelected('archived')}
              onClearSelection={sel.clearSelection}
              onRestore={(id) => {
                shellActions.restoreSession(id)
                const found = archivedSessions.find((item) => item.id === id)
                const appState = useAppStore.getState()
                if (found?.nativeTabId && appState.getTab(found.nativeTabId)) {
                  appState.activateTab(found.nativeTabId, { worktreeId: found.worktreeId })
                  shellActions.setActiveDrawer(null)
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
        ) : null}

        {activeSection === 'automations' ? (
          <div className="coco-v2-popover-note">
            已启用 {automationSummary.enabled} 项，共 {automationSummary.total}{' '}
            项。执行结果见任务列表。
          </div>
        ) : null}

        {activeSection === 'customize' ? <CocoSidebarCustomizeSection /> : null}
      </div>

      <CocoSidebarOrcaFooter activeSection={activeSection} onOpenSettings={openCocoSettingsByTab} />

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
        repoMenuOpen={false}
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
        onConfirmRename={shellActions.renameSession}
        onCancelNewTeam={() => setNewTeamModalOpen(false)}
        onConfirmNewTeam={(name) => {
          const plan = planSidebarTeamCreation({
            visibleAgents: allAgents,
            ...useAppStore.getState()
          })
          if (!plan.ok) {
            setNewTeamModalOpen(false)
            if (plan.shouldOpenDetectModal) {
              shellActions.setOnboardingDetectModalOpen(true)
            }
            toast.info(plan.notice)
            return
          }
          void createGroupAndInitMemory(
            teamWorkspace,
            { name, ...plan.roles, projectDir: activeRepo?.path ?? null },
            (ws) => updateSettings({ multiModelTeamWorkspace: ws })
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
