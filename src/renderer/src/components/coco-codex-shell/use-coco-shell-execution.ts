import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { useAppStore } from '@/store/index'
import {
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import {
  buildStructuredLaunchOptions,
  dispatchCustomCliPtyInput,
  launchStructuredChatForCoco,
  resolveTuiAgentForCocoEntry,
  resumeVaultSessionInNativeChat
} from './coco-native-chat-launcher'

export function useCocoShellExecution(params: {
  activeSession: CocoRecentSession | null
  currentAgent: CocoAgentEntry
  matchedRawVault: AiVaultSession | null
}) {
  const { activeSession, currentAgent, matchedRawVault } = params
  const activeDrawer = useCocoCodexShellStore((s) => s.activeDrawer)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const rightSidebarOpen = useAppStore((s) => s.rightSidebarOpen)
  const setRightSidebarOpen = useAppStore((s) => s.setRightSidebarOpen)
  const setRightSidebarTab = useAppStore((s) => s.setRightSidebarTab)
  const createTab = useAppStore((s) => s.createTab)
  const createBrowserTab = useAppStore((s) => s.createBrowserTab)
  const tabsByWorktree = useAppStore((s) => s.tabsByWorktree)
  const browserTabsByWorktree = useAppStore((s) => s.browserTabsByWorktree)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const openModal = useAppStore((s) => s.openModal)

  const [resumingVault, setResumingVault] = useState(false)

  const promptAddRepo = useCallback(
    (actionLabel: string): void => {
      toast.info(`请先添加一个本地项目文件夹后再${actionLabel}`)
      openModal('add-repo')
    },
    [openModal]
  )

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

  const returnToChatOrWelcome = useCallback((): void => {
    const appState = useAppStore.getState()
    if (activeSession?.nativeTabId && appState.getTab(activeSession.nativeTabId)) {
      setActiveView('terminal')
      appState.activateTab(activeSession.nativeTabId, { worktreeId: activeSession.worktreeId })
      setActiveDrawer('native-chat')
      return
    }
    setActiveDrawer(null)
  }, [activeSession, setActiveDrawer, setActiveView])

  const handleToggleDiff = useCallback((): void => {
    if (rightSidebarOpen && activeDrawer === 'diff') {
      setRightSidebarOpen(false)
      returnToChatOrWelcome()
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
      const existingTabs = tabsByWorktree[wtId] ?? []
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
      tabsByWorktree,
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
      const wtId = resolveEffectiveWorktreeId()
      if (!wtId) {
        promptAddRepo('打开内置预览')
        return
      }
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
      setActiveSection('chat')
      setActiveDrawer('preview')
    },
    [
      activeDrawer,
      returnToChatOrWelcome,
      resolveEffectiveWorktreeId,
      promptAddRepo,
      setActiveView,
      browserTabsByWorktree,
      currentAgent,
      createBrowserTab,
      setActiveSection,
      setActiveDrawer
    ]
  )

  const handleExecuteAgentPrompt = useCallback(
    (agent: CocoAgentEntry, prompt: string, session: CocoRecentSession | null): void => {
      if (agent.kind === 'web') {
        handleOpenPreview(agent.commandOrUrl || 'https://gemini.google.com', true)
        return
      }
      const wtId = resolveEffectiveWorktreeId()
      if (!wtId) {
        promptAddRepo('开始对话')
        return
      }
      const shellState = useCocoCodexShellStore.getState()
      const tuiAgent = resolveTuiAgentForCocoEntry(agent)
      const launchCustomPty = (): void => {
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
        dispatchCustomCliPtyInput({
          getTabs: () => useAppStore.getState().tabsByWorktree[wtId] ?? [],
          tabId: tab.id,
          agent,
          prompt,
          alreadyStarted: Boolean(boundTab && session?.ptyStarted),
          onDelivered: () => {
            if (session) {
              useCocoCodexShellStore.getState().markSessionPtyStarted(session.id)
            }
          }
        })
        setActiveDrawer('terminal')
      }

      if (tuiAgent) {
        setActiveView('terminal')
        const launchOptions = buildStructuredLaunchOptions({
          modelId: shellState.selectedModelByAgent[agent.id],
          thinkingLevel: shellState.thinkingLevel,
          permissionMode: shellState.permissionMode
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
            onOpenNativeSurface: () => setActiveDrawer('native-chat'),
            onFallbackTerminal: launchCustomPty
          }
        })
        return
      }
      launchCustomPty()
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

  const handleResumeVaultChat = useCallback((): void => {
    if (!matchedRawVault || resumingVault) {
      return
    }
    const wtId = resolveEffectiveWorktreeId()
    if (!wtId) {
      return
    }
    setResumingVault(true)
    setActiveView('terminal')
    void resumeVaultSessionInNativeChat(matchedRawVault, wtId)
      .then((mode) => {
        if (mode === 'structured') {
          setActiveDrawer('native-chat')
          return
        }
        const tab = createTab(wtId)
        useAppStore.getState().setActiveTab(tab.id)
        if (activeSession?.resumeCommand) {
          dispatchCustomCliPtyInput({
            getTabs: () => useAppStore.getState().tabsByWorktree[wtId] ?? [],
            tabId: tab.id,
            agent: currentAgent,
            prompt: activeSession.resumeCommand,
            alreadyStarted: true
          })
        }
        setActiveDrawer('terminal')
      })
      .finally(() => {
        setResumingVault(false)
      })
  }, [
    matchedRawVault,
    resumingVault,
    resolveEffectiveWorktreeId,
    setActiveView,
    setActiveDrawer,
    createTab,
    activeSession,
    currentAgent
  ])

  return {
    resumingVault,
    returnToChatOrWelcome,
    handleToggleDiff,
    handleOpenTerminal,
    handleOpenPreview,
    handleExecuteAgentPrompt,
    handleResumeVaultChat
  }
}
