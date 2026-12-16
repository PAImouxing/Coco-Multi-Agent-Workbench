import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { useCocoVaultResume } from './use-coco-vault-resume'
import { useCallback } from 'react'
import { toast } from 'sonner'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { useAppStore } from '@/store/index'
import {
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { dispatchApiDirectSessionPrompt } from './coco-api-direct-dispatch'
import {
  buildGeminiCliSetupCommand,
  normalizeValidHttpUrl,
  buildStructuredLaunchOptions,
  launchStructuredChatForCoco,
  resolveTuiAgentForCocoEntry
} from './coco-native-chat-launcher'
import { dispatchActiveSessionPtyInput, dispatchRawPtyCommandWhenReady } from './coco-pty-dispatch'
import { resolveCocoPromptDispatchMode } from './coco-agent-capability-routing'
import { getCachedAgentModelCatalog } from '@/components/team-preset/useTeamAgentModelCatalog'
import { resolveCocoComposerCapabilities } from './coco-composer-capabilities'
import { resolveEffectiveSessionModelId } from './coco-send-model-guard'

export { resolveCocoPromptDispatchMode }

export function useCocoShellExecution(params: {
  activeSession: CocoRecentSession | null
  currentAgent: CocoAgentEntry | null
  matchedRawVault: AiVaultSession | null
}) {
  const { activeSession, currentAgent } = params
  const activeDrawer = useCocoCodexShellStore((s) => s.activeDrawer)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)

  const rightSidebarOpen = useAppStore((s) => s.rightSidebarOpen)
  const setRightSidebarOpen = useAppStore((s) => s.setRightSidebarOpen)
  const setRightSidebarTab = useAppStore((s) => s.setRightSidebarTab)
  const createTab = useAppStore((s) => s.createTab)
  const createBrowserTab = useAppStore((s) => s.createBrowserTab)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const openModal = useAppStore((s) => s.openModal)

  const promptAddRepo = useCallback(
    (actionLabel: string): void => {
      toast.info(`请先添加一个本地项目文件夹后再${actionLabel}`)
      openModal('add-repo')
    },
    [openModal]
  )

  const resolveEffectiveWorktreeId = useCallback((): string | null => {
    const appState = useAppStore.getState()
    if (appState.activeWorktreeId) {
      return appState.activeWorktreeId
    }
    for (const repo of appState.repos) {
      const first = (selectWorktreesByRepo(appState)[repo.id] ?? [])[0]
      if (first) {
        appState.setActiveWorktree(first.id)
        return first.id
      }
    }
    return null
  }, [])

  const returnToChatOrWelcome = useCallback((): void => {
    const appState = useAppStore.getState()
    if (activeSession?.nativeTabId && appState.getTab(activeSession.nativeTabId)) {
      appState.activateTab(activeSession.nativeTabId, { worktreeId: activeSession.worktreeId })
    }
    setActiveDrawer(null)
  }, [activeSession, setActiveDrawer])

  const handleToggleDiff = useCallback((): void => {
    if (rightSidebarOpen && activeDrawer === 'diff') {
      setRightSidebarOpen(false)
      returnToChatOrWelcome()
      return
    }
    const wtId = resolveEffectiveWorktreeId()
    if (!wtId) {
      promptAddRepo('查看代码 Diff')
      return
    }
    setRightSidebarTab('source-control')
    setRightSidebarOpen(true)
    setActiveDrawer('diff')
  }, [
    rightSidebarOpen,
    activeDrawer,
    setRightSidebarOpen,
    returnToChatOrWelcome,
    resolveEffectiveWorktreeId,
    promptAddRepo,
    setRightSidebarTab,
    setActiveDrawer
  ])

  const handleOpenTerminal = useCallback(
    (forceOpen = false): void => {
      if (!forceOpen && activeDrawer === 'terminal') {
        returnToChatOrWelcome()
        return
      }
      const wtId = resolveEffectiveWorktreeId()
      if (!wtId) {
        promptAddRepo('打开终端')
        return
      }
      setActiveView('terminal')
      const existingTabs = useAppStore.getState().tabsByWorktree[wtId] ?? []
      const tab = existingTabs[0] ?? createTab(wtId)
      useAppStore.getState().setActiveTab(tab.id)
      setActiveSection('chat')
      setActiveDrawer('terminal')
    },
    [
      activeDrawer,
      returnToChatOrWelcome,
      resolveEffectiveWorktreeId,
      promptAddRepo,
      setActiveView,
      createTab,
      setActiveSection,
      setActiveDrawer
    ]
  )

  const handleOpenPreview = useCallback(
    (targetUrl?: string, forceOpen = false): void => {
      if (!forceOpen && activeDrawer === 'preview') {
        returnToChatOrWelcome()
        return
      }
      const url =
        targetUrl ||
        (currentAgent?.kind === 'web'
          ? currentAgent.commandOrUrl || 'https://gemini.google.com'
          : 'http://localhost:5173')
      const wtId = resolveEffectiveWorktreeId()
      if (!wtId) {
        promptAddRepo('打开内置预览')
        return
      }
      setActiveView('terminal')
      const existingBrowsers = useAppStore.getState().browserTabsByWorktree[wtId] ?? []
      if (targetUrl || currentAgent?.kind === 'web' || existingBrowsers.length === 0) {
        const safeUrl = normalizeValidHttpUrl(url)
        if (!safeUrl) {
          toast.error('网页地址无效')
          return
        }
        createBrowserTab(wtId, safeUrl)
      }
      setActiveSection('chat')
      setActiveDrawer('preview')
    },
    [
      activeDrawer,
      returnToChatOrWelcome,
      resolveEffectiveWorktreeId,
      promptAddRepo,
      setActiveView,
      currentAgent,
      createBrowserTab,
      setActiveSection,
      setActiveDrawer
    ]
  )

  const handleExecuteAgentPrompt = useCallback(
    (agent: CocoAgentEntry, prompt: string, session: CocoRecentSession | null): void => {
      const dispatchMode = resolveCocoPromptDispatchMode(agent)
      if (dispatchMode === 'web') {
        handleOpenPreview(agent.commandOrUrl || 'https://gemini.google.com', true)
        return
      }
      if (dispatchMode === 'api-direct') {
        dispatchApiDirectSessionPrompt(agent, prompt, session, () => setActiveDrawer(null))
        return
      }
      const wtId = resolveEffectiveWorktreeId()
      if (!wtId) {
        promptAddRepo('开始对话')
        return
      }
      const shellState = useCocoCodexShellStore.getState()
      if (
        !session ||
        shellState.activeSessionId !== session.id ||
        shellState.activeAgentId !== agent.id ||
        session.agentId !== agent.id ||
        session.worktreeId !== wtId
      ) {
        return
      }
      const tuiAgent = resolveTuiAgentForCocoEntry(agent)
      if (dispatchMode === 'structured-chat' && tuiAgent) {
        setActiveView('terminal')
        const selectedModelId = resolveEffectiveSessionModelId({
          agentId: agent.id,
          activeSession: session,
          selectedModelByAgent: shellState.selectedModelByAgent
        })
        const capabilities = resolveCocoComposerCapabilities({
          tuiAgent,
          selectedModelId,
          catalog: getCachedAgentModelCatalog(tuiAgent, wtId)
        })
        const launchOptions = buildStructuredLaunchOptions({
          modelId: selectedModelId,
          thinkingLevel: shellState.thinkingLevel,
          permissionMode: shellState.permissionMode,
          fastMode: shellState.fastModeByAgent[agent.id] === true,
          capabilities
        })
        launchStructuredChatForCoco({
          tuiAgent,
          worktreeId: wtId,
          prompt,
          launchOptions,
          callbacks: {
            onBindNativeTab: (tabId) => {
              if (session) {
                useCocoCodexShellStore.getState().bindSessionNativeTab(session.id, tabId)
              }
            },
            onOpenNativeSurface: () => setActiveDrawer(null),
            onFallbackTerminal: (reason) => {
              // 受支持的原生结构化代理禁止静默退回 PowerShell 敲无头命令
              setActiveDrawer(null)
              toast.error(
                reason || `${agent.name} 原生对话暂未就绪，请检查 CLI 安装、登录态或网络代理后重试`
              )
            }
          }
        })
        return
      }
      setActiveView('terminal')
      const existingTabs = useAppStore.getState().tabsByWorktree[wtId] ?? []
      const boundTab = session?.ptyTabId
        ? existingTabs.find((t) => t.id === session.ptyTabId)
        : undefined
      const tab = boundTab ?? createTab(wtId)
      if (!boundTab && session) {
        shellState.bindSessionPtyTab(session.id, tab.id)
      }
      useAppStore.getState().setActiveTab(tab.id)
      dispatchActiveSessionPtyInput({
        worktreeId: wtId,
        tabId: tab.id,
        agent,
        prompt,
        session,
        alreadyStarted: Boolean(boundTab && session?.ptyStarted)
      })
      setActiveDrawer('terminal')
    },
    [
      handleOpenPreview,
      resolveEffectiveWorktreeId,
      promptAddRepo,
      setActiveView,
      createTab,
      setActiveDrawer
    ]
  )

  const handleSetupGeminiCli = useCallback((): void => {
    const wtId = resolveEffectiveWorktreeId()
    if (!wtId) {
      promptAddRepo('一键安装并登录 Gemini CLI')
      return
    }
    setActiveView('terminal')
    const tab = createTab(wtId)
    useAppStore.getState().setActiveTab(tab.id)
    dispatchRawPtyCommandWhenReady({
      worktreeId: wtId,
      tabId: tab.id,
      command: buildGeminiCliSetupCommand()
    })
    setActiveDrawer('terminal')
  }, [createTab, promptAddRepo, resolveEffectiveWorktreeId, setActiveDrawer, setActiveView])

  const { resumingVault, handleResumeVaultChat } = useCocoVaultResume(
    params,
    resolveEffectiveWorktreeId,
    promptAddRepo
  )
  const handleOpenGeminiWeb = useCallback(
    () => handleOpenPreview('https://gemini.google.com', true),
    [handleOpenPreview]
  )
  return {
    resumingVault,
    returnToChatOrWelcome,
    handleToggleDiff,
    handleOpenTerminal,
    handleOpenPreview,
    handleExecuteAgentPrompt,
    handleSetupGeminiCli,
    handleOpenGeminiWeb,
    handleResumeVaultChat
  }
}
