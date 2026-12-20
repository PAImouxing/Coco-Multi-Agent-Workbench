import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopCircuitReason,
  GeminiDesktopSessionAnchor
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import { mapSafetyToCircuitReason } from './coco-gemini-bridge-health'
import { syncPolledInteractiveCards } from './coco-gemini-bridge-wire-normalize'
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
  let lastTrustedAnchor: GeminiDesktopSessionAnchor | null = null
  let sawBusy = false
  let stableIdlePolls = 0
  let terminalEvent: GeminiDesktopBridgeEvent | null = null
  let clearWalOnRelease = true

  const isRunTerminated = (): boolean =>
    run.abortController.signal.aborted ||
    run.discarded ||
    Boolean(run.consentRevoked) ||
    Boolean(run.localStopFrozenReason) ||
    params.isSessionDiscarded(run.sessionId)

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
          terminalEvent = {
            type: 'send_unknown',
            requestId: run.requestId,
            sessionId: run.sessionId,
            message: timeoutMsg
          }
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
          terminalEvent = {
            type: 'send_unknown',
            requestId: run.requestId,
            sessionId: run.sessionId,
            message: errMsg
          }
        }
        break
      }

      if (
        run.discarded ||
        run.consentRevoked ||
        run.localStopFrozenReason ||
        params.isSessionDiscarded(run.sessionId)
      ) {
        break
      }

      if (!poll.ok || poll.minimized || poll.isolated_other_desktop === false) {
        const reason: GeminiDesktopCircuitReason = poll.minimized
          ? 'minimized'
          : poll.isolated_other_desktop === false
            ? 'desktop_not_isolated'
            : 'ui_changed'
        const msg = poll.minimized
          ? '生成期间检测到 Gemini 窗口被最小化，已熔断中止读取（结果未知，照计配额严禁自动重发）。'
          : poll.isolated_other_desktop === false
            ? '生成期间检测到 Gemini 窗口移出后台虚拟桌面，已熔断中止读取（结果未知）。'
            : '生成期间无法访问 Gemini 窗口，已熔断中止读取（结果未知）。'
        await markUnknownSafe(store, run, msg, now(), reason)
        clearWalOnRelease = false
        terminalEvent = {
          type: 'error',
          requestId: run.requestId,
          sessionId: run.sessionId,
          code: reason,
          message: msg,
          trippedCircuit: true
        }
        break
      }

      const fingerprintChanged =
        Boolean(poll.transcript_fingerprint) && poll.transcript_fingerprint !== baselineFingerprint
      const instanceChanged =
        Boolean(poll.process_instance_id) && poll.process_instance_id !== expectedInstanceId
      const busy = Boolean(poll.busy)
      const switchedInSameProcess =
        poll.session_switched === true ||
        (poll.prompt_observed === false && fingerprintChanged && !busy)

      // Verify process/session ownership BEFORE emitting interactive cards so foreign sessions can never leak cards.
      if (instanceChanged || switchedInSameProcess) {
        const reason = instanceChanged
          ? '生成期间检测到 Gemini 桌面端进程已重启，已冻结本会话为只读。'
          : '生成期间检测到桌面 2 已切换对话，无法证明回复归属，已冻结本会话为只读。'
        // Set clearWalOnRelease and terminalEvent BEFORE any disk I/O so disk-full failures
        // during freezeSession can never drop unknown_send_result or prematurely clear WAL.
        clearWalOnRelease = false
        terminalEvent = { type: 'session_frozen', sessionId: run.sessionId, reason }
        try {
          await params.freezeSession(run.sessionId, reason)
        } catch {
          store.setMemoryEmergencyLock('unknown_send_result', reason, run.sessionId, now())
        }
        await markUnknownSafe(store, run, reason, now())
        break
      }

      const makeTrippedError = (
        code: GeminiDesktopCircuitReason,
        message: string
      ): GeminiDesktopBridgeEvent => ({
        type: 'error',
        requestId: run.requestId,
        sessionId: run.sessionId,
        code,
        message,
        trippedCircuit: true
      })

      const safetyReason = poll.safety_state ? mapSafetyToCircuitReason(poll.safety_state) : null
      if (safetyReason) {
        const msg = poll.safety_reason || '检测到验证码、登录墙或限流拦截，已立即熔断（结果未知）。'
        await markUnknownSafe(store, run, msg, now(), safetyReason)
        clearWalOnRelease = false
        terminalEvent = makeTrippedError(safetyReason, msg)
        break
      }

      const synced = syncPolledInteractiveCards(
        poll,
        lastCardKey,
        run.sessionId,
        expectedInstanceId,
        emit
      )
      lastCardKey = synced.nextKey

      if (poll.has_confirm_card) {
        const msg = poll.safety_reason || '检测到权限确认卡，已暂停等待并交由用户人工确认。'
        await markUnknownSafe(store, run, msg, now(), 'confirm_card')
        clearWalOnRelease = false
        terminalEvent = makeTrippedError('confirm_card', msg)
        break
      }

      if (busy) {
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

      if (turnObserved && replyText && replyText !== lastReplyText) {
        lastReplyText = replyText
        emit({
          type: 'reply_chunk',
          requestId: run.requestId,
          sessionId: run.sessionId,
          replyText,
          busy,
          ...(synced.cards.length > 0 ? { interactiveCards: synced.cards } : {})
        })
      }

      if (run.stopRequested && !busy) {
        const stoppedAnchor = run.stoppedAnchor ?? lastTrustedAnchor ?? undefined
        if (stoppedAnchor) {
          await params.updateSessionAnchor(run.sessionId, stoppedAnchor).catch(() => undefined)
        }
        terminalEvent = {
          type: 'stopped',
          requestId: run.requestId,
          sessionId: run.sessionId,
          replyText: run.stoppedReplyText?.trim() || lastReplyText,
          ...(stoppedAnchor ? { anchor: stoppedAnchor } : {})
        }
        break
      }

      if (!busy && turnObserved && (fingerprintChanged || sawBusy) && lastReplyText.length > 0) {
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
            replyText: lastReplyText,
            anchor: updatedAnchor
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
      terminalEvent = {
        type: 'send_unknown',
        requestId: run.requestId,
        sessionId: run.sessionId,
        message: msg
      }
    }
  } finally {
    if (run.localStopFrozenReason) {
      clearWalOnRelease = false
    } else if (
      !terminalEvent &&
      run.consentRevoked &&
      !run.discarded &&
      !params.isSessionDiscarded(run.sessionId)
    ) {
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
        message:
          '桌面端桥接授权已被撤销，已立即停止读取桌面端（若消息已发出请直接前往桌面 2 查看）。'
      }
    } else if (
      !terminalEvent &&
      run.stopRequested &&
      !run.discarded &&
      !params.isSessionDiscarded(run.sessionId)
    ) {
      const stoppedAnchor = run.stoppedAnchor ?? lastTrustedAnchor ?? undefined
      if (stoppedAnchor) {
        await params.updateSessionAnchor(run.sessionId, stoppedAnchor).catch(() => undefined)
      }
      terminalEvent = {
        type: 'stopped',
        requestId: run.requestId,
        sessionId: run.sessionId,
        replyText: run.stoppedReplyText?.trim() || lastReplyText,
        ...(stoppedAnchor ? { anchor: stoppedAnchor } : {})
      }
    }
    await params.releaseRunLock(run.requestId, { clearWal: clearWalOnRelease })
    if (terminalEvent && !run.discarded && !params.isSessionDiscarded(run.sessionId)) {
      emit(terminalEvent)
    }
  }
}
