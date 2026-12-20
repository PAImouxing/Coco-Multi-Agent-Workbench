import { useEffect, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import {
  GEMINI_DESKTOP_FIXED_MODEL_LABEL,
  acceptGeminiDesktopBridgeConsent,
  discardGeminiDesktopBridgeSession,
  ensureGeminiDesktopBridgeListener,
  handleGeminiDesktopBridgeEvent,
  isAnyGeminiDesktopBridgeStreaming,
  refreshGeminiDesktopBridgeStatus,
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
  toggleGeminiDesktopDeepResearch
} from './coco-gemini-desktop-controls-client'

export {
  GEMINI_DESKTOP_FIXED_MODEL_LABEL,
  acceptGeminiDesktopBridgeConsent,
  clickGeminiDesktopCardAction,
  discardGeminiDesktopBridgeSession,
  ensureGeminiDesktopBridgeListener,
  handleGeminiDesktopBridgeEvent,
  isAnyGeminiDesktopBridgeStreaming,
  openOfficialGeminiDesktopApp,
  refreshGeminiDesktopBridgeStatus,
  refreshGeminiDesktopControls,
  revokeGeminiDesktopBridgeConsent,
  runGeminiDesktopBridgeHealthCheck,
  selectGeminiDesktopModel,
  sendGeminiDesktopBridgePrompt,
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

  useEffect(() => {
    // Keep the bridge IPC listener alive across top-level view switches (e.g. Health Center)
    // so terminal `completed`/`stopped`/`send_unknown` events are never dropped while unmounted.
    ensureGeminiDesktopBridgeListener()
  }, [])

  useEffect(() => {
    if (enabled) {
      void refreshGeminiDesktopBridgeStatus()
    }
  }, [enabled])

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
  const cardsBlockedByPageView = pageView === 'task' || pageView === 'non_chat_page'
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
    toggleDeepResearch: toggleGeminiDesktopDeepResearch,
    clickCardAction: clickGeminiDesktopCardAction,
    openOfficialApp: openOfficialGeminiDesktopApp
  }
}
