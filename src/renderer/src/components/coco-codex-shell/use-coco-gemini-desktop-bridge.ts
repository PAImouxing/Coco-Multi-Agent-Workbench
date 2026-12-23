import { useEffect, useRef, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import {
  GEMINI_DESKTOP_FIXED_MODEL_LABEL,
  acceptGeminiDesktopBridgeConsent,
  discardGeminiDesktopBridgeSession,
  ensureGeminiDesktopBridgeListener,
  handleGeminiDesktopBridgeEvent,
  hydrateGeminiOfficialUsage,
  isAnyGeminiDesktopBridgeStreaming,
  openGeminiOfficialUsagePopover,
  refreshGeminiDesktopBridgeStatus,
  refreshGeminiOfficialUsage,
  revokeGeminiDesktopBridgeConsent,
  runGeminiDesktopBridgeHealthCheck,
  sendGeminiDesktopBridgePrompt,
  stopGeminiDesktopBridgeGeneration,
  teardownGeminiDesktopBridgeListener,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-client'
import {
  clickGeminiDesktopCardAction,
  openOfficialGeminiDesktopApp,
  refreshGeminiDesktopControls,
  selectGeminiDesktopModel,
  setGeminiDesktopMode,
  toggleGeminiDesktopDeepResearch
} from './coco-gemini-desktop-controls-client'

export {
  GEMINI_DESKTOP_FIXED_MODEL_LABEL,
  acceptGeminiDesktopBridgeConsent,
  clickGeminiDesktopCardAction,
  discardGeminiDesktopBridgeSession,
  ensureGeminiDesktopBridgeListener,
  handleGeminiDesktopBridgeEvent,
  hydrateGeminiOfficialUsage,
  isAnyGeminiDesktopBridgeStreaming,
  openGeminiOfficialUsagePopover,
  openOfficialGeminiDesktopApp,
  refreshGeminiDesktopBridgeStatus,
  refreshGeminiDesktopControls,
  refreshGeminiOfficialUsage,
  revokeGeminiDesktopBridgeConsent,
  runGeminiDesktopBridgeHealthCheck,
  selectGeminiDesktopModel,
  sendGeminiDesktopBridgePrompt,
  setGeminiDesktopMode,
  stopGeminiDesktopBridgeGeneration,
  toggleGeminiDesktopDeepResearch,
  useCocoGeminiDesktopBridgeStore
}

export function useGeminiDesktopBridgeLifecycle(): void {
  useEffect(() => {
    ensureGeminiDesktopBridgeListener()
    return teardownGeminiDesktopBridgeListener
  }, [])
}

export function useCocoGeminiDesktopBridge(params: {
  enabled: boolean
  activeSessionId: string | null
}) {
  const { enabled, activeSessionId } = params
  const status = useCocoGeminiDesktopBridgeStore((s) => s.status)
  const officialUsage = useCocoGeminiDesktopBridgeStore((s) => s.officialUsage)
  const checkingHealth = useCocoGeminiDesktopBridgeStore((s) => s.checkingHealth)
  const controls = useCocoGeminiDesktopBridgeStore((s) => s.controls)
  const loadingControls = useCocoGeminiDesktopBridgeStore((s) => s.loadingControls)
  const interactiveCardsBySession = useCocoGeminiDesktopBridgeStore(
    (s) => s.interactiveCardsBySession
  )
  const interactiveCardProcessBySession = useCocoGeminiDesktopBridgeStore(
    (s) => s.interactiveCardProcessBySession
  )
  const controlsProcessId = useCocoGeminiDesktopBridgeStore((s) => s.controlsProcessId)
  const activeStreamBySession = useCocoGeminiDesktopBridgeStore((s) => s.activeStreamBySession)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const autoControlsFetchedInstanceRef = useRef<string | null>(null)

  useEffect(() => {
    // Keep the bridge IPC listener alive across top-level view switches (e.g. Health Center)
    // so terminal `completed`/`stopped`/`send_unknown` events are never dropped while unmounted.
    ensureGeminiDesktopBridgeListener()
  }, [])

  useEffect(() => {
    if (!enabled) {
      autoControlsFetchedInstanceRef.current = null
      return
    }
    void refreshGeminiDesktopBridgeStatus()
    void hydrateGeminiOfficialUsage()
  }, [enabled])

  useEffect(() => {
    const healthPid = status?.lastHealth?.processInstanceId?.trim() || ''
    const fetchKey = healthPid || '__default__'
    if (!enabled || autoControlsFetchedInstanceRef.current === fetchKey || loadingControls) {
      return
    }
    const controlsMatchInstance =
      Boolean(controls && controls.models.length > 0) &&
      (!healthPid || controls?.processInstanceId?.trim() === healthPid)
    if (controlsMatchInstance) {
      autoControlsFetchedInstanceRef.current = fetchKey
      return
    }
    if (status?.consent.accepted) {
      autoControlsFetchedInstanceRef.current = fetchKey
      void refreshGeminiDesktopControls(healthPid || undefined)
    }
  }, [
    enabled,
    status?.consent.accepted,
    status?.lastHealth?.processInstanceId,
    controls,
    loadingControls
  ])

  const activeBridgeStream = activeSessionId
    ? (activeStreamBySession[activeSessionId] ?? null)
    : null
  const nextAvailableAt = status?.quota.nextAvailableAt
  const isInFlight = Boolean(status?.quota.inFlight || activeBridgeStream)
  const cooldownRemainingMs =
    typeof nextAvailableAt === 'number' && nextAvailableAt > nowMs
      ? nextAvailableAt - nowMs
      : (status?.quota.cooldownRemainingMs ?? 0)
  const needsLiveTick = enabled && (isInFlight || cooldownRemainingMs > 0)

  useEffect(() => {
    if (!needsLiveTick) {
      return
    }
    return installWindowVisibilityInterval({
      intervalMs: 1000,
      run: () => {
        const current = Date.now()
        setNowMs(current)
        if (nextAvailableAt && current >= nextAvailableAt) {
          void refreshGeminiDesktopBridgeStatus()
        }
      }
    })
  }, [needsLiveTick, nextAvailableAt])

  const pageView = status?.lastHealth?.pageView
  const cardsBlockedByPageView = pageView === 'non_chat_page'
  const hasSessionCardSnapshot = Boolean(
    activeSessionId && interactiveCardsBySession[activeSessionId] !== undefined
  )
  const activeInteractiveCards = cardsBlockedByPageView
    ? []
    : hasSessionCardSnapshot && activeSessionId
      ? interactiveCardsBySession[activeSessionId]
      : (status?.lastHealth?.interactiveCards ?? [])
  const resolvedInteractiveCardProcessId = hasSessionCardSnapshot
    ? activeSessionId
      ? (interactiveCardProcessBySession[activeSessionId] ?? null)
      : null
    : (status?.lastHealth?.processInstanceId ?? null)

  return {
    status,
    officialUsage,
    checkingHealth,
    controls,
    loadingControls,
    controlsProcessId: controlsProcessId ?? status?.lastHealth?.processInstanceId ?? null,
    interactiveCards: activeInteractiveCards,
    interactiveCardProcessId: resolvedInteractiveCardProcessId,
    activeBridgeStream,
    cooldownRemainingSec: Math.max(0, Math.ceil(cooldownRemainingMs / 1000)),
    elapsedSec: activeBridgeStream
      ? Math.max(0, Math.floor((nowMs - activeBridgeStream.startedAt) / 1000))
      : 0,
    refreshStatus: refreshGeminiDesktopBridgeStatus,
    runHealthCheck: runGeminiDesktopBridgeHealthCheck,
    acceptConsent: acceptGeminiDesktopBridgeConsent,
    revokeConsent: revokeGeminiDesktopBridgeConsent,
    stopGeneration: stopGeminiDesktopBridgeGeneration,
    refreshControls: refreshGeminiDesktopControls,
    selectModel: selectGeminiDesktopModel,
    setMode: setGeminiDesktopMode,
    toggleDeepResearch: toggleGeminiDesktopDeepResearch,
    clickCardAction: clickGeminiDesktopCardAction,
    openOfficialApp: openOfficialGeminiDesktopApp
  }
}
