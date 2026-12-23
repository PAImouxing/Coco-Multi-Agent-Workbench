import { create } from 'zustand'
import { toast } from 'sonner'
import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopControlsSnapshot,
  GeminiDesktopInteractiveCard,
  GeminiDesktopOfficialUsageSnapshot,
  GeminiDesktopStatusSnapshot
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'
import type { CocoActiveApiStream } from './coco-api-stream-batcher'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { applyControlsHealthUpdate } from './coco-gemini-desktop-controls-snapshot'

export const GEMINI_DESKTOP_FIXED_MODEL_LABEL = '跟随网页端当前模型'

export type GeminiDesktopBridgeClientState = {
  status: GeminiDesktopStatusSnapshot | null
  officialUsage: GeminiDesktopOfficialUsageSnapshot | null
  checkingHealth: boolean
  controls: GeminiDesktopControlsSnapshot | null
  controlsUpdatedAt: number
  controlsProcessId: string | null
  loadingControls: boolean
  interactiveCardsBySession: Record<string, GeminiDesktopInteractiveCard[]>
  interactiveCardProcessBySession: Record<string, string>
  activeStreamBySession: Record<string, CocoActiveApiStream>
  requestToSession: Record<string, string>
  resetForTests: () => void
}

let unsubscribeBridgeListener: (() => void) | null = null
export const discardedBridgeSessions = new Set<string>()

const INITIAL_BRIDGE_CLIENT_STATE: Omit<GeminiDesktopBridgeClientState, 'resetForTests'> = {
  status: null,
  officialUsage: null,
  checkingHealth: false,
  controls: null,
  controlsUpdatedAt: 0,
  controlsProcessId: null,
  loadingControls: false,
  interactiveCardsBySession: {},
  interactiveCardProcessBySession: {},
  activeStreamBySession: {},
  requestToSession: {}
}

export const useCocoGeminiDesktopBridgeStore = create<GeminiDesktopBridgeClientState>((set) => ({
  ...INITIAL_BRIDGE_CLIENT_STATE,
  resetForTests: () => {
    discardedBridgeSessions.clear()
    unsubscribeBridgeListener?.()
    unsubscribeBridgeListener = null
    set({ ...INITIAL_BRIDGE_CLIENT_STATE })
  }
}))

function resolveBridgeSessionAgentId(sessionId: string): string {
  return (
    useCocoCodexShellStore.getState().recentSessions.find((s) => s.id === sessionId)?.agentId ??
    GEMINI_DESKTOP_AGENT_ID
  )
}

export function createBridgeStream(
  requestId: string,
  sessionId: string,
  text: string
): CocoActiveApiStream {
  return {
    requestId,
    sessionId,
    agentId: resolveBridgeSessionAgentId(sessionId),
    tokenId: 'desktop-bridge:local',
    modelId: GEMINI_DESKTOP_FIXED_MODEL_LABEL,
    text,
    reasoning: '',
    startedAt: Date.now()
  }
}

export function syncConsentFromMainSnapshot(snapshot: GeminiDesktopStatusSnapshot): void {
  const shell = useCocoCodexShellStore.getState()
  const cur = shell.geminiDesktopBridgeConsent
  const next = snapshot.consent
  if (
    cur.accepted !== next.accepted ||
    cur.version !== next.version ||
    cur.acceptedAt !== next.acceptedAt
  ) {
    shell.setGeminiDesktopBridgeConsent({
      accepted: next.accepted,
      version: next.version,
      ...(next.acceptedAt ? { acceptedAt: next.acceptedAt } : {})
    })
  }
}

export function applyBridgeStatusSnapshot(
  snapshot: GeminiDesktopStatusSnapshot
): GeminiDesktopStatusSnapshot {
  useCocoGeminiDesktopBridgeStore.setState((prev) => applyControlsHealthUpdate(prev, snapshot))
  syncConsentFromMainSnapshot(snapshot)
  if (snapshot.frozenSessions) {
    const shell = useCocoCodexShellStore.getState()
    for (const [sid, reason] of Object.entries(snapshot.frozenSessions)) {
      const target = shell.recentSessions.find((s) => s.id === sid)
      if (target && !target.geminiDesktopFrozenReason) {
        shell.freezeSessionGeminiDesktop(sid, reason)
      }
    }
  }
  return snapshot
}

export function clearSessionBridgeStream(
  sessionId: string,
  requestId?: string
): CocoActiveApiStream | null {
  const state = useCocoGeminiDesktopBridgeStore.getState()
  const existing = state.activeStreamBySession[sessionId]
  if (!existing || (requestId && existing.requestId !== requestId)) {
    return null
  }
  const nextStreams = { ...state.activeStreamBySession }
  delete nextStreams[sessionId]
  const nextReqMap = { ...state.requestToSession }
  delete nextReqMap[existing.requestId]
  useCocoGeminiDesktopBridgeStore.setState({
    activeStreamBySession: nextStreams,
    requestToSession: nextReqMap
  })
  return existing
}

function clearSessionInteractiveCards(sessionId: string): void {
  useCocoGeminiDesktopBridgeStore.setState((s) => {
    if (
      !(sessionId in s.interactiveCardsBySession) &&
      !(sessionId in s.interactiveCardProcessBySession)
    ) {
      return s
    }
    const nextCards = { ...s.interactiveCardsBySession }
    delete nextCards[sessionId]
    const nextProc = { ...s.interactiveCardProcessBySession }
    delete nextProc[sessionId]
    return {
      interactiveCardsBySession: nextCards,
      interactiveCardProcessBySession: nextProc
    }
  })
}

