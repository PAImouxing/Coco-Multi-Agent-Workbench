import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, FolderOpen, PanelLeftClose, Plus, SquarePen, X } from 'lucide-react'
import { useAppStore } from '@/store/index'
import {
  getAllCocoAgents,
  useCocoCodexShellStore,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { getVaultSessionKey, mapVaultAgentToCocoAgentId } from './coco-codex-quota-helper'
import { CocoAgentIcon } from './CocoAgentIcons'
import { CocoSidebarPopovers } from './CocoSidebarPopovers'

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
  const renameSession = useCocoCodexShellStore((s) => s.renameSession)
  const archiveSession = useCocoCodexShellStore((s) => s.archiveSession)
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
  const [contextMenu, setContextMenu] = useState<{
    session: CocoRecentSession
    x: number
    y: number
  } | null>(null)
  const [renameTarget, setRenameTarget] = useState<CocoRecentSession | null>(null)
  const [newTeamModalOpen, setNewTeamModalOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const allAgents = useMemo(() => getAllCocoAgents(customAgents), [customAgents])
  const agentMap = useMemo(() => new Map(allAgents.map((a) => [a.id, a])), [allAgents])

  const activeRepo = useMemo(() => {
    if (activeWorktreeId) {
      for (const repo of repos) {
        const list = worktreesByRepo[repo.id] ?? []
        if (list.some((wt) => wt.id === activeWorktreeId)) {
          return repo
        }
      }
    }
    return repos[0] ?? null
  }, [repos, worktreesByRepo, activeWorktreeId])

  const visibleSessions = useMemo(
    () => recentSessions.filter((item) => !item.archived),
    [recentSessions]
  )

  const topVaultSessions = useMemo(() => {
    const existingIds = new Set(visibleSessions.map((item) => item.id))
    return vaultSessions.filter((vs) => !existingIds.has(getVaultSessionKey(vs))).slice(0, 8)
  }, [vaultSessions, visibleSessions])

  const allWorktrees = useMemo(() => {
    const out: { id: string; repoName: string; branch: string; displayName: string }[] = []
    for (const repo of repos) {
      const list = worktreesByRepo[repo.id] ?? []
      for (const wt of list) {
        out.push({
          id: wt.id,
          repoName: repo.displayName,
          branch: wt.branch || 'main',
          displayName: wt.displayName || wt.branch || repo.displayName
        })
      }
    }
    return out
  }, [repos, worktreesByRepo])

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

  const handleNewChat = (): void => {
    const wt = allWorktrees.find((item) => item.id === activeWorktreeId)
    createSession({
      title: wt ? `${wt.repoName} · 新对话` : '新对话',
      worktreeId: wt?.id,
      branch: wt?.branch
    })
  }

  const handleSelectWorktree = (worktreeId: string): void => {
    setActiveWorktree(worktreeId)
    setActiveView('terminal')
    setActiveSection('chat')
    setRepoMenuOpen(false)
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
            onClick={handleNewChat}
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
            <button
              type="button"
              className="coco-v2-add-agent-btn"
              onClick={() => setCustomAgentModalOpen(true)}
            >
              <Plus size={14} strokeWidth={1.8} />
              <span>自定义代理</span>
            </button>

            <div className="coco-v2-section-label">
              <span>代理</span>
              <span>{allAgents.length}</span>
            </div>

            {allAgents.map((agent) => {
              const isSelected = agent.id === activeAgentId
              return (
                <div
                  key={agent.id}
                  className="coco-v2-list-item"
                  data-active={isSelected ? 'true' : 'false'}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveAgentId(agent.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setActiveAgentId(agent.id)
                    }
                  }}
                >
                  <span className="coco-v2-item-main">
                    <CocoAgentIcon agent={agent} />
                    <span className="coco-v2-item-title">{agent.name}</span>
                  </span>
                  {!agent.builtIn ? (
                    <button
                      type="button"
                      className="coco-v2-icon-btn"
                      title="删除自定义代理"
                      aria-label={`删除 ${agent.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        removeCustomAgent(agent.id)
                      }}
                    >
                      <X size={12} />
                    </button>
                  ) : isSelected ? (
                    <span className="coco-v2-status-dot" aria-label="当前代理" />
                  ) : (
                    <span className="coco-v2-item-meta">
                      {agent.kind === 'web' ? '网页端' : agent.kind === 'api' ? 'API' : 'CLI'}
                    </span>
                  )}
                </div>
              )
            })}

            <div className="coco-v2-section-label">
              <span>最近</span>
              <span>{visibleSessions.length + topVaultSessions.length + allWorktrees.length}</span>
            </div>

            {visibleSessions.map((session) => {
              const boundAgent = agentMap.get(session.agentId) ?? allAgents[0]
              return (
                <button
                  key={session.id}
                  type="button"
                  className="coco-v2-list-item"
                  data-active={activeSessionId === session.id ? 'true' : 'false'}
                  onClick={() => {
                    selectSession(session.id)
                    if (session.worktreeId) {
                      setActiveWorktree(session.worktreeId)
                    }
                  }}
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
                >
                  <span className="coco-v2-item-main">
                    <CocoAgentIcon agent={boundAgent} />
                    <span className="coco-v2-item-title">{label}</span>
                  </span>
                </button>
              )
            })}

            {allWorktrees.slice(0, 8).map((wt) => {
              const isSelected = activeSessionId === null && activeWorktreeId === wt.id
              return (
                <button
                  key={wt.id}
                  type="button"
                  className="coco-v2-list-item"
                  data-active={isSelected ? 'true' : 'false'}
                  onClick={() => handleSelectWorktree(wt.id)}
                >
                  <span className="coco-v2-item-main">
                    <FolderOpen size={14} strokeWidth={1.75} />
                    <span className="coco-v2-item-title">{wt.displayName}</span>
                  </span>
                  <span className="coco-v2-item-meta">{wt.branch}</span>
                </button>
              )
            })}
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
                <span className="coco-v2-item-main">
                  <span className="coco-v2-item-title">{group.name}</span>
                </span>
                <span className="coco-v2-item-meta">{group.projectName}</span>
              </button>
            ))}
          </>
        ) : null}

        {activeSection === 'automations' ? (
          <>
            <div className="coco-v2-section-label">
              <span>定时任务</span>
            </div>
            <div className="coco-v2-popover-note">
              合规提示：无人值守定时任务仅允许配置官方 API Key，严禁使用消费级订阅 OAuth。
            </div>
          </>
        ) : null}

        {activeSection === 'customize' ? (
          <>
            <div className="coco-v2-section-label">
              <span>自定义中心</span>
            </div>
            <div className="coco-v2-popover-note">
              集中管理插件（MCP / CLI）、技能（Skills）与工作伙伴（Orca Bots）。
            </div>
          </>
        ) : null}
      </div>

      <CocoSidebarPopovers
        menuRef={menuRef}
        repoMenuOpen={repoMenuOpen}
        allWorktrees={allWorktrees}
        contextMenu={contextMenu}
        renameTarget={renameTarget}
        newTeamModalOpen={newTeamModalOpen}
        activeRepoName={activeRepo?.displayName || 'Coco'}
        onSelectWorktree={handleSelectWorktree}
        onCloseRepoMenu={() => setRepoMenuOpen(false)}
        onCloseContextMenu={() => setContextMenu(null)}
        onOpenAddRepo={() => openModal('add-repo')}
        onOpenCreateWorktree={() => openModal('create-worktree')}
        onStartRename={setRenameTarget}
        onArchiveSession={archiveSession}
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
