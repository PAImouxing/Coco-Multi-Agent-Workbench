import React, { Suspense, useEffect, useMemo } from 'react'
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
import { CocoShellTopbar } from './CocoShellTopbar'
import { getAllCocoAgents, useCocoCodexShellStore } from './coco-codex-shell-store'
import { getVaultSessionKey } from './coco-vault-session-actions'
import { useCocoShellExecution } from './use-coco-shell-execution'

const Terminal = lazy(() => import('@/components/terminal/workbench/Terminal'))
const Settings = lazy(() => import('@/components/settings/Settings'))

function formatExecutionHostLabel(hostId: string | null | undefined): string {
  if (!hostId || hostId === 'local') {
    return '此计算机'
  }
  if (hostId.startsWith('wsl')) {
    return 'WSL 环境'
  }
  if (hostId.startsWith('ssh')) {
    return 'SSH 远程主机'
  }
  return hostId
}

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
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const activeDrawer = useCocoCodexShellStore((s) => s.activeDrawer)
  const messagesBySession = useCocoCodexShellStore((s) => s.messagesBySession)
  const setVaultSessions = useCocoCodexShellStore((s) => s.setVaultSessions)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const activeHostId = useAppStore((s) => s.activeWorkspaceExecutionHostId)
  const rightSidebarOpen = useAppStore((s) => s.rightSidebarOpen)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)

  const allAgents = useMemo(() => getAllCocoAgents(customAgents), [customAgents])
  const agentMap = useMemo(() => new Map(allAgents.map((a) => [a.id, a])), [allAgents])
  const currentAgent = useMemo(
    () => allAgents.find((a) => a.id === activeAgentId) ?? allAgents[0],
    [allAgents, activeAgentId]
  )
  const activeSession = useMemo(
    () => recentSessions.find((s) => s.id === activeSessionId) ?? null,
    [recentSessions, activeSessionId]
  )
  const matchedRawVault = useMemo(
    () =>
      activeSession?.vaultSessionId
        ? (vaultSessions.find((vs) => getVaultSessionKey(vs) === activeSession.id) ?? null)
        : null,
    [activeSession, vaultSessions]
  )
  const currentMessages = activeSessionId ? (messagesBySession[activeSessionId] ?? []) : []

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

  const activeContext = useMemo(() => {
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
      title: activeSession?.title || `${projectName} · ${currentAgent.name}`,
      projectName,
      branchName: activeSession?.branch || branchName
    }
  }, [activeSession, repos, worktreesByRepo, activeWorktreeId, currentAgent.name])

  const execution = useCocoShellExecution({ activeSession, currentAgent, matchedRawVault })

  const showNativeWorkbench =
    activeSection === 'chat' &&
    (activeDrawer === 'native-chat' || activeDrawer === 'terminal' || activeDrawer === 'preview')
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
          <CocoShellTopbar
            activeSection={activeSection}
            sidebarCollapsed={sidebarCollapsed}
            title={activeContext.title}
            branchName={activeContext.branchName}
            hasActiveSession={Boolean(activeSessionId)}
            hasBoundNativeTab={Boolean(activeSession?.nativeTabId)}
            activeDrawer={activeDrawer}
            rightSidebarOpen={rightSidebarOpen}
            onBackToChat={() => setActiveSection('chat')}
            onExpandSidebar={toggleSidebarCollapsed}
            onReturnToNativeChat={execution.returnToChatOrWelcome}
            onToggleDiff={execution.handleToggleDiff}
            onToggleTerminal={() => execution.handleOpenTerminal(false)}
            onTogglePreview={() => execution.handleOpenPreview(undefined, false)}
          />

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
                          resetKey={activeDrawer || 'native-chat'}
                          title="工作台面板异常"
                          description="可重试加载原生对话、终端或预览面板。"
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
                      canResumeVaultChat={Boolean(matchedRawVault)}
                      resumingVault={execution.resumingVault}
                      onResumeVaultChat={execution.handleResumeVaultChat}
                      onOpenTerminal={() => execution.handleOpenTerminal(true)}
                      onToggleDiff={execution.handleToggleDiff}
                    />
                    <CocoCodexComposer
                      projectName={activeContext.projectName}
                      branchName={activeContext.branchName}
                      worktreeId={activeWorktreeId ?? undefined}
                      hostLabel={formatExecutionHostLabel(activeHostId)}
                      onOpenSettings={() => setActiveSection('settings')}
                      onOpenTerminal={() => execution.handleOpenTerminal(true)}
                      onOpenDiff={execution.handleToggleDiff}
                      onExecuteAgentPrompt={execution.handleExecuteAgentPrompt}
                    />
                  </div>
                )
              ) : null}

              {activeSection === 'team' ? (
                <CocoTeamRoomView
                  onOpenDiff={execution.handleToggleDiff}
                  onOpenTerminal={() => execution.handleOpenTerminal(true)}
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
