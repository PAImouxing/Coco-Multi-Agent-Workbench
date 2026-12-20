import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopHealthReport,
  GeminiDesktopSendErrorCode,
  GeminiDesktopSendResult,
  GeminiDesktopSessionAnchor
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import { mapSafetyToCircuitReason } from './coco-gemini-bridge-health'
import { computeNormalizedBridgeDigest } from './coco-gemini-bridge-preconditions'
import { runBridgeReplyPollLoop, type ActiveBridgeRun } from './coco-gemini-bridge-reply-poller'
import { mapBridgeErrorCodeToCircuitReason } from './coco-gemini-bridge-state-io'
import type { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type { GeminiDesktopBridgeTransport } from './coco-gemini-bridge-transport'

export type SendFailFn = (
  code: GeminiDesktopSendErrorCode,
  message: string,
  extra?: {
    preserveDraft?: boolean
    sessionFrozen?: boolean
    unknownSendResult?: boolean
    health?: GeminiDesktopHealthReport
  }
) => Promise<GeminiDesktopSendResult>

export async function executeThreePhaseBridgeSend(params: {
  run: ActiveBridgeRun
  sessionId: string
  text: string
  textDigest: string
  expectedAnchor: GeminiDesktopSessionAnchor | null
  boundAnchor: GeminiDesktopSessionAnchor | null
  pollIntervalMs: number
  maxWaitMs: number
  now: () => number
  store: GeminiDesktopBridgeStore
  transport: GeminiDesktopBridgeTransport
  isConsentActive: () => Promise<boolean>
  runHealthCheck: () => Promise<GeminiDesktopHealthReport>
  emitStatusChanged: () => Promise<unknown>
  emit: (event: GeminiDesktopBridgeEvent) => void
  isSessionDiscarded: (sessionId: string) => boolean
  updateSessionAnchor: (sessionId: string, anchor: GeminiDesktopSessionAnchor) => Promise<void>
  freezeSession: (sessionId: string, reason: string) => Promise<void>
  onHandoffToPoller: () => void
  releaseRunLock: (requestId: string, options?: { clearWal?: boolean }) => Promise<void>
  fail: SendFailFn
}): Promise<GeminiDesktopSendResult> {
  const { run, sessionId, text, now, store, transport, emit, fail } = params

  const normalizedDigest = computeNormalizedBridgeDigest(text)
  let stagedBinding: {
    expectedProcessInstanceId: string
    expectedTranscriptFingerprint: string
    expectedTextDigest: string
  } | null = null

  const rollbackStagedEditor = async (): Promise<void> => {
    if (stagedBinding) {
      await transport.clearEditor(stagedBinding).catch(() => undefined)
    }
  }

  const abortIfRevokedOrDiscarded = async (): Promise<GeminiDesktopSendResult | null> => {
    const isCancelledNow = (): boolean =>
      run.discarded || run.abortController.signal.aborted || params.isSessionDiscarded(sessionId)
    if (run.consentRevoked) {
      await rollbackStagedEditor()
      return await fail(
        'consent_required',
        '桌面端桥接授权已被撤销，已终止发送（未点击发送按钮）。'
      )
    }
    if (isCancelledNow()) {
      await rollbackStagedEditor()
      return await fail('session_discarded', '该会话已删除或取消，已终止发送（未点击发送按钮）。')
    }
    const consentOk = await params.isConsentActive()
    if (run.consentRevoked || !consentOk) {
      await rollbackStagedEditor()
      return await fail(
        'consent_required',
        '桌面端桥接授权已被撤销，已终止发送（未点击发送按钮）。'
      )
    }
    if (isCancelledNow()) {
      await rollbackStagedEditor()
      return await fail('session_discarded', '该会话已删除或取消，已终止发送（未点击发送按钮）。')
    }
    return null
  }

  const freezeAndFail = async (reason: string): Promise<GeminiDesktopSendResult> => {
    await params.freezeSession(sessionId, reason)
    emit({ type: 'session_frozen', sessionId, reason })
    return await fail('session_anchor_mismatch', reason, {
      preserveDraft: true,
      sessionFrozen: true
    })
  }

  const handlePostInvokeUnknown = async (msg: string): Promise<GeminiDesktopSendResult> => {
    try {
      await store.markUnknownSendResult(run.requestId, sessionId, msg, now())
    } catch {
      store.setMemoryEmergencyLock('unknown_send_result', msg, sessionId, now())
    }
    await params.emitStatusChanged().catch(() => undefined)
    emit({ type: 'send_unknown', requestId: run.requestId, sessionId, message: msg })
    return await fail('unknown_send_result', msg, {
      preserveDraft: false,
      unknownSendResult: true
    })
  }

  if (
    params.boundAnchor &&
    params.expectedAnchor &&
    (params.expectedAnchor.processInstanceId !== params.boundAnchor.processInstanceId ||
      params.expectedAnchor.transcriptFingerprint !== params.boundAnchor.transcriptFingerprint)
  ) {
    return await freezeAndFail(
      '检测到会话锚点与主进程已绑定记录不一致，为防串台已冻结本会话为只读，请新建会话。'
    )
  }
  const effectiveAnchor = params.boundAnchor ?? params.expectedAnchor

  const health = await params.runHealthCheck()
  const gateAfterHealth = await abortIfRevokedOrDiscarded()
  if (gateAfterHealth) {
    return gateAfterHealth
  }
  if (!health.allPassed) {
    const tripReason = health.circuitReason ?? mapSafetyToCircuitReason(health.safetyState)
    if (tripReason) {
      await store.tripCircuit(tripReason, health.summary, now(), run.requestId)
      await params.emitStatusChanged()
    }
    return await fail('health_check_failed', health.summary, { health })
  }

  if (effectiveAnchor) {
    const instanceChanged =
      Boolean(health.processInstanceId) &&
      health.processInstanceId !== effectiveAnchor.processInstanceId
    const fingerprintChanged =
      Boolean(health.transcriptFingerprint) &&
      health.transcriptFingerprint !== effectiveAnchor.transcriptFingerprint
    if (instanceChanged || fingerprintChanged) {
      return await freezeAndFail(
        instanceChanged
          ? '检测到 Gemini 桌面端进程已重启或更换实例，为防串台已冻结本会话为只读，请新建会话。'
          : '检测到 Gemini 桌面端当前会话内容已变化（可能已切换对话或账号），为防串台已冻结本会话为只读，请新建会话。'
      )
    }
  }

  const prepared = await transport.prepareAndWrite({
    text,
    ...(effectiveAnchor
      ? {
          expectedProcessInstanceId: effectiveAnchor.processInstanceId,
          expectedTranscriptFingerprint: effectiveAnchor.transcriptFingerprint
        }
      : {})
  })
  if (!prepared.ok) {
    if (prepared.code === 'session_anchor_mismatch') {
      return await freezeAndFail(
        '发送前复核发现桌面端会话已切换，为防串台已冻结旧会话，请新建会话。'
      )
    }
    const tripReason = mapBridgeErrorCodeToCircuitReason(prepared.code)
    if (tripReason) {
      await store.tripCircuit(tripReason, prepared.error, now(), run.requestId)
      await params.emitStatusChanged()
      return await fail(
        'circuit_tripped',
        `写入前检测到异常状态（${prepared.error}），已触发熔断并保留桌面端现场与 Coco 草稿。`,
        { preserveDraft: true }
      )
    }
    // Never clear editor on pre-write rejections (e.g. editor_not_empty); preserve user's existing draft.
    return await fail(
      'write_verify_failed',
      `写入桌面端输入框未通过（${prepared.error}），已保留桌面端现场与 Coco 草稿。`,
      { preserveDraft: true }
    )
  }

  stagedBinding = {
    expectedProcessInstanceId: prepared.process_instance_id,
    expectedTranscriptFingerprint: prepared.baseline_fingerprint,
    expectedTextDigest: normalizedDigest
  }
  run.expectedInstanceId = prepared.process_instance_id
  run.baselineFingerprint = prepared.baseline_fingerprint
  run.expectedPrompt = text
  run.baselineTail = prepared.baseline_tail ?? ''

  const gateBeforeWal = await abortIfRevokedOrDiscarded()
  if (gateBeforeWal) {
    return gateBeforeWal
  }

  const commitNow = now()
  run.phase = 'invoking'
  await store.commitSendWalAndQuota(
    {
      requestId: run.requestId,
      sessionId,
      textDigest: params.textDigest,
      processInstanceId: prepared.process_instance_id,
      baselineFingerprint: prepared.baseline_fingerprint,
      startedAt: commitNow,
      status: 'invoking'
    },
    commitNow
  )

  const gateBeforeInvoke = await abortIfRevokedOrDiscarded()
  if (gateBeforeInvoke) {
    await store.clearActiveWal(run.requestId, now()).catch(() => undefined)
    return gateBeforeInvoke
  }

  let invoked
  try {
    invoked = await transport.invokeSendOnce(stagedBinding)
  } catch (error) {
    return await handlePostInvokeUnknown(
      `单次点击发送过程中发生异常（${error instanceof Error ? error.message : String(error)}），发送结果未知（已照计配额，严禁自动重发）。`
    )
  }

  if (!invoked.ok) {
    if (invoked.invoke_state === 'not_invoked') {
      await store.clearActiveWal(run.requestId, now()).catch(() => undefined)
      await rollbackStagedEditor()
      if (invoked.code === 'session_anchor_mismatch') {
        return await freezeAndFail(
          '点击发送前复核发现桌面端会话已切换，确认尚未发出，为防串台已冻结旧会话，请新建会话。'
        )
      }
      const tripReason = mapBridgeErrorCodeToCircuitReason(invoked.code)
      if (tripReason) {
        await store.tripCircuit(tripReason, invoked.error, now(), run.requestId)
        await params.emitStatusChanged().catch(() => undefined)
        return await fail(
          'circuit_tripped',
          `点击发送前检测到异常状态（${invoked.error}），确认尚未发出，已触发熔断并保留 Coco 草稿。`,
          { preserveDraft: true }
        )
      }
      await params.emitStatusChanged().catch(() => undefined)
      return await fail(
        'not_invoked',
        `未能点击发送按钮（${invoked.error}），确认尚未发出，已保留 Coco 草稿。`,
        { preserveDraft: true }
      )
    }
    return await handlePostInvokeUnknown(
      '已执行单次点击发送，但未能确认输入框清空或生成启动，状态标为「发送结果未知」（已照计配额，严禁自动重发）。'
    )
  }

  try {
    run.phase = 'streaming'
    await store.updateWalStatus(run.requestId, 'streaming', now())
    const anchor: GeminiDesktopSessionAnchor = {
      processInstanceId: prepared.process_instance_id,
      transcriptFingerprint: prepared.baseline_fingerprint,
      boundAt: now()
    }
    await params.updateSessionAnchor(sessionId, anchor)
    params.onHandoffToPoller()
    void runBridgeReplyPollLoop({
      run,
      expectedInstanceId: prepared.process_instance_id,
      baselineFingerprint: prepared.baseline_fingerprint,
      expectedPrompt: text,
      baselineTail: prepared.baseline_tail ?? '',
      pollIntervalMs: params.pollIntervalMs,
      maxWaitMs: params.maxWaitMs,
      now,
      store,
      transport,
      isSessionDiscarded: params.isSessionDiscarded,
      updateSessionAnchor: params.updateSessionAnchor,
      freezeSession: params.freezeSession,
      releaseRunLock: params.releaseRunLock,
      emit
    })
    const quotaAfter = await store.getQuotaSnapshot(now(), true, { activeRequestId: run.requestId })
    await params.emitStatusChanged()
    return {
      ok: true,
      requestId: run.requestId,
      sessionId,
      anchor,
      clearDraft: true,
      quota: quotaAfter
    }
  } catch (error) {
    return await handlePostInvokeUnknown(
      `点击发送已执行，但后续状态落盘失败（${error instanceof Error ? error.message : String(error)}），状态标为「发送结果未知」（已照计配额，严禁自动重发）。`
    )
  }
}
