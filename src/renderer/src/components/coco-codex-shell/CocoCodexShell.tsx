import React, { Suspense, useCallback, useEffect, useMemo } from 'react'
import { ArrowLeft, Globe, PanelLeftOpen, Terminal as TerminalIcon, GitCompare } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import type { AppChromeLayout } from '@/app-shell/chrome/use-app-chrome-layout'
import type { FloatingWorkspacePanelState } from '@/components/floating-terminal/workspace/use-floating-workspace-panel'
import { TerminalWorkbenchContainer } from '@/components/terminal/workbench/TerminalWorkbenchContainer'
import RightSidebar from '@/components/right-sidebar/RightSidebar'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { useAppStore } from '@/store/index'
import { CocoCodexRail } from './CocoCodexRail'
import { CocoCodexSidebar } from './CocoCodexSidebar'
import { CocoCustomAgentDialog } from './CocoCustomAgentDialog'
import { CocoCodexComposer } from './CocoCodexComposer'
import { CocoTeamRoomView } from './CocoTeamRoomView'
import { CocoCustomizeView } from './CocoCustomizeView'
import { CocoAutomationsView } from './CocoAutomationsView'
import { CocoChatMessagesList } from './CocoChatMessagesList'
import {
  getAllCocoAgents,
  useCocoCodexShellStore,
  type CocoAgentEntry
} from './coco-codex-shell-store'
import { dispatchIsolatedCliCommand } from './coco-vault-session-actions'

const Terminal = lazy(() => import('@/components/terminal/workbench/Terminal'))
const Settings = lazy(() => import('@/components/settings/Settings'))

