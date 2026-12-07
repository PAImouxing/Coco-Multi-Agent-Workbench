import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, PanelLeftClose, Plus, SquarePen } from 'lucide-react'
import { useAppStore } from '@/store/index'
import {
  getAllCocoAgents,
  useCocoCodexShellStore,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { mapVaultAgentToCocoAgentId } from './coco-codex-quota-helper'
import {
  deleteVaultHistoryIfSupported,
  getVaultSessionKey,
  toRawVaultRecentSession,
  type SidebarContextMenuState,
  type SidebarDeleteTargetState
} from './coco-vault-session-actions'
import { CocoAgentIcon } from './CocoAgentIcons'
import { CocoSidebarPopovers } from './CocoSidebarPopovers'
import { CocoSidebarArchivedSection } from './CocoSidebarArchivedSection'
import { CocoSidebarAgentList } from './CocoSidebarAgentList'
import { CocoSidebarWorktreeList } from './CocoSidebarWorktreeList'

export function CocoCodexSidebar(): React.JSX.Element | null {
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const toggleSidebarCollapsed = useCocoCodexShellStore((s) => s.toggleSidebarCollapsed)
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const removeCustomAgent = useCocoCodexShellStore((s) => s.removeCustomAgent)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const createSession = useCocoCodexShellStore((s) => s.createSession)
  const openVaultSession = useCocoCodexShellStore((s) => s.openVaultSession)
  const selectSession = useCocoCodexShellStore((s) => s.selectSession)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const renameSession = useCocoCodexShellStore((s) => s.renameSession)
  const archiveSession = useCocoCodexShellStore((s) => s.archiveSession)
  const restoreSession = useCocoCodexShellStore((s) => s.restoreSession)
  const deleteSession = useCocoCodexShellStore((s) => s.deleteSession)
  const removeVaultSessionById = useCocoCodexShellStore((s) => s.removeVaultSessionById)
  const setCustomAgentModalOpen = useCocoCodexShellStore((s) => s.setCustomAgentModalOpen)
  const teamGroups = useCocoCodexShellStore((s) => s.teamGroups)
  const activeTeamGroupId = useCocoCodexShellStore((s) => s.activeTeamGroupId)
  const setActiveTeamGroupId = useCocoCodexShellStore((s) => s.setActiveTeamGroupId)
  const addTeamGroup = useCocoCodexShellStore((s) => s.addTeamGroup)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const openModal = useAppStore((s) => s.openModal)

  const [repoMenuOpen, setRepoMenuOpen] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [contextMenu, setContextMenu] = useState<SidebarContextMenuState | null>(null)
  const [renameTarget, setRenameTarget] = useState<CocoRecentSession | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SidebarDeleteTargetState | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [newTeamModalOpen, setNewTeamModalOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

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
  const topVaultSessions = useMemo(() => {
    const existingIds = new Set(recentSessions.map((item) => item.id))
    return vaultSessions.filter((vs) => !existingIds.has(getVaultSessionKey(vs))).slice(0, 8)
  }, [vaultSessions, recentSessions])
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

  useEffect(() => {
    if (!repoMenuOpen && !contextMenu) {
      return
    }
    const onMouseDown = (event: MouseEvent): void => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        setRepoMenuOpen(false)
        setContextMenu(null)
      }
    }
    window.addEventListener('mousedown', onMouseDown)
    return () => window.removeEventListener('mousedown', onMouseDown)
  }, [repoMenuOpen, contextMenu])

  if (sidebarCollapsed || activeSection === 'settings') {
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
      setActiveView('terminal')
      appState.activateTab(session.nativeTabId, { worktreeId: targetWtId })
      setActiveDrawer('native-chat')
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

  const handleArchiveTarget = (session: CocoRecentSession): void => {
    if (!recentSessions.some((item) => item.id === session.id)) {
      const raw = vaultSessions.find((vs) => getVaultSessionKey(vs) === session.id)
      if (raw) {
        openVaultSession(raw, session.agentId)
      }
    }
    archiveSession(session.id)
  }

  const handleConfirmDelete = async (): Promise<void> => {
    if (!deleteTarget || deleting) {
      return
    }
    setDeleting(true)
    setDeleteError(null)
    const { session } = deleteTarget
    const vaultRes = await deleteVaultHistoryIfSupported(session)
    if (!vaultRes.ok) {
      setDeleteError(vaultRes.error ?? '删除本机历史失败')
      setDeleting(false)
      return
    }
    if (session.nativeTabId) {
      useAppStore.getState().closeUnifiedTab(session.nativeTabId, {
        preserveWorktreeSelection: true
      })
    }
    if (session.ptyTabId) {
      useAppStore.getState().closeTab(session.ptyTabId)
    }
    if (session.vaultSessionId) {
      removeVaultSessionById(session.vaultSessionId)
    }
    deleteSession(session.id)
    setDeleting(false)
    setDeleteTarget(null)
  }

  const closeDeleteDialog = (): void => {
    setDeleteTarget(null)
    setDeleteError(null)
  }

  return (
    <aside className="coco-v2-sidebar" aria-label="二级侧栏">
      <div className="coco-v2-sidebar-header">
        <button
          type="button"
          className="coco-v2-brand-trigger"
          onClick={() => setRepoMenuOpen((v) => !v)}
          title="切换或导入项目"
        >
          <span>{activeRepo?.displayName || 'Coco'}</span>
          <ChevronDown size={13} strokeWidth={1.8} />
        </button>

        <div className="coco-v2-header-actions">
          <button
            type="button"
            className="coco-v2-icon-btn"
            title="新建对话"
            aria-label="新建对话"
            onClick={() => {
              const wt = allWorktrees.find((item) => item.id === activeWorktreeId)
              createSession({
                title: wt ? `${wt.repoName} · 新对话` : '新对话',
                worktreeId: wt?.id,
                branch: wt?.branch
              })
            }}
          >
            <SquarePen size={15} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="coco-v2-icon-btn"
            title="收起侧栏"
            aria-label="收起侧栏"
            onClick={toggleSidebarCollapsed}
          >
            <PanelLeftClose size={15} strokeWidth={1.75} />
          </button>
        </div>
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

            <div className="coco-v2-section-label">
              <span>最近</span>
              <span>{visibleSessions.length + topVaultSessions.length}</span>
            </div>

            {visibleSessions.map((session) => {
              const boundAgent = agentMap.get(session.agentId) ?? allAgents[0]
              return (
                <button
                  key={session.id}
                  type="button"
                  className="coco-v2-list-item"
                  data-active={activeSessionId === session.id ? 'true' : 'false'}
                  onClick={() => handleActivateSessionRow(session)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    setContextMenu({ session, x: event.clientX, y: event.clientY })
                  }}
                >
                  <span className="coco-v2-item-main">
                    <CocoAgentIcon agent={boundAgent} />
                    <span className="coco-v2-item-title">{session.title}</span>
                  </span>
                </button>
              )
            })}

            {/* 本机真实历史会话（固定展示所属代理官方图标，按唯一 ID 去重选中） */}
            {topVaultSessions.map((vs) => {
              const mappedAgentId = mapVaultAgentToCocoAgentId(vs.agent)
              const boundAgent = agentMap.get(mappedAgentId) ?? allAgents[0]
              const label = vs.title?.trim() || `${boundAgent.name} 会话`
              const vaultKey = getVaultSessionKey(vs)
              return (
                <button
                  key={vaultKey}
                  type="button"
                  className="coco-v2-list-item"
                  data-active={activeSessionId === vaultKey ? 'true' : 'false'}
                  title={`${boundAgent.name} · ${label}`}
                  onClick={() => openVaultSession(vs, mappedAgentId)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    setContextMenu({
                      session: toRawVaultRecentSession(vs, mappedAgentId, label),
                      isRawVault: true,
                      x: event.clientX,
                      y: event.clientY
                    })
                  }}
                >
                  <span className="coco-v2-item-main">
                    <CocoAgentIcon agent={boundAgent} />
                    <span className="coco-v2-item-title">{label}</span>
                  </span>
                </button>
              )
            })}

            <CocoSidebarArchivedSection
              archivedSessions={archivedSessions}
              showArchived={showArchived}
              agentMap={agentMap}
              fallbackAgent={allAgents[0]}
              onToggleShow={() => setShowArchived((v) => !v)}
              onRestore={(id) => {
                restoreSession(id)
                const found = archivedSessions.find((item) => item.id === id)
                const appState = useAppStore.getState()
                if (found?.nativeTabId && appState.getTab(found.nativeTabId)) {
                  setActiveView('terminal')
                  appState.activateTab(found.nativeTabId, { worktreeId: found.worktreeId })
                  setActiveDrawer('native-chat')
                } else if (found?.ptyTabId) {
                  appState.setActiveTab(found.ptyTabId)
                }
              }}
              onContextMenu={(session, x, y) => setContextMenu({ session, x, y })}
            />

            <CocoSidebarWorktreeList
              worktrees={allWorktrees}
              activeSessionId={activeSessionId}
              activeWorktreeId={activeWorktreeId}
              onSelectWorktree={handleSelectWorktree}
            />
          </>
        ) : null}

        {activeSection === 'team' ? (
          <>
            <button
              type="button"
              className="coco-v2-add-agent-btn"
              onClick={() => setNewTeamModalOpen(true)}
            >
              <Plus size={14} strokeWidth={1.8} />
              <span>新建协同群组</span>
            </button>
            <div className="coco-v2-section-label">
              <span>并行群组</span>
              <span>{teamGroups.length}</span>
            </div>
            {teamGroups.map((group) => (
              <button
                key={group.id}
                type="button"
                className="coco-v2-list-item"
                data-active={group.id === activeTeamGroupId ? 'true' : 'false'}
                onClick={() => setActiveTeamGroupId(group.id)}
              >
                <span className="coco-v2-item-title">{group.name}</span>
                <span className="coco-v2-item-meta">{group.projectName}</span>
              </button>
            ))}
          </>
        ) : null}

        {activeSection === 'automations' || activeSection === 'customize' ? (
          <div className="coco-v2-popover-note">
            {activeSection === 'automations'
              ? '定时任务合规提示：无人值守任务仅允许使用官方 API Key，严禁使用消费级订阅 OAuth。'
              : '自定义中心：管理本机插件（MCP / CLI）、技能（Skills）与工作伙伴。'}
          </div>
        ) : null}
      </div>

      <CocoSidebarPopovers
        menuRef={menuRef}
        repoMenuOpen={repoMenuOpen}
        allWorktrees={allWorktrees}
        contextMenu={contextMenu}
        renameTarget={renameTarget}
        deleteTarget={deleteTarget}
        deleting={deleting}
        deleteError={deleteError}
        newTeamModalOpen={newTeamModalOpen}
        activeRepoName={activeRepo?.displayName || 'Coco'}
        onSelectWorktree={handleSelectWorktree}
        onCloseRepoMenu={() => setRepoMenuOpen(false)}
        onCloseContextMenu={() => setContextMenu(null)}
        onOpenAddRepo={() => openModal('add-repo')}
        onOpenCreateWorktree={() => openModal('create-worktree')}
        onStartRename={setRenameTarget}
        onArchiveSession={handleArchiveTarget}
        onRequestDelete={(session) => {
          const ag = agentMap.get(session.agentId) ?? allAgents[0]
          setDeleteError(null)
          setDeleteTarget({ session, agentName: ag.name })
        }}
        onCancelDelete={closeDeleteDialog}
        onConfirmDelete={() => void handleConfirmDelete()}
        onSwitchDeleteToArchive={() => {
          if (deleteTarget) {
            handleArchiveTarget(deleteTarget.session)
          }
          closeDeleteDialog()
        }}
        onCancelRename={() => setRenameTarget(null)}
        onConfirmRename={renameSession}
        onCancelNewTeam={() => setNewTeamModalOpen(false)}
        onConfirmNewTeam={(name) =>
          addTeamGroup({ name, projectName: activeRepo?.displayName || 'Coco' })
        }
      />
    </aside>
  )
}
