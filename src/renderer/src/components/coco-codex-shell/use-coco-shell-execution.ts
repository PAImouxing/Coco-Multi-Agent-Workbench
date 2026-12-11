import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { useAppStore } from '@/store/index'
import {
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { findLatestStructuredTabInWorktree } from './CocoEmbeddedNativeChat'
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

  const rightSidebarOpen = useAppStore((s) => s.rightSidebarOpen)
  const setRightSidebarOpen = useAppStore((s) => s.setRightSidebarOpen)
  const setRightSidebarTab = useAppStore((s) => s.setRightSidebarTab)
  const createTab = useAppStore((s) => s.createTab)
  const createBrowserTab = useAppStore((s) => s.createBrowserTab)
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
    const appState = useAppStore.getState()
    if (appState.activeWorktreeId) {
      return appState.activeWorktreeId
    }
    for (const repo of appState.repos) {
      const first = (appState.worktreesByRepo[repo.id] ?? [])[0]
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
        (currentAgent.kind === 'web'
          ? currentAgent.commandOrUrl || 'https://gemini.google.com'
          : 'http://localhost:5173')
      const wtId = resolveEffectiveWorktreeId()
      if (!wtId) {
        if (currentAgent.kind === 'web' || Boolean(targetUrl)) {
          void window.api.shell?.openUrl?.(url)
          toast.info('当前未导入本地项目，已为你使用浏览器打开目标网页')
          return
        }
        promptAddRepo('打开内置预览')
        return
      }
      setActiveView('terminal')
      const existingBrowsers = useAppStore.getState().browserTabsByWorktree[wtId] ?? []
      if (targetUrl || existingBrowsers.length === 0) {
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

      const preferredSurface = useAppStore.getState().settings?.agentDefaultSurface
      if (tuiAgent && preferredSurface !== 'terminal') {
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
            onOpenNativeSurface: () => setActiveDrawer(null),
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
      promptAddRepo('恢复历史对话')
      return
    }
    setResumingVault(true)
    setActiveView('terminal')
    void resumeVaultSessionInNativeChat(matchedRawVault, wtId)
      .then((mode) => {
        if (mode === 'structured') {
          const resumedTab = findLatestStructuredTabInWorktree(useAppStore.getState(), wtId)
          if (resumedTab) {
            const shellStore = useCocoCodexShellStore.getState()
            const targetSession =
              shellStore.recentSessions.find((s) => s.id === shellStore.activeSessionId) ??
              shellStore.createSession({
                title: activeSession?.title || matchedRawVault.title || currentAgent.name,
                worktreeId: wtId,
                branch: activeSession?.branch || 'main'
              })
            shellStore.bindSessionNativeTab(targetSession.id, resumedTab.id)
          }
          setActiveDrawer(null)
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
    promptAddRepo,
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
