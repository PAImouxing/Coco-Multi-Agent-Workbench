import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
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
  dispatchCustomCliPtyInput,
  resolveTuiAgentForCocoEntry,
  resumeVaultSessionInNativeChat
} from './coco-native-chat-launcher'
export function useCocoVaultResume(
  params: {
    activeSession: CocoRecentSession | null
    currentAgent: CocoAgentEntry | null
    matchedRawVault: AiVaultSession | null
  },
  resolveEffectiveWorktreeId: () => string | null,
  promptAddRepo: (label: string) => void
) {
  const { activeSession, currentAgent, matchedRawVault } = params
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const createTab = useAppStore((s) => s.createTab)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const [resumingVault, setResumingVault] = useState(false)

  const handleResumeVaultChat = useCallback((): void => {
    if (!matchedRawVault || !currentAgent || resumingVault) {
      return
    }
    const wtId = resolveEffectiveWorktreeId()
    if (!wtId) {
      promptAddRepo('恢复历史对话')
      return
    }
    const original = useCocoCodexShellStore.getState().activeSessionId
    const worktree = Object.values(selectWorktreesByRepo(useAppStore.getState()))
      .flat()
      .find((w) => w.id === wtId)
    const canonical = (path: string) => path.replaceAll('\\', '/').replace(/\/$/, '').toLowerCase()
    if (
      !worktree ||
      !matchedRawVault.cwd ||
      canonical(worktree.path) !== canonical(matchedRawVault.cwd) ||
      currentAgent.id !== activeSession?.agentId
    ) {
      toast.error('请先选择历史会话对应的项目和代理')
      return
    }
    setResumingVault(true)
    setActiveView('terminal')
    void resumeVaultSessionInNativeChat(matchedRawVault, wtId)
      .then((mode) => {
        const current = useCocoCodexShellStore.getState()
        if (
          current.activeSessionId !== original ||
          current.activeAgentId !== currentAgent.id ||
          useAppStore.getState().activeWorktreeId !== wtId
        ) {
          return
        }
        if (mode !== 'terminal-only') {
          const resumedTab =
            mode &&
            useAppStore
              .getState()
              .unifiedTabsByWorktree[wtId]?.find(
                (tab) =>
                  tab.entityId === mode &&
                  tab.contentType === 'agent-session' &&
                  tab.agentSessionAgent === resolveTuiAgentForCocoEntry(currentAgent)
              )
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
            getTabs: () =>
              useAppStore.getState().activeWorktreeId === wtId &&
              useCocoCodexShellStore.getState().activeSessionId === original &&
              useCocoCodexShellStore.getState().activeAgentId === currentAgent.id
                ? (useAppStore.getState().tabsByWorktree[wtId] ?? [])
                : [],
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

  return { resumingVault, handleResumeVaultChat }
}
