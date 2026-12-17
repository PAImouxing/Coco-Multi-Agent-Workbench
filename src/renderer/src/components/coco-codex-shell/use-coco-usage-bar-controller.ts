import { useEffect, useRef, useState } from 'react'
import { runWithFinally } from '@/lib/run-with-finally'
import { useAppStore } from '@/store/index'
import type { ProviderRateLimits } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { normalizeUsagePercentageDisplay } from '../../../../shared/agent-usage/display/usage-percentage-display'
import { normalizeStatusBarUsageMode } from '../../../../shared/status-bar/status-bar-usage-mode'
import { isStatusBarItemAvailable } from '../status-bar/composition/status-bar-agent-gating'
import {
  getVisibleUsageProvider,
  isAnyUsageProviderFetching
} from '../status-bar/composition/status-bar-provider-visibility'
import { useStatusBarMenuFocusHandoff } from '../status-bar/usage/ProviderDetailsMenu'
import {
  getUsageOwnerHostScope,
  useOwnerUsageRateLimits
} from '../status-bar/usage/use-owner-usage-rate-limits'
import { isOwnerNotSetUpPlaceholder } from '../status-bar/usage/owner-usage-rate-limits'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

export function useCocoUsageBarController() {
  const localRateLimits = useAppStore((s) => s.rateLimits)
  // Why: with a remote account owner the agents run there, so its usage is the one to show.
  const ownerUsage = useOwnerUsageRateLimits(localRateLimits)
  const { rateLimits, remoteOwner, refreshRemote } = ownerUsage
  const remoteOwned = remoteOwner !== null
  const settings = useAppStore((s) => s.settings)
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)
  const localDetectedAgentIds = useAppStore((s) => s.detectedAgentIds)
  // Why: PATH detection describes this viewer, not the remote host whose bars are shown.
  const detectedAgentIds = remoteOwned ? null : localDetectedAgentIds
  const ensureDetectedAgents = useAppStore((s) => s.ensureDetectedAgents)
  const refreshDetectedAgents = useAppStore((s) => s.refreshDetectedAgents)
  const usagePercentageDisplay = normalizeUsagePercentageDisplay(
    useAppStore((s) => s.usagePercentageDisplay)
  )
  const statusBarUsageMode = normalizeStatusBarUsageMode(useAppStore((s) => s.statusBarUsageMode))
  const setStatusBarUsageMode = useAppStore((s) => s.setStatusBarUsageMode)
  const recordFeatureInteraction = useAppStore((s) => s.recordFeatureInteraction)

  const [usageMenuOpen, setUsageMenuOpen] = useState(false)
  const usageMenuFocusHandoff = useStatusBarMenuFocusHandoff()
  const mountedRef = useRef(true)
  const [isRefreshing, setIsRefreshing] = useState(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    void ensureDetectedAgents()
  }, [ensureDetectedAgents])

  const { claude, codex, opencodeGo, kimi, antigravity, minimax, grok, cursor, zcode, muse } =
    rateLimits
  // Use owner-specific durable setup flags; viewer credentials cannot establish remote configuration.
  const usageSettings = {
    ...(remoteOwned ? {} : settings),
    minimaxCookieConfigured: rateLimits.minimaxCookieConfigured,
    minimaxApiKeyConfigured: rateLimits.minimaxApiKeyConfigured,
    opencodeGoApiKeyConfigured: rateLimits.opencodeGoApiKeyConfigured,
    grokAuthConfigured: rateLimits.grokAuthConfigured,
    cursorAuthConfigured: rateLimits.cursorAuthConfigured,
    zcodePlanApiKeyConfigured: rateLimits.zcodePlanApiKeyConfigured
  }

  const visibleClaude = getVisibleUsageProvider('claude', claude, usageSettings)
  const visibleCodex = getVisibleUsageProvider('codex', codex, usageSettings)
  const visibleKimi = getVisibleUsageProvider('kimi', kimi, usageSettings)
  const visibleAntigravity = getVisibleUsageProvider('antigravity', antigravity, usageSettings)
  const visibleMiniMax = getVisibleUsageProvider('minimax', minimax, usageSettings)
  const visibleGrok = getVisibleUsageProvider('grok', grok, usageSettings)
  const visibleCursor = getVisibleUsageProvider('cursor', cursor, usageSettings)
  const visibleZcode = getVisibleUsageProvider('zcode', zcode, usageSettings)
  const visibleMuse = getVisibleUsageProvider('muse', muse, usageSettings)
  const visibleOpencodeGo = getVisibleUsageProvider('opencode-go', opencodeGo, usageSettings)

  // Why: Coco light shell intentionally ignores legacy statusBarVisible/statusBarItems toggles.
  const showCliProvider = (
    id: 'claude' | 'codex' | 'antigravity' | 'kimi' | 'grok' | 'muse',
    visible: ProviderRateLimits | null
  ): boolean => visible !== null && isStatusBarItemAvailable(id, detectedAgentIds)

  const showClaude = showCliProvider('claude', visibleClaude)
  const showCodex = showCliProvider('codex', visibleCodex)
  const showAntigravity = showCliProvider('antigravity', visibleAntigravity)
  // OpenCode Go usage can use web credentials independently of CLI detection.
  const showOpencodeGo = visibleOpencodeGo !== null
  const showKimi = showCliProvider('kimi', visibleKimi)
  // MiniMax supports cookie/API-key usage without an installed CLI.
  const showMiniMax = visibleMiniMax !== null
  const showGrok = showCliProvider('grok', visibleGrok)
  // Cursor IDE sessions can supply usage without cursor-agent on PATH.
  const showCursor = visibleCursor !== null
  // A saved ZCode Coding Plan key establishes usage independently of CLI detection.
  const showZcode =
    visibleZcode !== null &&
    (rateLimits.zcodePlanApiKeyConfigured || isStatusBarItemAvailable('zcode', detectedAgentIds))
  const showMuse = showCliProvider('muse', visibleMuse)

  const rosterProviders = [
    showClaude ? visibleClaude : null,
    showCodex ? visibleCodex : null,
    showAntigravity ? visibleAntigravity : null,
    showOpencodeGo ? visibleOpencodeGo : null,
    showKimi ? visibleKimi : null,
    showMiniMax ? visibleMiniMax : null,
    showGrok ? visibleGrok : null,
    showCursor ? visibleCursor : null,
    showZcode ? visibleZcode : null,
    showMuse ? visibleMuse : null
  ]
    .filter((p): p is ProviderRateLimits => p !== null)
    // Why: the usage row clips from the end, so placeholders give way first.
    .sort((a, b) => Number(isOwnerNotSetUpPlaceholder(a)) - Number(isOwnerNotSetUpPlaceholder(b)))

  const hasVisibleUsageMeters = rosterProviders.length > 0
  const anyFetching = isAnyUsageProviderFetching(rateLimits)
  const hostScope = getUsageOwnerHostScope(remoteOwner)
  const canSignInFromUsageRow = Boolean(hostScope)

  const handleRefresh = async (): Promise<void> => {
    if (isRefreshing || !hostScope) {
      return
    }
    const displayedAccounts = (['claude', 'codex'] as const).filter((provider) =>
      provider === 'claude' ? showClaude : showCodex
    )
    setIsRefreshing(true)
    await runWithFinally(
      () =>
        Promise.all([
          (refreshRemote ?? refreshRateLimits)(displayedAccounts),
          refreshDetectedAgents(undefined, { wakeWslDistro: true, userInitiated: true })
        ]),
      () => {
        if (mountedRef.current) {
          setIsRefreshing(false)
        }
      }
    )
  }

  const handleUsageMenuOpenChange = (nextOpen: boolean): void => {
    if (nextOpen) {
      usageMenuFocusHandoff.reset()
      recordFeatureInteraction('usage-tracking')
    }
    setUsageMenuOpen(nextOpen)
  }

  const handleUsageDetails = (): void => {
    setUsageMenuOpen(false)
    useCocoCodexShellStore.getState().setActiveSection('settings')
  }

  const handleOpenProviderAccounts = (): void => {
    setUsageMenuOpen(false)
    useCocoCodexShellStore.getState().openAddAgentModal('builtin')
  }

  return {
    anyFetching,
    canSignInFromUsageRow,
    detectedAgentIds,
    handleOpenProviderAccounts,
    handleRefresh,
    handleUsageDetails,
    handleUsageMenuOpenChange,
    hasVisibleUsageMeters,
    isRefreshing,
    ownerUsage,
    recordFeatureInteraction,
    remoteOwner,
    rosterProviders,
    setStatusBarUsageMode,
    statusBarUsageMode,
    usageMenuFocusHandoff,
    usageMenuOpen,
    usagePercentageDisplay
  }
}

export type CocoUsageBarController = ReturnType<typeof useCocoUsageBarController>
