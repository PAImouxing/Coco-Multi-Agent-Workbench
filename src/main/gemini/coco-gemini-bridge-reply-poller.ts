import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopSessionAnchor,
  GeminiDesktopUiMode
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import { mapHardSafetyToCircuitReason } from './coco-gemini-bridge-preconditions'
import {
  buildBridgeStoppedEvent,
  detectPollOwnershipLoss,
  detectPollWindowUnavailable,
  evaluateTaskAndApprovalPoll,
  finalizeBridgePollRun,
  handlePollOwnershipLoss,
  makeBridgeSendUnknownEvent,
  makeBridgeTrippedErrorEvent
} from './coco-gemini-bridge-task-poll'
import {
  buildInteractiveCardKey,
  normalizeWireInteractiveCards,
  reconcilePolledInteractiveCards
} from './coco-gemini-bridge-wire-normalize'
import { markUnknownSafe, waitAbortable, type ActiveBridgeRun } from './coco-gemini-bridge-state-io'
import type { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type { GeminiDesktopBridgeTransport } from './coco-gemini-bridge-transport'

export type { ActiveBridgeRun }

export async function runBridgeReplyPollLoop(params: {
  run: ActiveBridgeRun
  expectedInstanceId: string
  baselineFingerprint: string
  expectedPrompt: string
  baselineTail?: string
  expectedUiMode?: GeminiDesktopUiMode
  pollIntervalMs: number
  maxWaitMs: number
  now: () => number
  store: GeminiDesktopBridgeStore
  transport: GeminiDesktopBridgeTransport
  isSessionDiscarded: (sessionId: string) => boolean
  updateSessionAnchor: (sessionId: string, anchor: GeminiDesktopSessionAnchor) => Promise<void>
  freezeSession: (sessionId: string, reason: string) => Promise<void>
  releaseRunLock: (requestId: string, options?: { clearWal?: boolean }) => Promise<void>
  emit: (event: GeminiDesktopBridgeEvent) => void
}): Promise<void> {
  const { run, expectedInstanceId, baselineFingerprint, now, store, transport, emit } = params

  const startedAt = now()
  let lastReplyText = ''
  let lastCardKey = ''
  let lastTaskStateKey = ''
  let lastTrustedAnchor: GeminiDesktopSessionAnchor | null = null
  let sawBusy = false
  let stableIdlePolls = 0
  let terminalEvent: GeminiDesktopBridgeEvent | null = null
  let clearWalOnRelease = true

  const isRunCancelled = (): boolean =>
    run.discarded ||
    Boolean(run.consentRevoked) ||
    Boolean(run.localStopFrozenReason) ||
    params.isSessionDiscarded(run.sessionId)
  const isRunTerminated = (): boolean => run.abortController.signal.aborted || isRunCancelled()

  try {
    while (!isRunTerminated()) {
      await waitAbortable(params.pollIntervalMs, run.abortController.signal)
      if (isRunTerminated()) {
        break
      }

      if (now() - startedAt > params.maxWaitMs) {
        const timeoutMsg = `等待桌面端回复超过 ${Math.round(params.maxWaitMs / 1000)} 秒，已停止等待（结果未知，照计配额且不自动重发）。`
        await markUnknownSafe(store, run, timeoutMsg, now())
        clearWalOnRelease = false
        if (!run.discarded && !params.isSessionDiscarded(run.sessionId)) {
          terminalEvent = makeBridgeSendUnknownEvent(run.requestId, run.sessionId, timeoutMsg)
        }
        break
      }

      let poll
      try {
        poll = await transport.pollReply({
          expectedProcessInstanceId: expectedInstanceId,
          baselineFingerprint,
          expectedPrompt: params.expectedPrompt,
          ...(params.baselineTail ? { baselineTail: params.baselineTail } : {}),
          waitMs: 1000,
          lastReplyLen: lastReplyText.length > 0 ? lastReplyText.length : -1
        })
      } catch (error) {
        const errMsg = `轮询桌面端回复失败（发送结果未知，照计配额严禁自动重发）：${error instanceof Error ? error.message : String(error)}`
        await markUnknownSafe(store, run, errMsg, now(), 'ui_changed')
        clearWalOnRelease = false
        if (!run.discarded && !params.isSessionDiscarded(run.sessionId)) {
          terminalEvent = makeBridgeSendUnknownEvent(run.requestId, run.sessionId, errMsg)
        }
        break
      }

      if (isRunCancelled()) {
        break
      }

      const unavailable = detectPollWindowUnavailable(poll)
      if (unavailable) {
        await markUnknownSafe(store, run, unavailable.message, now(), unavailable.reason)
        clearWalOnRelease = false
        terminalEvent = makeBridgeTrippedErrorEvent(
          run.requestId,
          run.sessionId,
          unavailable.reason,
          unavailable.message
        )
        break
      }

      const busy = Boolean(poll.busy)
      const { fingerprintChanged, reason: ownershipLossReason } = detectPollOwnershipLoss(
        poll,
        expectedInstanceId,
        baselineFingerprint
      )

      // Verify process/session ownership BEFORE emitting interactive cards so foreign sessions can never leak cards.
      if (ownershipLossReason) {
        // Set clearWalOnRelease and terminalEvent BEFORE any disk I/O so disk-full failures
        // during freezeSession can never drop unknown_send_result or prematurely clear WAL.
        clearWalOnRelease = false
        terminalEvent = {
          type: 'session_frozen',
          sessionId: run.sessionId,
          reason: ownershipLossReason
        }
        await handlePollOwnershipLoss({
          store,
          run,
          reason: ownershipLossReason,
          now: now(),
          freezeSession: params.freezeSession
        })
        break
      }

      // Only hard security blocks (captcha/auth_wall/rate_limited) immediately trip the circuit breaker.
      const hardSafetyReason = mapHardSafetyToCircuitReason(poll.safety_state)
      if (hardSafetyReason) {
        const msg = poll.safety_reason || '检测到验证码、登录墙或限流拦截，已立即熔断（结果未知）。'
        await markUnknownSafe(store, run, msg, now(), hardSafetyReason)
        clearWalOnRelease = false
        terminalEvent = makeBridgeTrippedErrorEvent(
          run.requestId,
          run.sessionId,
          hardSafetyReason,
          msg
        )
        break
      }

      // Verify prompt ownership & approval eligibility BEFORE pushing interactive cards.
      const polledCards = normalizeWireInteractiveCards(poll.interactive_cards, poll.safety_state)
      const taskDecision = evaluateTaskAndApprovalPoll({
        poll,
        requestId: run.requestId,
        sessionId: run.sessionId,
        expectedUiMode: params.expectedUiMode,
        cards: polledCards,
        lastCardKey: buildInteractiveCardKey(polledCards),
        lastTaskStateKey,
        lastReplyText,
        lastTrustedAnchor
      })
      const reconciled = reconcilePolledInteractiveCards({
        poll,
        allowPush: taskDecision.kind !== 'trip_confirm_card' && poll.prompt_observed !== false,
        lastKey: lastCardKey,
        sessionId: run.sessionId,
        fallbackInstanceId: expectedInstanceId,
        emit
      })
      lastCardKey = reconciled.nextKey
      const trustedCards = reconciled.cards
      if (taskDecision.kind === 'trip_confirm_card') {
        await markUnknownSafe(store, run, taskDecision.message, now(), 'confirm_card')
        clearWalOnRelease = false
        terminalEvent = makeBridgeTrippedErrorEvent(
          run.requestId,
          run.sessionId,
          'confirm_card',
          taskDecision.message
        )
        break
      }
      if (taskDecision.kind === 'continue_awaiting_approval') {
        // Keep run lock & ownership in Task Mode while waiting for human approval; never auto-approve.
        sawBusy = true
        stableIdlePolls = 0
        lastTaskStateKey = taskDecision.nextTaskStateKey
        if (taskDecision.event) {
          emit(taskDecision.event)
        }
        continue
      }
      if (taskDecision.kind === 'terminal_cancelled' || taskDecision.kind === 'terminal_failed') {
        if (lastTrustedAnchor) {
          await params.updateSessionAnchor(run.sessionId, lastTrustedAnchor).catch(() => undefined)
        }
        terminalEvent = taskDecision.event
        break
      }

      const { isTaskSession, taskStatus, taskProgress, effectivelyBusy } = taskDecision
      if (effectivelyBusy) {
        sawBusy = true
      }

      const turnObserved =
        fingerprintChanged && (poll.prompt_observed === true || poll.prompt_observed === undefined)
      const replyText = typeof poll.reply_text === 'string' ? poll.reply_text : ''

      if (turnObserved && poll.transcript_fingerprint) {
        lastTrustedAnchor = {
          processInstanceId: poll.process_instance_id || expectedInstanceId,
          transcriptFingerprint: poll.transcript_fingerprint,
          boundAt: now()
        }
      }

      const taskStateKey = isTaskSession ? `${taskStatus}:${taskProgress}` : ''
      if (
        (turnObserved && replyText && replyText !== lastReplyText) ||
        (isTaskSession && taskStatus === 'running' && taskStateKey !== lastTaskStateKey)
      ) {
        if (turnObserved && replyText) {
          lastReplyText = replyText
        }
        lastTaskStateKey = taskStateKey
        emit({
          type: 'reply_chunk',
          requestId: run.requestId,
          sessionId: run.sessionId,
          replyText: lastReplyText,
          busy: effectivelyBusy,
          ...(isTaskSession && taskStatus !== 'none' ? { taskStatus } : {}),
          ...(taskProgress ? { taskProgress } : {}),
          ...(trustedCards.length > 0 ? { interactiveCards: trustedCards } : {})
        })
      }

      if (run.stopRequested && !busy) {
        const stoppedAnchor = run.stoppedAnchor ?? lastTrustedAnchor ?? undefined
        if (stoppedAnchor) {
          await params.updateSessionAnchor(run.sessionId, stoppedAnchor).catch(() => undefined)
        }
        terminalEvent = buildBridgeStoppedEvent({
          requestId: run.requestId,
          sessionId: run.sessionId,
          replyText: run.stoppedReplyText?.trim() || lastReplyText,
          anchor: stoppedAnchor,
          isTaskSession
        })
        break
      }

      const taskReadyToComplete = !isTaskSession || taskStatus !== 'running'
      const hasCompletionContent =
        lastReplyText.length > 0 || (isTaskSession && taskStatus === 'completed')
      if (
        !effectivelyBusy &&
        taskReadyToComplete &&
        turnObserved &&
        (fingerprintChanged || sawBusy) &&
        hasCompletionContent
      ) {
        stableIdlePolls += 1
        if (stableIdlePolls >= 2) {
          const updatedAnchor: GeminiDesktopSessionAnchor = {
            processInstanceId: poll.process_instance_id || expectedInstanceId,
            transcriptFingerprint: poll.transcript_fingerprint || baselineFingerprint,
            boundAt: now()
          }
          await params.updateSessionAnchor(run.sessionId, updatedAnchor).catch(() => undefined)
          terminalEvent = {
            type: 'completed',
            requestId: run.requestId,
            sessionId: run.sessionId,
            replyText: lastReplyText || replyText,
            anchor: updatedAnchor,
            ...(isTaskSession ? { taskStatus: 'completed' } : {})
          }
          break
        }
      } else {
        stableIdlePolls = 0
      }
    }
  } catch (error) {
    const msg = `回复轮询发生未预期异常（结果未知，照计配额严禁自动重发）：${error instanceof Error ? error.message : String(error)}`
    clearWalOnRelease = false
    await markUnknownSafe(store, run, msg, now())
    if (!terminalEvent && !run.discarded && !params.isSessionDiscarded(run.sessionId)) {
      terminalEvent = makeBridgeSendUnknownEvent(run.requestId, run.sessionId, msg)
    }
  } finally {
    await finalizeBridgePollRun({
      run,
      terminalEvent,
      clearWalOnRelease,
      lastReplyText,
      lastTrustedAnchor,
      isSessionDiscarded: params.isSessionDiscarded,
      updateSessionAnchor: params.updateSessionAnchor,
      freezeSession: params.freezeSession,
      releaseRunLock: params.releaseRunLock,
      emit
    })
  }
}
