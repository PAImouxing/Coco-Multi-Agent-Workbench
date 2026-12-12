import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import type { AppChromeLayout } from '@/app-shell/chrome/use-app-chrome-layout'
import type { FloatingWorkspacePanelState } from '@/components/floating-terminal/workspace/use-floating-workspace-panel'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { useAppStore } from '@/store/index'
import { CocoCodexRail } from './CocoCodexRail'
import { CocoCodexSidebar } from './CocoCodexSidebar'
import { CocoSidebarResizer } from './CocoSidebarResizer'
import { CocoWindowTitlebar } from './CocoWindowTitlebar'
import { CocoCodexComposer } from './CocoCodexComposer'
import { CocoChatMessagesList } from './CocoChatMessagesList'
import { CocoEmbeddedNativeChat, findStructuredTabById } from './CocoEmbeddedNativeChat'
import { CocoShellTopbar } from './CocoShellTopbar'
import { CocoShellSubView } from './CocoShellSubView'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { CocoCommandPalette } from './CocoCommandPalette'
import { getAllCocoAgents, useCocoCodexShellStore } from './coco-codex-shell-store'
import {
  formatCocoProjectDisplayName,
  hasPersistedActiveAgentId,
  resolveCocoAgentIdFromDefaultTuiAgent
} from './coco-codex-shell-persistence'
import { mapVaultAgentToCocoAgentId } from './coco-codex-quota-helper'
import {
  buildVaultSessionMessages,
  formatVaultSessionDisplayTitle,
  getVaultSessionKey,
  toRawVaultRecentSession
} from './coco-vault-session-actions'
import { useCocoShellExecution } from './use-coco-shell-execution'
import { useCocoCrossModelReview } from './use-coco-cross-model-review'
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
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const sidebarWidth = useCocoCodexShellStore((s) => s.sidebarWidth)
  const toggleSidebarCollapsed = useCocoCodexShellStore((s) => s.toggleSidebarCollapsed)
  const setSidebarWidth = useCocoCodexShellStore((s) => s.setSidebarWidth)
  const createSession = useCocoCodexShellStore((s) => s.createSession)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const [draggingSidebar, setDraggingSidebar] = useState(false)
  const [previewSidebarWidth, setPreviewSidebarWidth] = useState<number | null>(null)
  const effectiveSidebarWidth = previewSidebarWidth ?? sidebarWidth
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
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const activeDrawer = useCocoCodexShellStore((s) => s.activeDrawer)
  const customAgentModalOpen = useCocoCodexShellStore((s) => s.customAgentModalOpen)
  const messagesBySession = useCocoCodexShellStore((s) => s.messagesBySession)
  const setVaultSessions = useCocoCodexShellStore((s) => s.setVaultSessions)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const activeView = useAppStore((s) => s.activeView)
  const closeHealthPage = useAppStore((s) => s.closeHealthPage)
  const defaultTuiAgent = useAppStore((s) => s.settings?.defaultTuiAgent)
  const rightSidebarOpen = useAppStore((s) => s.rightSidebarOpen)
  const unifiedTabsByWorktree = useAppStore((s) => s.unifiedTabsByWorktree)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const onboardingAgentSyncedRef = useRef(hasPersistedActiveAgentId())
  const [embeddedBridge, setEmbeddedBridge] = useState<NativeChatEmbeddedBridge | null>(null)

  const allAgents = useMemo(() => getAllCocoAgents(customAgents), [customAgents])
  const agentMap = useMemo(() => new Map(allAgents.map((a) => [a.id, a])), [allAgents])
  const currentAgent = useMemo(
    () => allAgents.find((a) => a.id === activeAgentId) ?? allAgents[0],
    [allAgents, activeAgentId]
  )
  const matchedRawVault = useMemo(
    () =>
      activeSessionId
        ? (vaultSessions.find((vs) => getVaultSessionKey(vs) === activeSessionId) ?? null)
        : null,
    [activeSessionId, vaultSessions]
  )
  const activeSession = useMemo(() => {
    const persisted = recentSessions.find((s) => s.id === activeSessionId)
    if (persisted) {
      return persisted
    }
    if (!matchedRawVault) {
      return null
    }
    const mappedAgentId = mapVaultAgentToCocoAgentId(matchedRawVault.agent)
    const boundAgent = agentMap.get(mappedAgentId) ?? allAgents[0]
    const label = formatVaultSessionDisplayTitle(matchedRawVault, boundAgent.name)
    return toRawVaultRecentSession(matchedRawVault, mappedAgentId, label)
  }, [recentSessions, activeSessionId, matchedRawVault, agentMap, allAgents])
  const currentMessages = useMemo(() => {
    if (!activeSessionId) {
      return []
    }
    const stored = messagesBySession[activeSessionId]
    if (Array.isArray(stored) && stored.length > 0) {
      return stored
    }
    if (matchedRawVault) {
      return buildVaultSessionMessages(
        matchedRawVault,
        mapVaultAgentToCocoAgentId(matchedRawVault.agent)
      )
    }
    return []
  }, [activeSessionId, messagesBySession, matchedRawVault])

  useEffect(() => {
    let cancelled = false
    const rateLimitTimer = window.setTimeout(() => {
      if (!cancelled) {
        void fetchRateLimits()
      }
    }, 1200)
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
      window.clearTimeout(rateLimitTimer)
    }
  }, [fetchRateLimits, setVaultSessions])

  useEffect(() => {
    if (onboardingAgentSyncedRef.current || !defaultTuiAgent) {
      return
    }
    const availableIds = new Set(allAgents.map((item) => item.id))
    const mapped = resolveCocoAgentIdFromDefaultTuiAgent(defaultTuiAgent, availableIds)
    if (mapped) {
      onboardingAgentSyncedRef.current = true
      if (mapped !== activeAgentId) {
        setActiveAgentId(mapped)
      }
    }
  }, [defaultTuiAgent, allAgents, activeAgentId, setActiveAgentId])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        if (useAppStore.getState().activeView === 'health') {
          useAppStore.getState().closeHealthPage()
        }
        setActiveSection(activeSection === 'settings' ? 'chat' : 'settings')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSection, setActiveSection])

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

  const execution = useCocoShellExecution({ activeSession, currentAgent, matchedRawVault })

  const liveNativeTab = useMemo(
    () => findStructuredTabById(unifiedTabsByWorktree, activeSession?.nativeTabId),
    [unifiedTabsByWorktree, activeSession?.nativeTabId]
  )
  const activeBridge =
    liveNativeTab && embeddedBridge && embeddedBridge.tabId === liveNativeTab.id
      ? embeddedBridge
      : null

  const toggleDrawer = useCocoCodexShellStore((s) => s.toggleDrawer)
  const handleToggleReview = useCallback(() => toggleDrawer('review'), [toggleDrawer])
  const crossReview = useCocoCrossModelReview({
    sessionKey: activeSession?.id || liveNativeTab?.id || activeWorktreeId || 'default',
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
        onToggleSidebar={toggleSidebarCollapsed}
        onNewChat={handleCreateNewChat}
      />
      <div className="coco-v2-body">
        <CocoCodexRail />
        <CocoCodexSidebar widthOverride={effectiveSidebarWidth} />
        {!sidebarCollapsed ? (
          <CocoSidebarResizer
            width={effectiveSidebarWidth}
            onPreviewWidth={setPreviewSidebarWidth}
            onCommitWidth={handleCommitSidebarWidth}
            onDraggingChange={setDraggingSidebar}
          />
        ) : null}
        <div
          className="coco-v2-canvas-frame"
          data-sidebar-collapsed={sidebarCollapsed ? 'true' : 'false'}
        >
          <main className="coco-v2-canvas">
            {!showHealthCenter && !(activeSection === 'team' && activeTeamArea === 'pipeline') ? (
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
                          onOpenTerminal={() => execution.handleOpenTerminal(true)}
                          onToggleDiff={execution.handleToggleDiff}
                        />
                      )}
                      <CocoCodexComposer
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
                    </div>
                  )
                ) : null}

                {!showHealthCenter && activeSection !== 'chat' ? (
                  <CocoShellSubView
                    activeSection={activeSection}
                    activeTeamArea={activeTeamArea}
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
      {customAgentModalOpen ? (
        <Suspense fallback={null}>
          <CocoCustomAgentDialog />
        </Suspense>
      ) : null}
      <CocoCommandPalette />
    </div>
  )
}
