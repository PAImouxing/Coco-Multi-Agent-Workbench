import { toast } from 'sonner'
import {
  GEMINI_DESKTOP_BRIDGE_MAX_CHARS,
  type GeminiDesktopHealthReport,
  type GeminiDesktopOfficialUsageRefreshResult,
  type GeminiDesktopOfficialUsageSnapshot,
  type GeminiDesktopStatusSnapshot,
  type GeminiDesktopUiMode
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'
import { useCocoCodexShellStore, type CocoRecentSession } from './coco-codex-shell-store'
import {
  GEMINI_DESKTOP_FIXED_MODEL_LABEL,
  applyBridgeStatusSnapshot,
  clearSessionBridgeStream,
  createBridgeStream,
  discardedBridgeSessions,
  ensureGeminiDesktopBridgeListener,
  handleGeminiDesktopBridgeEvent,
  syncConsentFromMainSnapshot,
  teardownGeminiDesktopBridgeListener,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-events'

export {
  GEMINI_DESKTOP_FIXED_MODEL_LABEL,
  clearSessionBridgeStream,
  ensureGeminiDesktopBridgeListener,
  handleGeminiDesktopBridgeEvent,
  syncConsentFromMainSnapshot,
  teardownGeminiDesktopBridgeListener,
  useCocoGeminiDesktopBridgeStore
}

let bridgeSessionSeq = 0

export async function refreshGeminiDesktopBridgeStatus(): Promise<GeminiDesktopStatusSnapshot | null> {
  const api = window.api?.geminiDesktop
  if (!api?.getStatus) {
    return null
  }
  try {
    return applyBridgeStatusSnapshot(await api.getStatus())
  } catch {
    return null
  }
}

export async function runGeminiDesktopBridgeHealthCheck(options?: {
  clearCircuit?: boolean
}): Promise<GeminiDesktopHealthReport | null> {
  const api = window.api?.geminiDesktop
  if (!api?.runHealthCheck) {
    return null
  }
  useCocoGeminiDesktopBridgeStore.setState({ checkingHealth: true })
  try {
    const report = await api.runHealthCheck(options)
    await refreshGeminiDesktopBridgeStatus()
    return report
  } catch {
    return null
  } finally {
    useCocoGeminiDesktopBridgeStore.setState({ checkingHealth: false })
  }
}

export async function acceptGeminiDesktopBridgeConsent(): Promise<GeminiDesktopStatusSnapshot | null> {
  const api = window.api?.geminiDesktop
  return api?.acceptConsent ? applyBridgeStatusSnapshot(await api.acceptConsent()) : null
}

export async function revokeGeminiDesktopBridgeConsent(): Promise<GeminiDesktopStatusSnapshot | null> {
  const api = window.api?.geminiDesktop
  return api?.revokeConsent ? applyBridgeStatusSnapshot(await api.revokeConsent()) : null
}

export async function hydrateGeminiOfficialUsage(): Promise<GeminiDesktopOfficialUsageSnapshot | null> {
  const api = window.api?.geminiDesktop
  if (!api?.getOfficialUsage) {
    return null
  }
  try {
    const snapshot = (await api.getOfficialUsage()) ?? null
    useCocoGeminiDesktopBridgeStore.setState({ officialUsage: snapshot })
    return snapshot
  } catch {
    return null
  }
}

export async function openGeminiOfficialUsagePopover(): Promise<GeminiDesktopOfficialUsageSnapshot | null> {
  const api = window.api?.geminiDesktop
  if (!api?.openUsagePopover) {
    return null
  }
  ensureGeminiDesktopBridgeListener()
  try {
    const snapshot = (await api.openUsagePopover()) ?? null
    useCocoGeminiDesktopBridgeStore.setState({ officialUsage: snapshot })
    return snapshot
  } catch {
    return null
  }
}

export async function refreshGeminiOfficialUsage(): Promise<GeminiDesktopOfficialUsageRefreshResult | null> {
  const api = window.api?.geminiDesktop
  if (!api?.refreshOfficialUsage) {
    return null
  }
  ensureGeminiDesktopBridgeListener()
  try {
    const res = await api.refreshOfficialUsage()
    if (res && 'snapshot' in res) {
      useCocoGeminiDesktopBridgeStore.setState({ officialUsage: res.snapshot ?? null })
    }
    if (res && !res.ok) {
      if (res.reason === 'cooldown') {
        const sec =
          typeof res.cooldownRemainingMs === 'number' && res.cooldownRemainingMs > 0
            ? Math.ceil(res.cooldownRemainingMs / 1000)
            : 0
        toast.info(
          sec > 0 ? `官方额度刚同步过，请在 ${sec} 秒后再试` : '官方额度刚同步过，请稍后再试'
        )
      } else if (res.reason === 'send_in_flight') {
        toast.info('当前对话正在生成回复，完成后将自动同步官方额度')
      }
    }
    return res
  } catch {
    return null
  }
}

export function isAnyGeminiDesktopBridgeStreaming(): boolean {
  const state = useCocoGeminiDesktopBridgeStore.getState()
  return Boolean(
    state.status?.quota.inFlight || Object.keys(state.activeStreamBySession).length > 0
  )
}

export async function sendGeminiDesktopBridgePrompt(params: {
  session: CocoRecentSession | null
  text: string
  expectedUiMode?: GeminiDesktopUiMode
}): Promise<{ ok: boolean; clearDraft: boolean; sessionId?: string }> {
  const clean = params.text.trim()
  if (!clean) {
    return { ok: false, clearDraft: false }
  }
  if (clean.length > GEMINI_DESKTOP_BRIDGE_MAX_CHARS) {
    toast.error(
      `官方 Gemini 网页端单条文本上限为 ${GEMINI_DESKTOP_BRIDGE_MAX_CHARS} 字符，请精简后再发`
    )
    return { ok: false, clearDraft: false }
  }
  const api = window.api?.geminiDesktop
  if (!api?.sendMessage) {
    toast.error('当前运行环境未挂载官方 Gemini 网页端通道，请重启或重新安装 Coco 后重试')
    return { ok: false, clearDraft: false }
  }
  ensureGeminiDesktopBridgeListener()
  const hadExistingSession = Boolean(params.session)
  const targetAgentId = params.session?.agentId === 'gemini' ? 'gemini' : GEMINI_DESKTOP_AGENT_ID
  const targetSessionId = params.session?.id ?? `session-${Date.now()}-bridge-${++bridgeSessionSeq}`
  discardedBridgeSessions.delete(targetSessionId)

  const bridgeState = useCocoGeminiDesktopBridgeStore.getState()
  const resolvedUiMode: GeminiDesktopUiMode =
    params.expectedUiMode ??
    bridgeState.controls?.uiMode ??
    (bridgeState.status?.lastHealth?.pageView === 'task' ? 'task' : 'chat')

  const rawAnchor = params.session?.geminiDesktopAnchor ?? null
  const rawAnchorProcessId = rawAnchor?.processInstanceId?.trim() ?? ''
  // Why: legacy UIA anchors (including empty processInstanceId) cannot be resumed on the isolated web channel; drop anchor to start a fresh web chat once.
  const isLegacyUiaAnchor = Boolean(rawAnchor && rawAnchorProcessId !== GEMINI_DESKTOP_AGENT_ID)

  const res = await api.sendMessage({
    sessionId: targetSessionId,
    text: clean,
    expectedAnchor: isLegacyUiaAnchor ? null : rawAnchor,
    expectedUiMode: resolvedUiMode
  })
  void refreshGeminiDesktopBridgeStatus()

  const shell = useCocoCodexShellStore.getState()
  const targetRemovedDuringSend =
    discardedBridgeSessions.has(targetSessionId) ||
    (hadExistingSession && !shell.recentSessions.some((item) => item.id === targetSessionId))

  if (targetRemovedDuringSend) {
    if (res.ok) {
      void api.cancelSessionWait(targetSessionId).catch(() => {})
    }
    clearSessionBridgeStream(targetSessionId)
    return { ok: false, clearDraft: res.ok || Boolean(res.unknownSendResult) }
  }

  const recordForTarget = (): CocoRecentSession | null =>
    shell.recordUserMessage(clean, {
      sessionId: targetSessionId,
      agentId: targetAgentId,
      geminiChannel: 'desktop-bridge',
      strictSessionTarget: true,
      expectExistingSession: hadExistingSession,
      activateOnCreate:
        !hadExistingSession &&
        (shell.activeAgentId === GEMINI_DESKTOP_AGENT_ID ||
          (shell.activeAgentId === 'gemini' && shell.geminiChannel === 'desktop-bridge')) &&
        shell.activeSessionId === null
    })

  if (res.ok) {
    const recorded = recordForTarget()
    if (!recorded) {
      void api.cancelSessionWait(targetSessionId).catch(() => {})
      return { ok: false, clearDraft: true }
    }
    const effectiveId = recorded.id
    shell.bindSessionGeminiDesktopAnchor(effectiveId, res.anchor)
    shell.markSessionGeminiDesktopUnknownSend(effectiveId, false)
    if (isLegacyUiaAnchor) {
      toast.info('已升级为 Gemini 网页隔离通道，将为您开启新网页会话继续对话')
    }
    useCocoGeminiDesktopBridgeStore.setState((s) => {
      const nextProc = { ...s.interactiveCardProcessBySession }
      const pid = res.anchor.processInstanceId?.trim()
      if (pid) {
        nextProc[effectiveId] = pid
      }
      return {
        activeStreamBySession: {
          ...s.activeStreamBySession,
          [effectiveId]: createBridgeStream(res.requestId, effectiveId, '')
        },
        requestToSession: { ...s.requestToSession, [res.requestId]: effectiveId },
        interactiveCardProcessBySession: nextProc
      }
    })
    return { ok: true, clearDraft: true, sessionId: effectiveId }
  }

  if (res.sessionFrozen && hadExistingSession) {
    shell.freezeSessionGeminiDesktop(targetSessionId, res.message)
    toast.warning(res.message)
    return { ok: false, clearDraft: false, sessionId: targetSessionId }
  }

  if (res.unknownSendResult) {
    const recorded = recordForTarget()
    const effectiveId = recorded?.id
    if (effectiveId) {
      shell.markSessionGeminiDesktopUnknownSend(effectiveId, true)
      shell.appendAssistantMessage(effectiveId, {
        content: '',
        error: res.message || '发送结果未知（严禁自动重发），请前往官方 Gemini 网页端核实。',
        agentId: targetAgentId,
        model: GEMINI_DESKTOP_FIXED_MODEL_LABEL
      })
    }
    toast.warning(res.message)
    return {
      ok: false,
      clearDraft: !res.preserveDraft,
      ...(effectiveId ? { sessionId: effectiveId } : {})
    }
  }

  toast.error(res.message)
  return { ok: false, clearDraft: !res.preserveDraft }
}

export function stopGeminiDesktopBridgeGeneration(sessionId: string | null | undefined): void {
  if (!sessionId) {
    return
  }
  void window.api?.geminiDesktop?.stopGeneration(sessionId).catch(() => {})
}

/** 删除会话时立即中止本地等待、丢弃迟到回调并通知主进程止损。 */
export function discardGeminiDesktopBridgeSession(sessionId: string): void {
  discardedBridgeSessions.add(sessionId)
  clearSessionBridgeStream(sessionId)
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
  void window.api?.geminiDesktop?.cancelSessionWait(sessionId).catch(() => {})
}
