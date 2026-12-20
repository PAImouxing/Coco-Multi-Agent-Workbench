import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import '@/assets/coco-orca-skin.css'
import { useCocoChatSession } from './use-coco-chat-session'
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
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
import { useCocoStandbyPrewarm } from './use-coco-standby-prewarm'
import { useFirstRun } from './CocoFirstRun'
import { CocoOnboardingDetectModal } from './CocoOnboardingDetectModal'
import { CocoShellChatStage } from './CocoShellChatStage'
import { CocoShellSidePanels } from './CocoShellSidePanels'
import { findStructuredTabById, preloadNativeChatView } from './CocoEmbeddedNativeChat'
import { CocoShellTopbar } from './CocoShellTopbar'
import { CocoShellSubView } from './CocoShellSubView'
import { navigateFromTaskCenterReadOnly } from './use-coco-task-center-audit'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { CocoCommandPalette } from './CocoCommandPalette'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { openCocoGeneralSettings } from './coco-api-tokens-client'
import { formatCocoProjectDisplayName } from './coco-codex-shell-persistence'
import { useCocoShellExecution } from './use-coco-shell-execution'
import { useCocoApiDirectChat } from './use-coco-api-direct-chat'
import { useCocoCrossModelReview } from './use-coco-cross-model-review'
import { resolveEffectiveSessionModelId } from './coco-send-model-guard'
import { useCocoNavHistory } from './use-coco-nav-history'
import { useGeminiDesktopBridgeLifecycle } from './use-coco-gemini-desktop-bridge'

const Terminal = lazy(() => import('@/components/terminal/workbench/Terminal'))
const TerminalWorkbenchContainer = lazy(() =>
  import('@/components/terminal/workbench/TerminalWorkbenchContainer').then((m) => ({
    default: m.TerminalWorkbenchContainer
  }))
)
const CocoCustomAgentDialog = lazy(() =>
  import('./CocoCustomAgentDialog').then((m) => ({ default: m.CocoCustomAgentDialog }))
)
const HealthCenterPage = lazy(() => import('@/components/health-center/HealthCenterPage'))
const NativeOrcaSettings = lazy(() => import('@/components/settings/Settings'))

const openHealthCenter = (): void => useAppStore.getState().openHealthPage()
const toggleReviewDrawer = (): void => useCocoCodexShellStore.getState().toggleDrawer('review')
const refreshRateLimitsAfterTurn = (): void => void useAppStore.getState().fetchRateLimits()
const openDetectModal = (): void =>
  useCocoCodexShellStore.getState().setOnboardingDetectModalOpen(true)
const openAddApiTokenModal = (): void => {
  const store = useAppStore.getState()
  if (store.activeView === 'health') {
    store.closeHealthPage()
  }
  useCocoCodexShellStore.getState().openAddAgentModal('api')
}

