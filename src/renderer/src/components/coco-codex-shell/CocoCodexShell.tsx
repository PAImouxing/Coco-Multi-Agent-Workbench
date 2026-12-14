import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import '@/assets/coco-orca-skin.css'
import { useCocoChatSession } from './use-coco-chat-session'
import React, { Suspense, useCallback, useMemo, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import type { AppChromeLayout } from '@/app-shell/chrome/use-app-chrome-layout'
import type { FloatingWorkspacePanelState } from '@/components/floating-terminal/workspace/use-floating-workspace-panel'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { useAppStore } from '@/store/index'
import { CocoCodexRail } from './CocoCodexRail'
import { CocoCodexSidebar } from './CocoCodexSidebar'
import { CocoSidebarResizer } from './CocoSidebarResizer'
import { CocoWindowTitlebar } from './CocoWindowTitlebar'
import { CocoBottomStatusBar } from './CocoBottomStatusBar'
import { resolveTuiAgentForCocoEntry } from './coco-native-chat-launcher'
import { CocoCodexComposer } from './CocoCodexComposer'
import { useFirstRun, CocoFirstRun } from './CocoFirstRun'
import { CocoChatMessagesList } from './CocoChatMessagesList'
import { CocoEmbeddedNativeChat, findStructuredTabById } from './CocoEmbeddedNativeChat'
import { CocoShellTopbar } from './CocoShellTopbar'
import { CocoShellSubView } from './CocoShellSubView'
import { navigateFromTaskCenterReadOnly } from './use-coco-task-center-audit'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { CocoCommandPalette } from './CocoCommandPalette'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { formatCocoProjectDisplayName } from './coco-codex-shell-persistence'
import { useCocoShellExecution } from './use-coco-shell-execution'
import { useCocoCrossModelReview } from './use-coco-cross-model-review'
import { useCocoNavHistory } from './use-coco-nav-history'
import { CocoCrossModelReviewDrawer } from './CocoCrossModelReviewDrawer'

const Terminal = lazy(() => import('@/components/terminal/workbench/Terminal'))
const TerminalWorkbenchContainer = lazy(() =>
  import('@/components/terminal/workbench/TerminalWorkbenchContainer').then((m) => ({
    default: m.TerminalWorkbenchContainer
  }))
)
const RightSidebar = lazy(() => import('@/components/right-sidebar/RightSidebar'))
const CocoCustomAgentDialog = lazy(() =>
  import('./CocoCustomAgentDialog').then((m) => ({ default: m.CocoCustomAgentDialog }))
)
const HealthCenterPage = lazy(() => import('@/components/health-center/HealthCenterPage'))
const NativeOrcaSettings = lazy(() => import('@/components/settings/Settings'))

export function CocoCodexShell(props: {
  layout: AppChromeLayout
  floatingWorkspace: FloatingWorkspacePanelState
}): React.JSX.Element {
  const { layout } = props
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const activeCustomizeTab = useCocoCodexShellStore((s) => s.activeCustomizeTab)
  const activeSettingsTab = useCocoCodexShellStore((s) => s.activeSettingsTab)
  const activeTeamArea = useCocoCodexShellStore((s) => s.activeTeamArea)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveTeamArea = useCocoCodexShellStore((s) => s.setActiveTeamArea)
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const sidebarWidth = useCocoCodexShellStore((s) => s.sidebarWidth)
  const toggleSidebarCollapsed = useCocoCodexShellStore((s) => s.toggleSidebarCollapsed)
  const setSidebarWidth = useCocoCodexShellStore((s) => s.setSidebarWidth)
  const createSession = useCocoCodexShellStore((s) => s.createSession)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const [draggingSidebar, setDraggingSidebar] = useState(false)
  const [previewSidebarWidth, setPreviewSidebarWidth] = useState<number | null>(null)
  const effectiveSidebarWidth = previewSidebarWidth ?? (sidebarWidth === 224 ? 236 : sidebarWidth)
  const nav = useCocoNavHistory({
    activeSection,
    activeTeamArea,
    setActiveSection,
    setActiveTeamArea
  })
  const handleOpenSettings = useCallback(() => {
    const store = useAppStore.getState()
    if (store.activeView === 'health') {
      store.closeHealthPage()
    }
    store.openSettingsPage()
  }, [])
  const handleOpenHealthCenter = useCallback(() => useAppStore.getState().openHealthPage(), [])
  const handleCommitSidebarWidth = useCallback(
    (nextWidth: number) => {
      setSidebarWidth(nextWidth)
      setPreviewSidebarWidth(null)
    },
    [setSidebarWidth]
  )
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const selectedModelByAgent = useCocoCodexShellStore((s) => s.selectedModelByAgent)
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const activeDrawer = useCocoCodexShellStore((s) => s.activeDrawer)
  const customAgentModalOpen = useCocoCodexShellStore((s) => s.customAgentModalOpen)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const activeView = useAppStore((s) => s.activeView)
  const closeHealthPage = useAppStore((s) => s.closeHealthPage)
  const rightSidebarOpen = useAppStore((s) => s.rightSidebarOpen)
  const activeTabs = useAppStore((s) =>
    activeWorktreeId ? s.unifiedTabsByWorktree[activeWorktreeId] : undefined
  )
  const [embeddedBridge, setEmbeddedBridge] = useState<NativeChatEmbeddedBridge | null>(null)

  const { currentAgent, agentMap, matchedRawVault, activeSession, currentMessages } =
    useCocoChatSession()

  const activeContext = useMemo(() => {
    const matchedWt = activeWorktreeId
      ? repos
          .flatMap((r) => (worktreesByRepo[r.id] ?? []).map((wt) => ({ r, wt })))
          .find(({ wt }) => wt.id === activeWorktreeId)
      : undefined
    const projectName = formatCocoProjectDisplayName(
      matchedWt?.r.displayName || repos[0]?.displayName || ''
    )
    return {
      title: activeSession?.title || `${projectName} · ${currentAgent.name}`,
      projectName,
      branchName: activeSession?.branch || matchedWt?.wt.branch || 'main',
      workDir: matchedWt?.wt.path || ''
    }
  }, [activeSession, repos, worktreesByRepo, activeWorktreeId, currentAgent.name])

  const setup = useFirstRun(currentAgent, Boolean(activeContext.workDir))
  const execution = useCocoShellExecution({ activeSession, currentAgent, matchedRawVault })

  const liveNativeTab = useMemo(() => {
    if (
      !activeWorktreeId ||
      activeSession?.worktreeId !== activeWorktreeId ||
      currentAgent.id !== activeSession.agentId ||
      currentAgent.kind === 'web'
    ) {
      return null
    }
    const tab = findStructuredTabById({ [activeWorktreeId]: activeTabs }, activeSession.nativeTabId)
    return tab && tab.agentSessionAgent === resolveTuiAgentForCocoEntry(currentAgent) ? tab : null
  }, [activeSession, activeWorktreeId, currentAgent, activeTabs])
  const activeBridge =
    liveNativeTab &&
    embeddedBridge &&
    embeddedBridge.tabId === liveNativeTab.id &&
    embeddedBridge.sessionId === liveNativeTab.entityId
      ? embeddedBridge
      : null

  const toggleDrawer = useCocoCodexShellStore((s) => s.toggleDrawer)
  const handleToggleReview = useCallback(() => toggleDrawer('review'), [toggleDrawer])
  const crossReview = useCocoCrossModelReview({
    sessionKey: activeSessionId || `new:${activeWorktreeId}:${activeAgentId}`,
    worktreeId: activeWorktreeId ?? undefined,
    workDir: activeContext.workDir,
    authorAgentId: currentAgent.id,
    authorModelName: selectedModelByAgent[currentAgent.id],
    embeddedBridge: activeBridge
  })

  // 仅切到「终端 / 预览」时进入底层工作台；结构化对话直接原位留在 Coco 聊天画布中，绝不跳转
  const showNativeWorkbench =
    activeSection === 'chat' && (activeDrawer === 'terminal' || activeDrawer === 'preview')
  const showDiffSidebar =
    (activeSection === 'chat' || activeSection === 'team') &&
    activeDrawer === 'diff' &&
    rightSidebarOpen &&
    layout.showRightSidebarControls

  const handleCreateNewChat = useCallback(() => {
    if (useAppStore.getState().activeView === 'health') {
      useAppStore.getState().closeHealthPage()
    }
    setActiveSection('chat')
    setActiveDrawer(null)
    createSession({
      title: activeContext.projectName ? `${activeContext.projectName} · 新对话` : '新对话',
      worktreeId: activeWorktreeId ?? undefined,
      branch: activeContext.branchName
    })
  }, [
    activeContext.branchName,
    activeContext.projectName,
    activeWorktreeId,
    createSession,
    setActiveDrawer,
    setActiveSection
  ])

  const showHealthCenter = activeView === 'health'

  // 只要画布仍处于无消息的空白欢迎态（含刚新建但未发消息的空会话），顶栏即保持纯净
  const isWelcomeEmpty =
    !showHealthCenter &&
    activeSection === 'chat' &&
    !showNativeWorkbench &&
    !liveNativeTab &&
    currentMessages.length === 0

  return (
    <div
      className="coco-v2-shell"
      data-coco-codex-shell="v2"
      data-resizing-sidebar={draggingSidebar ? 'true' : 'false'}
    >
      <CocoWindowTitlebar
        sidebarCollapsed={sidebarCollapsed}
        sidebarWidth={effectiveSidebarWidth}
        canGoBack={nav.canGoBack}
        canGoForward={nav.canGoForward}
        onToggleSidebar={toggleSidebarCollapsed}
        onGoBack={nav.handleGoBack}
        onGoForward={nav.handleGoForward}
        onNewChat={handleCreateNewChat}
        onOpenSettings={handleOpenSettings}
        onOpenHealthCenter={handleOpenHealthCenter}
      />
      <div className="coco-v2-body">
        {sidebarCollapsed ? <CocoCodexRail /> : null}
        {activeSection !== 'tasks' ? (
          <>
            <CocoCodexSidebar widthOverride={effectiveSidebarWidth} />
            {!sidebarCollapsed ? (
              <CocoSidebarResizer
                width={effectiveSidebarWidth}
                onPreviewWidth={setPreviewSidebarWidth}
                onCommitWidth={handleCommitSidebarWidth}
                onDraggingChange={setDraggingSidebar}
              />
            ) : null}
          </>
        ) : null}
        <div
          className="coco-v2-canvas-frame"
          data-sidebar-collapsed={sidebarCollapsed || activeSection === 'tasks' ? 'true' : 'false'}
        >
          <main className="coco-v2-canvas">
            {!showHealthCenter &&
            activeSection !== 'tasks' &&
            !(activeSection === 'team' && activeTeamArea === 'pipeline') ? (
              <CocoShellTopbar
                activeSection={activeSection}
                activeCustomizeTab={activeCustomizeTab}
                activeSettingsTab={activeSettingsTab}
                isWelcomeEmpty={isWelcomeEmpty}
                title={activeContext.title}
                branchName={activeContext.branchName}
                hasActiveSession={Boolean(activeSessionId)}
                hasBoundNativeTab={Boolean(activeSession?.nativeTabId)}
                activeDrawer={activeDrawer}
                rightSidebarOpen={rightSidebarOpen}
                reviewChipSummary={crossReview.chipSummary}
                onBackToChat={() => setActiveSection('chat')}
                onReturnToNativeChat={execution.returnToChatOrWelcome}
                onToggleReview={handleToggleReview}
                onToggleDiff={execution.handleToggleDiff}
                onToggleTerminal={() => execution.handleOpenTerminal(false)}
                onTogglePreview={() => execution.handleOpenPreview(undefined, false)}
              />
            ) : null}

            <div className="coco-v2-canvas-body">
              <div className="coco-v2-main-pane">
                {showHealthCenter ? (
                  <Suspense fallback={null}>
                    <HealthCenterPage
                      onOpenTeam={() => {
                        closeHealthPage()
                        setActiveSection('team')
                      }}
                    />
                  </Suspense>
                ) : activeSection === 'chat' ? (
                  showNativeWorkbench ? (
                    <div className="coco-v2-embedded-surface">
                      <Suspense fallback={null}>
                        <TerminalWorkbenchContainer isVisible={true}>
                          <RecoverableRenderErrorBoundary
                            boundaryId="coco-v2.terminal-workbench"
                            surface="terminal-workbench"
                            resetKey={activeDrawer || 'native-chat'}
                            title="工作台面板异常"
                            description="可重试加载原生对话、终端或预览面板。"
                          >
                            <Terminal />
                          </RecoverableRenderErrorBoundary>
                        </TerminalWorkbenchContainer>
                      </Suspense>
                    </div>
                  ) : (
                    <div className="coco-v2-chat-stage">
                      {setup &&
                      isWelcomeEmpty &&
                      (!activeSession || activeSession.agentId === activeAgentId) ? (
                        <CocoFirstRun
                          setup={setup}
                          agent={currentAgent}
                          onWeb={() => execution.handleOpenPreview(undefined, true)}
                        />
                      ) : (
                        <>
                          {liveNativeTab ? (
                            <CocoEmbeddedNativeChat
                              key={liveNativeTab.id}
                              nativeTabId={liveNativeTab.id}
                              onBridgeChange={setEmbeddedBridge}
                              onCrossModelReviewMessage={crossReview.openForMessage}
                              onAssistantTurnCompleted={crossReview.handleAssistantTurnCompleted}
                            />
                          ) : (
                            <CocoChatMessagesList
                              messages={currentMessages}
                              agentMap={agentMap}
                              fallbackAgent={currentAgent}
                              canResumeVaultChat={Boolean(matchedRawVault)}
                              resumingVault={execution.resumingVault}
                              onResumeVaultChat={execution.handleResumeVaultChat}
                              onSetupGeminiCli={execution.handleSetupGeminiCli}
                              onOpenGeminiWeb={execution.handleOpenGeminiWeb}
                            />
                          )}
                          {activeSession &&
                          (activeSession.agentId !== activeAgentId ||
                            activeSession.worktreeId !== (activeWorktreeId ?? undefined)) ? (
                            <div className="coco-v2-msg-actions">
                              <span>当前会话与所选代理或项目不匹配，草稿已保留。</span>
                              <button
                                type="button"
                                className="coco-v2-pill-btn"
                                disabled={!activeSession.worktreeId && Boolean(activeWorktreeId)}
                                onClick={() => {
                                  setActiveAgentId(activeSession.agentId)
                                  if (activeSession.worktreeId) {
                                    useAppStore
                                      .getState()
                                      .setActiveWorktree(activeSession.worktreeId)
                                  }
                                }}
                              >
                                返回原会话
                              </button>
                              <button
                                type="button"
                                className="coco-v2-btn-primary"
                                onClick={handleCreateNewChat}
                              >
                                新建对话
                              </button>
                            </div>
                          ) : (
                            <CocoCodexComposer
                              key={JSON.stringify([
                                activeWorktreeId,
                                activeSessionId,
                                activeAgentId
                              ])}
                              workDir={activeContext.workDir}
                              projectName={activeContext.projectName}
                              branchName={activeContext.branchName}
                              worktreeId={activeWorktreeId ?? undefined}
                              embeddedBridge={activeBridge}
                              onOpenTerminal={() => execution.handleOpenTerminal(true)}
                              onOpenDiff={execution.handleToggleDiff}
                              onOpenPreview={() => execution.handleOpenPreview(undefined, true)}
                              onUserMessageSent={crossReview.handleUserTurnSent}
                              onExecuteAgentPrompt={execution.handleExecuteAgentPrompt}
                            />
                          )}
                        </>
                      )}
                    </div>
                  )
                ) : null}

                {!showHealthCenter && activeSection !== 'chat' ? (
                  <CocoShellSubView
                    activeSection={activeSection}
                    activeTeamArea={activeTeamArea}
                    sidebarCollapsed={sidebarCollapsed}
                    onBackToChat={() => setActiveSection('chat')}
                    onNavigateFromTaskCenter={navigateFromTaskCenterReadOnly}
                    onOpenDiff={execution.handleToggleDiff}
                    onOpenTerminal={() => execution.handleOpenTerminal(true)}
                  />
                ) : null}
              </div>

              {!showHealthCenter && activeSection === 'chat' && activeDrawer === 'review' ? (
                <CocoCrossModelReviewDrawer
                  authorAgentId={currentAgent.id}
                  authorAgentName={currentAgent.name}
                  review={crossReview}
                  onClose={() => setActiveDrawer(null)}
                />
              ) : null}

              {!showHealthCenter && showDiffSidebar ? (
                <RecoverableRenderErrorBoundary
                  boundaryId="coco-v2.right-sidebar"
                  surface="right-sidebar"
                  resetKey={layout.rightSidebarTab}
                  title="右侧边栏异常"
                  description="重试加载 Diff 与文件树侧栏。"
                >
                  <Suspense fallback={null}>
                    <RightSidebar />
                  </Suspense>
                </RecoverableRenderErrorBoundary>
              ) : null}
            </div>
          </main>
        </div>
      </div>
      <CocoBottomStatusBar />
      <Suspense fallback={null}>
        {activeView === 'settings' ? <NativeOrcaSettings /> : null}
        {customAgentModalOpen ? <CocoCustomAgentDialog /> : null}
      </Suspense>
      <CocoCommandPalette />
    </div>
  )
}
