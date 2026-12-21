import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopCircuitReason,
  GeminiDesktopInteractiveCard,
  GeminiDesktopSessionAnchor,
  GeminiDesktopTaskStatus,
  GeminiDesktopUiMode
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import { normalizeBridgeTaskStatus } from './coco-gemini-bridge-preconditions'
import { markUnknownSafe, type ActiveBridgeRun } from './coco-gemini-bridge-state-io'
import type { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type { BridgePollReplyResult } from './coco-gemini-bridge-transport-types'

export type TaskPollDecision =
  | {
      kind: 'continue_awaiting_approval'
      nextTaskStateKey: string
      event?: GeminiDesktopBridgeEvent
    }
  | { kind: 'trip_confirm_card'; message: string }
  | { kind: 'terminal_cancelled'; event: GeminiDesktopBridgeEvent }
  | { kind: 'terminal_failed'; event: GeminiDesktopBridgeEvent }
  | {
      kind: 'proceed'
      isTaskSession: boolean
      taskStatus: GeminiDesktopTaskStatus
      taskProgress: string
      effectivelyBusy: boolean
    }

export function evaluateTaskAndApprovalPoll(params: {
  poll: BridgePollReplyResult
  requestId: string
  sessionId: string
  expectedUiMode?: GeminiDesktopUiMode
  cards: GeminiDesktopInteractiveCard[]
  lastCardKey: string
  lastTaskStateKey: string
  lastReplyText: string
  lastTrustedAnchor: GeminiDesktopSessionAnchor | null
}): TaskPollDecision {
  const { poll, requestId, sessionId, cards, lastCardKey, lastTaskStateKey, lastReplyText } = params
  const busy = Boolean(poll.busy)
  const replyText = typeof poll.reply_text === 'string' ? poll.reply_text : ''
  const taskStatus = normalizeBridgeTaskStatus(poll.task_status)
  const taskProgress = typeof poll.task_progress === 'string' ? poll.task_progress.trim() : ''
  const isTaskSession =
    params.expectedUiMode === 'task' ||
    poll.ui_mode === 'task' ||
    poll.page_view === 'task' ||
    taskStatus !== 'none'
  const hasApprovalSignal =
    Boolean(poll.has_confirm_card) ||
    poll.safety_state === 'confirm_card' ||
    taskStatus === 'awaiting_approval'

  if (hasApprovalSignal) {
    const canVerifyApprovalOwnership =
      isTaskSession &&
      poll.prompt_observed !== false &&
      (cards.length > 0 || taskStatus === 'awaiting_approval')
    if (!canVerifyApprovalOwnership) {
      return {
        kind: 'trip_confirm_card',
        message: poll.safety_reason || '检测到权限确认卡，已暂停等待并交由用户人工确认。'
      }
    }
    const nextTaskStateKey = `awaiting_approval:${taskProgress}:${lastCardKey}`
    return {
      kind: 'continue_awaiting_approval',
      nextTaskStateKey,
      ...(nextTaskStateKey !== lastTaskStateKey
        ? {
            event: {
              type: 'reply_chunk',
              requestId,
              sessionId,
              replyText: lastReplyText,
              busy: true,
              taskStatus: 'awaiting_approval',
              taskProgress: taskProgress || '等待你在桌面端或镜面卡片中人工确认权限',
              ...(cards.length > 0 ? { interactiveCards: cards } : {})
            }
          }
        : {})
    }
  }

  if (isTaskSession && taskStatus === 'cancelled' && !busy) {
    return {
      kind: 'terminal_cancelled',
      event: {
        type: 'stopped',
        requestId,
        sessionId,
        replyText: lastReplyText || replyText,
        taskStatus: 'cancelled',
        ...(params.lastTrustedAnchor ? { anchor: params.lastTrustedAnchor } : {})
      }
    }
  }

  if (isTaskSession && taskStatus === 'failed' && !busy) {
    return {
      kind: 'terminal_failed',
      event: {
        type: 'error',
        requestId,
        sessionId,
        code: 'task_failed',
        message: taskProgress || 'Gemini 桌面端工作任务执行失败，请在桌面 2 查看详情。'
      }
    }
  }

  return {
    kind: 'proceed',
    isTaskSession,
    taskStatus,
    taskProgress,
    effectivelyBusy: busy || taskStatus === 'running'
  }
}

export function makeBridgeTrippedErrorEvent(
  requestId: string,
  sessionId: string,
  code: GeminiDesktopCircuitReason,
  message: string
): GeminiDesktopBridgeEvent {
  return { type: 'error', requestId, sessionId, code, message, trippedCircuit: true }
}

export function makeBridgeSendUnknownEvent(
  requestId: string,
  sessionId: string,
  message: string
): GeminiDesktopBridgeEvent {
  return { type: 'send_unknown', requestId, sessionId, message }
}

export function detectPollWindowUnavailable(
  poll: BridgePollReplyResult
): { reason: GeminiDesktopCircuitReason; message: string } | null {
  if (poll.ok && !poll.minimized && poll.isolated_other_desktop !== false) {
    return null
  }
  if (poll.minimized) {
    return {
      reason: 'minimized',
      message:
        '生成期间检测到 Gemini 窗口被最小化，已熔断中止读取（结果未知，照计配额严禁自动重发）。'
    }
  }
  if (poll.isolated_other_desktop === false) {
    return {
      reason: 'desktop_not_isolated',
      message: '生成期间检测到 Gemini 窗口移出后台虚拟桌面，已熔断中止读取（结果未知）。'
    }
  }
  return {
    reason: 'ui_changed',
    message: '生成期间无法访问 Gemini 窗口，已熔断中止读取（结果未知）。'
  }
}

export function detectPollOwnershipLoss(
  poll: BridgePollReplyResult,
  expectedInstanceId: string,
  baselineFingerprint: string
): { fingerprintChanged: boolean; reason: string | null } {
  const fingerprintChanged =
    Boolean(poll.transcript_fingerprint) && poll.transcript_fingerprint !== baselineFingerprint
  const instanceChanged =
    Boolean(poll.process_instance_id) && poll.process_instance_id !== expectedInstanceId
  const busy = Boolean(poll.busy)
  const switchedInSameProcess =
    poll.session_switched === true ||
    (poll.prompt_observed === false && fingerprintChanged && !busy)
  if (!instanceChanged && !switchedInSameProcess) {
    return { fingerprintChanged, reason: null }
  }
  return {
    fingerprintChanged,
    reason: instanceChanged
      ? '生成期间检测到 Gemini 桌面端进程已重启，已冻结本会话为只读。'
      : '生成期间检测到桌面 2 已切换对话，无法证明回复归属，已冻结本会话为只读。'
  }
}

export async function handlePollOwnershipLoss(params: {
  store: GeminiDesktopBridgeStore
  run: ActiveBridgeRun
  reason: string
  now: number
  freezeSession: (sessionId: string, reason: string) => Promise<void>
}): Promise<GeminiDesktopBridgeEvent> {
  const { store, run, reason, now } = params
  try {
    await params.freezeSession(run.sessionId, reason)
  } catch {
    store.setMemoryEmergencyLock('unknown_send_result', reason, run.sessionId, now)
  }
  await markUnknownSafe(store, run, reason, now)
  return { type: 'session_frozen', sessionId: run.sessionId, reason }
}

export function buildBridgeStoppedEvent(params: {
  requestId: string
  sessionId: string
  replyText: string
  anchor?: GeminiDesktopSessionAnchor
  isTaskSession?: boolean
}): GeminiDesktopBridgeEvent {
  return {
    type: 'stopped',
    requestId: params.requestId,
    sessionId: params.sessionId,
    replyText: params.replyText,
    ...(params.isTaskSession ? { taskStatus: 'cancelled' } : {}),
    ...(params.anchor ? { anchor: params.anchor } : {})
  }
}

export async function finalizeBridgePollRun(params: {
  run: ActiveBridgeRun
  terminalEvent: GeminiDesktopBridgeEvent | null
  clearWalOnRelease: boolean
  lastReplyText: string
  lastTrustedAnchor: GeminiDesktopSessionAnchor | null
  isSessionDiscarded: (sessionId: string) => boolean
  updateSessionAnchor: (sessionId: string, anchor: GeminiDesktopSessionAnchor) => Promise<void>
  freezeSession: (sessionId: string, reason: string) => Promise<void>
  releaseRunLock: (requestId: string, options?: { clearWal?: boolean }) => Promise<void>
  emit: (event: GeminiDesktopBridgeEvent) => void
}): Promise<void> {
  const { run } = params
  let { terminalEvent, clearWalOnRelease } = params
  const activeSession = !run.discarded && !params.isSessionDiscarded(run.sessionId)
  if (run.localStopFrozenReason) {
    clearWalOnRelease = false
  } else if (!terminalEvent && run.consentRevoked && activeSession) {
    clearWalOnRelease = true
    await params
      .freezeSession(
        run.sessionId,
        '授权撤销时该会话已发出桌面端请求，为防后续串台已冻结本会话为只读，请新建会话。'
      )
      .catch(() => undefined)
    terminalEvent = {
      type: 'error',
      requestId: run.requestId,
      sessionId: run.sessionId,
      code: 'consent_revoked',
      message: '桌面端桥接授权已被撤销，已立即停止读取桌面端（若消息已发出请直接前往桌面 2 查看）。'
    }
  } else if (!terminalEvent && run.stopRequested && activeSession) {
    const stoppedAnchor = run.stoppedAnchor ?? params.lastTrustedAnchor ?? undefined
    if (stoppedAnchor) {
      await params.updateSessionAnchor(run.sessionId, stoppedAnchor).catch(() => undefined)
    }
    terminalEvent = buildBridgeStoppedEvent({
      requestId: run.requestId,
      sessionId: run.sessionId,
      replyText: run.stoppedReplyText?.trim() || params.lastReplyText,
      anchor: stoppedAnchor
    })
  }
  await params.releaseRunLock(run.requestId, { clearWal: clearWalOnRelease })
  if (terminalEvent && activeSession) {
    params.emit(terminalEvent)
  }
}