export function CocoCodexShell(props: {
  layout: AppChromeLayout
  floatingWorkspace: FloatingWorkspacePanelState
}): React.JSX.Element {
  const { layout } = props
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const activeCustomizeTab = useCocoCodexShellStore((s) => s.activeCustomizeTab)
  const activeSettingsTab = useCocoCodexShellStore((s) => s.activeSettingsTab)
  const activeTeamArea = useCocoCodexShellStore((s) => s.activeTeamArea)
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const sidebarWidth = useCocoCodexShellStore((s) => s.sidebarWidth)
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const onboardingDetectModalOpen = useCocoCodexShellStore((s) => s.onboardingDetectModalOpen)
  const selectedModelByAgent = useCocoCodexShellStore((s) => s.selectedModelByAgent)
  const permissionMode = useCocoCodexShellStore((s) => s.permissionMode)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const activeDrawer = useCocoCodexShellStore((s) => s.activeDrawer)
  const customAgentModalOpen = useCocoCodexShellStore((s) => s.customAgentModalOpen)
  const shellActions = useCocoCodexShellStore.getState()
  const [draggingSidebar, setDraggingSidebar] = useState(false)
  const [previewSidebarWidth, setPreviewSidebarWidth] = useState<number | null>(null)
  const effectiveSidebarWidth = previewSidebarWidth ?? (sidebarWidth === 224 ? 236 : sidebarWidth)
  const nav = useCocoNavHistory({
    activeSection,
    activeTeamArea,
    setActiveSection: shellActions.setActiveSection,
    setActiveTeamArea: shellActions.setActiveTeamArea
  })
  const handleCommitSidebarWidth = useCallback((nextWidth: number) => {
    useCocoCodexShellStore.getState().setSidebarWidth(nextWidth)
    setPreviewSidebarWidth(null)
  }, [])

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

  useEffect(() => {
    preloadNativeChatView()
  }, [])

  const {
    visibleAgents,
    currentAgent,
    sessionAgent,
    agentMap,
    matchedRawVault,
    activeSession,
    currentMessages
  } = useCocoChatSession()

  const activeContext = useMemo(() => {
    const matchedWt = activeWorktreeId
      ? repos
          .flatMap((r) => (worktreesByRepo[r.id] ?? []).map((wt) => ({ r, wt })))
          .find(({ wt }) => wt.id === activeWorktreeId)
      : undefined
    const hasProject = Boolean(matchedWt || repos[0])
    const projectName = formatCocoProjectDisplayName(
      matchedWt?.r.displayName || repos[0]?.displayName || ''
    )
    const displayAgentName = currentAgent?.name ?? sessionAgent?.name ?? ''
    return {
      hasProject,
      title:
        activeSession?.title ||
        (hasProject && displayAgentName
          ? `${projectName} · ${displayAgentName}`
          : displayAgentName || projectName),
      projectName,
      branchName: activeSession?.branch || matchedWt?.wt.branch || 'main',
      workDir: matchedWt?.wt.path || ''
    }
  }, [
    activeSession,
    repos,
    worktreesByRepo,
    activeWorktreeId,
    currentAgent?.name,
    sessionAgent?.name
  ])

  const setup = useFirstRun(currentAgent, Boolean(activeContext.workDir))
  useGeminiDesktopBridgeLifecycle()
  const execution = useCocoShellExecution({ activeSession, currentAgent, matchedRawVault })
  const { activeApiStream, stopApiDirectChat } = useCocoApiDirectChat(activeSessionId)
  const handleStopApiStream = useCallback(
    () => stopApiDirectChat(activeSessionId),
    [activeSessionId, stopApiDirectChat]
  )

  const liveNativeTab = useMemo(() => {
    if (
      !currentAgent ||
      !activeWorktreeId ||
      activeSession?.worktreeId !== activeWorktreeId ||
      currentAgent.id !== activeSession.agentId ||
      currentAgent.kind !== 'cli'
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

  const crossReview = useCocoCrossModelReview({
    sessionKey: activeSessionId || `new:${activeWorktreeId}:${activeAgentId}`,
    worktreeId: activeWorktreeId ?? undefined,
    workDir: activeContext.workDir,
    authorAgentId: currentAgent?.id ?? '',
    authorModelName: currentAgent
      ? resolveEffectiveSessionModelId({
          agentId: currentAgent.id,
          activeSession,
          selectedModelByAgent,
          liveOptionSnapshot: activeBridge?.optionSnapshot
        })
      : undefined,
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
    const appState = useAppStore.getState()
    if (appState.activeView === 'health') {
      appState.closeHealthPage()
    }
    const actions = useCocoCodexShellStore.getState()
    actions.setActiveSection('chat')
    actions.setActiveDrawer(null)
    if (!currentAgent) {
      if (visibleAgents.length > 0) {
        actions.setActiveAgentId(visibleAgents[0].id)
      } else {
        actions.setOnboardingDetectModalOpen(true)
        toast.info('请先添加至少一个代理后再新建对话')
        return
      }
    }
    const prefix = activeContext.hasProject ? activeContext.projectName : currentAgent?.name
    actions.createSession({
      title: prefix ? `${prefix} · 新对话` : '新对话',
      worktreeId: activeWorktreeId ?? undefined,
      branch: activeContext.branchName
    })
  }, [
    activeContext.branchName,
    activeContext.hasProject,
    activeContext.projectName,
    activeWorktreeId,
    currentAgent,
    visibleAgents
  ])

  const showHealthCenter = activeView === 'health'

  // 只要画布仍处于无消息的空白欢迎态（含刚新建但未发消息的空会话），顶栏即保持纯净
  const isWelcomeEmpty =
    !showHealthCenter &&
    activeSection === 'chat' &&
    !showNativeWorkbench &&
    !liveNativeTab &&
    currentMessages.length === 0 &&
    !activeApiStream

  const standbyTuiAgent =
    currentAgent && currentAgent.kind === 'cli' ? resolveTuiAgentForCocoEntry(currentAgent) : null
  const standbyEligibleOnChat =
    activeSection === 'chat' &&
    !onboardingDetectModalOpen &&
    Boolean(standbyTuiAgent && activeContext.workDir && !setup)
  // Why: warm standby whenever the selected chat has no live backend process yet (welcome screen
  // or reopened history thread) without clearing an in-flight standby the moment send starts.
  const standbyNeedsWarmup =
    !showHealthCenter && !showNativeWorkbench && !liveNativeTab && !activeApiStream
  useCocoStandbyPrewarm({
    enabled: standbyEligibleOnChat && standbyNeedsWarmup,
    clearWhenDisabled: activeSection !== 'team' && !standbyEligibleOnChat,
    agentId: standbyTuiAgent,
    workDir: activeContext.workDir,
    permissionMode: permissionMode === 'auto' ? 'auto' : 'ask'
  })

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
        onToggleSidebar={shellActions.toggleSidebarCollapsed}
        onGoBack={nav.handleGoBack}
        onGoForward={nav.handleGoForward}
        onNewChat={handleCreateNewChat}
        onOpenSettings={openCocoGeneralSettings}
        onOpenHealthCenter={openHealthCenter}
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
                onBackToChat={() => shellActions.setActiveSection('chat')}
                onReturnToNativeChat={execution.returnToChatOrWelcome}
                onToggleReview={toggleReviewDrawer}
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
                        shellActions.setActiveSection('team')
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
                    <CocoShellChatStage
                      activeWorktreeId={activeWorktreeId}
                      activeSessionId={activeSessionId}
                      activeAgentId={activeAgentId}
                      activeSession={activeSession}
                      currentAgent={currentAgent}
                      sessionAgent={sessionAgent}
                      agentMap={agentMap}
                      currentMessages={currentMessages}
                      activeApiStream={activeApiStream}
                      onStopApiStream={handleStopApiStream}
                      matchedRawVault={matchedRawVault}
                      isWelcomeEmpty={isWelcomeEmpty}
                      setup={setup}
                      liveNativeTab={liveNativeTab}
                      activeBridge={activeBridge}
                      activeContext={activeContext}
                      execution={execution}
                      crossReview={crossReview}
                      onBridgeChange={setEmbeddedBridge}
                      onTurnEnded={refreshRateLimitsAfterTurn}
                      onOpenDetectModal={openDetectModal}
                      onOpenApiTokenSettings={openAddApiTokenModal}
                    />
                  )
                ) : null}

                {!showHealthCenter && activeSection !== 'chat' ? (
                  <CocoShellSubView
                    activeSection={activeSection}
                    activeTeamArea={activeTeamArea}
                    sidebarCollapsed={sidebarCollapsed}
                    onBackToChat={() => shellActions.setActiveSection('chat')}
                    onNavigateFromTaskCenter={navigateFromTaskCenterReadOnly}
                    onOpenDiff={execution.handleToggleDiff}
                    onOpenTerminal={() => execution.handleOpenTerminal(true)}
                  />
                ) : null}
              </div>

              <CocoShellSidePanels
                showHealthCenter={showHealthCenter}
                activeSection={activeSection}
                activeDrawer={activeDrawer}
                showDiffSidebar={showDiffSidebar}
                layout={layout}
                currentAgent={currentAgent}
                crossReview={crossReview}
                onCloseDrawer={() => shellActions.setActiveDrawer(null)}
              />
            </div>
          </main>
        </div>
      </div>
      <CocoBottomStatusBar />
      <CocoOnboardingDetectModal />
      <Suspense fallback={null}>
        {activeView === 'settings' ? <NativeOrcaSettings /> : null}
        {customAgentModalOpen ? <CocoCustomAgentDialog /> : null}
      </Suspense>
      <CocoCommandPalette />
    </div>
  )
}