export function CocoCodexShell(props: {
  layout: AppChromeLayout
  floatingWorkspace: FloatingWorkspacePanelState
}): React.JSX.Element {
  const { layout } = props
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const toggleSidebarCollapsed = useCocoCodexShellStore((s) => s.toggleSidebarCollapsed)
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const activeDrawer = useCocoCodexShellStore((s) => s.activeDrawer)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const messagesBySession = useCocoCodexShellStore((s) => s.messagesBySession)
  const setVaultSessions = useCocoCodexShellStore((s) => s.setVaultSessions)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const rightSidebarOpen = useAppStore((s) => s.rightSidebarOpen)
  const setRightSidebarOpen = useAppStore((s) => s.setRightSidebarOpen)
  const setRightSidebarTab = useAppStore((s) => s.setRightSidebarTab)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const createTab = useAppStore((s) => s.createTab)
  const createBrowserTab = useAppStore((s) => s.createBrowserTab)
  const tabsByWorktree = useAppStore((s) => s.tabsByWorktree)
  const browserTabsByWorktree = useAppStore((s) => s.browserTabsByWorktree)
  const setActiveView = useAppStore((s) => s.setActiveView)

  const allAgents = useMemo(() => getAllCocoAgents(customAgents), [customAgents])
  const agentMap = useMemo(() => new Map(allAgents.map((a) => [a.id, a])), [allAgents])
  const currentAgent = useMemo(
    () => allAgents.find((a) => a.id === activeAgentId) ?? allAgents[0],
    [allAgents, activeAgentId]
  )
  const currentMessages = activeSessionId ? (messagesBySession[activeSessionId] ?? []) : []

  // 启动时单次拉取本机缓存额度与只读 aiVault 历史会话（绝不高频后台轮询）
  useEffect(() => {
    void fetchRateLimits()
    let cancelled = false
    void window.api.aiVault
      .listSessions()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.sessions)) {
          setVaultSessions(res.sessions)
        }
      })
      .catch(() => {
        // 首次启动无历史时静默忽略
      })
    return () => {
      cancelled = true
    }
  }, [fetchRateLimits, setVaultSessions])

  const resolveEffectiveWorktreeId = useCallback((): string | null => {
    if (activeWorktreeId) {
      return activeWorktreeId
    }
    for (const repo of repos) {
      const first = (worktreesByRepo[repo.id] ?? [])[0]
      if (first) {
        setActiveWorktree(first.id)
        return first.id
      }
    }
    return null
  }, [activeWorktreeId, repos, worktreesByRepo, setActiveWorktree])

  const activeContext = useMemo(() => {
    const session = recentSessions.find((s) => s.id === activeSessionId)
    let projectName = repos[0]?.displayName || 'Coco'
    let branchName = 'main'
    if (activeWorktreeId) {
      for (const repo of repos) {
        const found = (worktreesByRepo[repo.id] ?? []).find((wt) => wt.id === activeWorktreeId)
        if (found) {
          projectName = repo.displayName
          branchName = found.branch || 'main'
          break
        }
      }
    }
    return {
      title: session?.title || `${projectName} · ${currentAgent.name}`,
      projectName,
      branchName: session?.branch || branchName
    }
  }, [recentSessions, activeSessionId, repos, worktreesByRepo, activeWorktreeId, currentAgent.name])

  // 支持 Ctrl+, 快捷切换内嵌设置页
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        setActiveSection(activeSection === 'settings' ? 'chat' : 'settings')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSection, setActiveSection])

  const handleToggleDiff = useCallback((): void => {
    if (rightSidebarOpen && activeDrawer === 'diff') {
      setRightSidebarOpen(false)
      setActiveDrawer(null)
      return
    }
    setRightSidebarTab('source-control')
    setRightSidebarOpen(true)
    setActiveDrawer('diff')
  }, [rightSidebarOpen, activeDrawer, setRightSidebarOpen, setActiveDrawer, setRightSidebarTab])

  const handleOpenTerminal = useCallback(
    (forceOpen = false): void => {
      if (!forceOpen && activeDrawer === 'terminal') {
        setActiveDrawer(null)
        return
      }
      const wtId = resolveEffectiveWorktreeId()
      if (wtId) {
        setActiveView('terminal')
        const existingTabs = tabsByWorktree[wtId] ?? []
        if (existingTabs.length === 0) {
          createTab(wtId)
        }
      }
      setActiveSection('chat')
      setActiveDrawer('terminal')
    },
    [
      activeDrawer,
      setActiveDrawer,
      resolveEffectiveWorktreeId,
      setActiveView,
      tabsByWorktree,
      createTab,
      setActiveSection
    ]
  )

  const handleOpenPreview = useCallback(
    (targetUrl?: string, forceOpen = false): void => {
      if (!forceOpen && activeDrawer === 'preview') {
        setActiveDrawer(null)
        return
      }
      const wtId = resolveEffectiveWorktreeId()
      if (wtId) {
        setActiveView('terminal')
        const existingBrowsers = browserTabsByWorktree[wtId] ?? []
        if (targetUrl || existingBrowsers.length === 0) {
          const url =
            targetUrl ||
            (currentAgent.kind === 'web'
              ? currentAgent.commandOrUrl || 'https://gemini.google.com'
              : 'http://localhost:5173')
          createBrowserTab(wtId, url)
        }
      }
      setActiveSection('chat')
      setActiveDrawer('preview')
    },
    [
      activeDrawer,
      setActiveDrawer,
      resolveEffectiveWorktreeId,
      setActiveView,
      browserTabsByWorktree,
      currentAgent,
      createBrowserTab,
      setActiveSection
    ]
  )

  // 发送消息后真正驱动本机未修改官方 CLI（真 PTY）或内置浏览器
  const handleExecuteAgentPrompt = useCallback(
    (agent: CocoAgentEntry, prompt: string): void => {
      if (agent.kind === 'web') {
        handleOpenPreview(agent.commandOrUrl || 'https://gemini.google.com', true)
        return
      }
      const wtId = resolveEffectiveWorktreeId()
      if (!wtId) {
        return
      }
      setActiveView('terminal')
      const shellState = useCocoCodexShellStore.getState()
      const currentSession = shellState.recentSessions.find(
        (item) => item.id === shellState.activeSessionId
      )
      const existingTabs = useAppStore.getState().tabsByWorktree[wtId] ?? []
      const boundTab = currentSession?.ptyTabId
        ? existingTabs.find((t) => t.id === currentSession.ptyTabId)
        : undefined
      // 每对话 1:1 绑定独立 PTY 终端标签，确保同项目下不同对话互不影响
      const tab = boundTab ?? createTab(wtId)
      if (!boundTab && currentSession) {
        shellState.bindSessionPtyTab(currentSession.id, tab.id)
      }
      useAppStore.getState().setActiveTab(tab.id)
      dispatchIsolatedCliCommand(
        () => useAppStore.getState().tabsByWorktree[wtId] ?? [],
        tab.id,
        agent,
        prompt,
        !boundTab ? currentSession?.resumeCommand : undefined
      )
      setActiveDrawer('terminal')
    },
    [handleOpenPreview, resolveEffectiveWorktreeId, setActiveView, createTab, setActiveDrawer]
  )

  const showNativeWorkbench =
    activeSection === 'chat' && (activeDrawer === 'terminal' || activeDrawer === 'preview')

  const showDiffSidebar =
    (activeSection === 'chat' || activeSection === 'team') &&
    activeDrawer === 'diff' &&
    rightSidebarOpen &&
    layout.showRightSidebarControls

  return (
    <div className="coco-v2-shell" data-coco-codex-shell="v2">
      <CocoCodexRail />
      <CocoCodexSidebar />

      <div
        className="coco-v2-canvas-frame"
        data-sidebar-collapsed={sidebarCollapsed || activeSection === 'settings' ? 'true' : 'false'}
      >
        <main className="coco-v2-canvas">
          <header className="coco-v2-canvas-topbar">
            <div className="coco-v2-canvas-title-group">
              {activeSection === 'settings' ? (
                <button
                  type="button"
                  className="coco-v2-pill-btn"
                  onClick={() => setActiveSection('chat')}
                >
                  <ArrowLeft size={13} />
                  <span>返回工作台</span>
                </button>
              ) : sidebarCollapsed ? (
                <button
                  type="button"
                  className="coco-v2-icon-btn"
                  title="展开侧栏"
                  aria-label="展开侧栏"
                  onClick={toggleSidebarCollapsed}
                >
                  <PanelLeftOpen size={16} strokeWidth={1.75} />
                </button>
              ) : null}
              <span className="coco-v2-canvas-title">
                {activeSection === 'chat'
                  ? activeContext.title
                  : activeSection === 'team'
                    ? '多模型协同'
                    : activeSection === 'automations'
                      ? '定时任务'
                      : activeSection === 'customize'
                        ? '自定义（插件 / 技能 / 工作伙伴）'
                        : '设置'}
              </span>
              {activeSection === 'chat' ? (
                <>
                  <span className="coco-v2-branch-pill">{activeContext.branchName}</span>
                  {activeSessionId ? (
                    <span
                      className="coco-v2-branch-pill"
                      title="当前对话绑定专属 PTY 终端与独立客户端会话，与其他对话互不影响"
                    >
                      独立会话
                    </span>
                  ) : null}
                </>
              ) : null}
            </div>

            {activeSection === 'chat' || activeSection === 'team' ? (
              <div className="coco-v2-canvas-actions">
                <button
                  type="button"
                  className="coco-v2-pill-btn"
                  data-active={activeDrawer === 'diff' && rightSidebarOpen ? 'true' : 'false'}
                  onClick={handleToggleDiff}
                >
                  <GitCompare size={13} />
                  <span>Diff</span>
                </button>
                {activeSection === 'chat' ? (
                  <>
                    <button
                      type="button"
                      className="coco-v2-pill-btn"
                      data-active={activeDrawer === 'terminal' ? 'true' : 'false'}
                      onClick={() => handleOpenTerminal(false)}
                    >
                      <TerminalIcon size={13} />
                      <span>终端</span>
                    </button>
                    <button
                      type="button"
                      className="coco-v2-pill-btn"
                      data-active={activeDrawer === 'preview' ? 'true' : 'false'}
                      onClick={() => handleOpenPreview(undefined, false)}
                    >
                      <Globe size={13} />
                      <span>预览</span>
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
          </header>

          <div className="coco-v2-canvas-body">
            <div className="coco-v2-main-pane">
              {activeSection === 'chat' ? (
                showNativeWorkbench ? (
                  <div className="coco-v2-embedded-surface">
                    <TerminalWorkbenchContainer isVisible={true}>
                      <Suspense fallback={null}>
                        <RecoverableRenderErrorBoundary
                          boundaryId="coco-v2.terminal-workbench"
                          surface="terminal-workbench"
                          resetKey={activeDrawer || 'terminal'}
                          title="工作台面板异常"
                          description="可重试加载终端或预览面板。"
                        >
                          <Terminal />
                        </RecoverableRenderErrorBoundary>
                      </Suspense>
                    </TerminalWorkbenchContainer>
                  </div>
                ) : (
                  <div className="coco-v2-chat-stage">
                    <CocoChatMessagesList
                      projectName={activeContext.projectName}
                      messages={currentMessages}
                      agentMap={agentMap}
                      fallbackAgent={currentAgent}
                      onOpenTerminal={() => handleOpenTerminal(true)}
                      onToggleDiff={handleToggleDiff}
                    />

                    <CocoCodexComposer
                      projectName={activeContext.projectName}
                      branchName={activeContext.branchName}
                      worktreeId={activeWorktreeId ?? undefined}
                      onOpenTerminal={() => handleOpenTerminal(true)}
                      onOpenDiff={handleToggleDiff}
                      onExecuteAgentPrompt={handleExecuteAgentPrompt}
                    />
                  </div>
                )
              ) : null}

              {activeSection === 'team' ? (
                <CocoTeamRoomView
                  onOpenDiff={handleToggleDiff}
                  onOpenTerminal={() => handleOpenTerminal(true)}
                />
              ) : null}

              {activeSection === 'automations' ? <CocoAutomationsView /> : null}

              {activeSection === 'customize' ? <CocoCustomizeView /> : null}

              {activeSection === 'settings' ? (
                <div className="coco-v2-embedded-surface">
                  <Suspense fallback={null}>
                    <Settings />
                  </Suspense>
                </div>
              ) : null}
            </div>

            {showDiffSidebar ? (
              <RecoverableRenderErrorBoundary
                boundaryId="coco-v2.right-sidebar"
                surface="right-sidebar"
                resetKey={layout.rightSidebarTab}
                title="右侧边栏异常"
                description="重试加载 Diff 与文件树侧栏。"
              >
                <RightSidebar />
              </RecoverableRenderErrorBoundary>
            ) : null}
          </div>
        </main>
      </div>

      <CocoCustomAgentDialog />
    </div>
  )
}