export function handleGeminiDesktopBridgeEvent(event: GeminiDesktopBridgeEvent): void {
  if (event.type === 'status_changed') {
    applyBridgeStatusSnapshot(event.snapshot)
    return
  }
  if (event.type === 'official_usage_changed') {
    useCocoGeminiDesktopBridgeStore.setState({ officialUsage: event.snapshot ?? null })
    return
  }

  const bridgeState = useCocoGeminiDesktopBridgeStore.getState()
  const mappedSessionId =
    'requestId' in event && event.requestId
      ? bridgeState.requestToSession[event.requestId]
      : undefined
  const sessionId = mappedSessionId ?? event.sessionId
  const shell = useCocoCodexShellStore.getState()
  if (
    discardedBridgeSessions.has(sessionId) ||
    !shell.recentSessions.some((s) => s.id === sessionId)
  ) {
    clearSessionBridgeStream(sessionId)
    return
  }

  if (event.type === 'interactive_cards') {
    useCocoGeminiDesktopBridgeStore.setState((s) => {
      const nextProc = { ...s.interactiveCardProcessBySession }
      const pid = event.processInstanceId?.trim()
      if (pid) {
        nextProc[sessionId] = pid
      }
      return {
        interactiveCardsBySession: {
          ...s.interactiveCardsBySession,
          [sessionId]: event.cards
        },
        interactiveCardProcessBySession: nextProc
      }
    })
    return
  }

  if (event.type === 'session_frozen') {
    clearSessionBridgeStream(sessionId)
    clearSessionInteractiveCards(sessionId)
    shell.freezeSessionGeminiDesktop(sessionId, event.reason)
    toast.warning('检测到官方网页端已切换对话或重启，本会话已自动冻结为只读')
    return
  }

  if (event.type === 'reply_chunk') {
    useCocoGeminiDesktopBridgeStore.setState((s) => {
      const cur = s.activeStreamBySession[sessionId]
      const next = cur
        ? { ...cur, requestId: event.requestId, text: event.replyText }
        : createBridgeStream(event.requestId, sessionId, event.replyText)
      return {
        activeStreamBySession: { ...s.activeStreamBySession, [sessionId]: next },
        requestToSession: { ...s.requestToSession, [event.requestId]: sessionId },
        ...(Array.isArray(event.interactiveCards)
          ? {
              interactiveCardsBySession: {
                ...s.interactiveCardsBySession,
                [sessionId]: event.interactiveCards
              }
            }
          : {})
      }
    })
    return
  }

  const appendBridgeMsg = (content: string, error?: string): void => {
    shell.appendAssistantMessage(sessionId, {
      content,
      ...(error ? { error } : {}),
      agentId: resolveBridgeSessionAgentId(sessionId),
      model: GEMINI_DESKTOP_FIXED_MODEL_LABEL
    })
  }

  const syncTerminalCards = (pidRaw?: string, cards?: GeminiDesktopInteractiveCard[]): void => {
    useCocoGeminiDesktopBridgeStore.setState((s) => {
      const pid = pidRaw?.trim()
      return {
        interactiveCardProcessBySession: pid
          ? { ...s.interactiveCardProcessBySession, [sessionId]: pid }
          : s.interactiveCardProcessBySession,
        interactiveCardsBySession: Array.isArray(cards)
          ? { ...s.interactiveCardsBySession, [sessionId]: cards }
          : s.interactiveCardsBySession
      }
    })
  }

  if (event.type === 'completed') {
    clearSessionBridgeStream(sessionId, event.requestId)
    syncTerminalCards(event.anchor.processInstanceId, event.interactiveCards)
    shell.bindSessionGeminiDesktopAnchor(sessionId, event.anchor)
    shell.markSessionGeminiDesktopUnknownSend(sessionId, false)
    if (event.replyText.trim()) {
      appendBridgeMsg(event.replyText)
    }
    return
  }

  if (event.type === 'stopped') {
    const settled = clearSessionBridgeStream(sessionId, event.requestId)
    if (event.anchor) {
      shell.bindSessionGeminiDesktopAnchor(sessionId, event.anchor)
    }
    syncTerminalCards(event.anchor?.processInstanceId, event.interactiveCards)
    const finalText = event.replyText.trim() || settled?.text.trim() || ''
    if (finalText) {
      appendBridgeMsg(finalText)
    }
    return
  }

  const pickTerminalReplyText = (eventText?: string, settledText?: string): string => {
    const ev = typeof eventText === 'string' ? eventText.trim() : ''
    const settled = typeof settledText === 'string' ? settledText.trim() : ''
    if (!ev) {
      return settled
    }
    if (!settled) {
      return ev
    }
    return ev.length >= settled.length ? ev : settled
  }

  if (event.type === 'send_unknown') {
    const settled = clearSessionBridgeStream(sessionId, event.requestId)
    clearSessionInteractiveCards(sessionId)
    shell.markSessionGeminiDesktopUnknownSend(sessionId, true)
    appendBridgeMsg(
      pickTerminalReplyText(event.replyText, settled?.text),
      event.message || '发送结果未知（照计配额，严禁自动重发），请前往官方网页端核实。'
    )
    return
  }

  if (event.type === 'error') {
    const settled = clearSessionBridgeStream(sessionId, event.requestId)
    clearSessionInteractiveCards(sessionId)
    appendBridgeMsg(
      pickTerminalReplyText(event.replyText, settled?.text),
      event.message || '网页端桥接回复读取失败。'
    )
  }
}

export function ensureGeminiDesktopBridgeListener(): void {
  if (unsubscribeBridgeListener) {
    return
  }
  const api = window.api?.geminiDesktop
  if (api?.onBridgeEvent) {
    unsubscribeBridgeListener = api.onBridgeEvent(handleGeminiDesktopBridgeEvent)
  }
}

export function teardownGeminiDesktopBridgeListener(): void {
  unsubscribeBridgeListener?.()
  unsubscribeBridgeListener = null
}
