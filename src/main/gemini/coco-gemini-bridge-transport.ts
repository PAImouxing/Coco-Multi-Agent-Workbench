import type {
  BridgeClickCardActionResult,
  BridgeControlsPayload,
  BridgeInvokeSendOnceResult,
  BridgePollReplyResult,
  BridgePrepareWriteResult,
  BridgeProbePayload,
  BridgeStopResult,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport-types'
import { spawnProcess } from '@orca/process-host'
import {
  verifyCocoGeminiBridgeBinary,
  type CocoGeminiBridgeBinaryCheckResult,
  type VerifyCocoGeminiBridgeBinaryOptions
} from './coco-gemini-bridge-binary'
import {
  destroyBridgeChildSession,
  sendBridgeFrameOnSession,
  spawnBridgeChildSession,
  type ActiveBridgeChild,
  type BridgeSpawnImpl
} from './coco-gemini-bridge-session'
export type {
  BridgeClickCardActionResult,
  BridgeControlsPayload,
  BridgeInvokeSendOnceResult,
  BridgePollReplyResult,
  BridgePrepareWriteResult,
  BridgeProbePayload,
  BridgeStopResult,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport-types'

const DEFAULT_IDLE_TIMEOUT_MS = 60_000

export type NativeGeminiDesktopBridgeTransportOptions = VerifyCocoGeminiBridgeBinaryOptions & {
  idleTimeoutMs?: number
  spawnImpl?: BridgeSpawnImpl
  verifyBinaryImpl?: (
    options: VerifyCocoGeminiBridgeBinaryOptions
  ) => Promise<CocoGeminiBridgeBinaryCheckResult>
}

export class NativeGeminiDesktopBridgeTransport implements GeminiDesktopBridgeTransport {
  private readonly binaryOptions: VerifyCocoGeminiBridgeBinaryOptions
  private readonly idleTimeoutMs: number
  private readonly spawnImpl: BridgeSpawnImpl
  private readonly verifyBinaryImpl: (
    options: VerifyCocoGeminiBridgeBinaryOptions
  ) => Promise<CocoGeminiBridgeBinaryCheckResult>
  private activeChild: ActiveBridgeChild | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private queueTail: Promise<void> = Promise.resolve()
  private queuedCount = 0
  private disposed = false

  constructor(options: NativeGeminiDesktopBridgeTransportOptions = {}) {
    const { idleTimeoutMs, spawnImpl, verifyBinaryImpl, ...binaryOptions } = options
    this.binaryOptions = binaryOptions
    this.idleTimeoutMs =
      typeof idleTimeoutMs === 'number' && Number.isFinite(idleTimeoutMs) && idleTimeoutMs > 0
        ? idleTimeoutMs
        : DEFAULT_IDLE_TIMEOUT_MS
    this.spawnImpl = spawnImpl ?? ((spec) => spawnProcess(spec))
    this.verifyBinaryImpl = verifyBinaryImpl ?? verifyCocoGeminiBridgeBinary
  }

  async verifyBinary(): Promise<CocoGeminiBridgeBinaryCheckResult> {
    return await this.verifyBinaryImpl(this.binaryOptions)
  }

  dispose(): void {
    this.disposed = true
    this.clearIdleTimer()
    if (this.activeChild) {
      this.destroySession(
        this.activeChild,
        new Error('Native Gemini bridge transport disposed'),
        true
      )
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }

  private scheduleIdleShutdown(): void {
    this.clearIdleTimer()
    const timer = setTimeout(() => {
      this.idleTimer = null
      if (this.queuedCount === 0 && this.activeChild && !this.activeChild.destroyed) {
        this.destroySession(
          this.activeChild,
          new Error('Native Gemini bridge closed after idle timeout'),
          true
        )
      }
    }, this.idleTimeoutMs)
    // Prevent the idle timer from keeping the Electron main process alive at shutdown.
    timer.unref?.()
    this.idleTimer = timer
  }

  private destroySession(session: ActiveBridgeChild, error: Error, graceful: boolean): void {
    destroyBridgeChildSession(session, error, graceful, (target) => {
      if (this.activeChild === target) {
        this.activeChild = null
      }
    })
  }

  private async ensureChildSession(): Promise<ActiveBridgeChild> {
    if (this.disposed) {
      throw new Error('Native Gemini bridge transport disposed')
    }
    if (this.activeChild && !this.activeChild.destroyed) {
      return this.activeChild
    }
    const check = await this.verifyBinary()
    // Re-check after async binary verification so dispose() during shutdown never spawns a new helper.
    if (this.disposed) {
      throw new Error('Native Gemini bridge transport disposed')
    }
    if (!check.ok) {
      throw new Error(check.message)
    }
    const session = spawnBridgeChildSession({
      binaryPath: check.binaryPath,
      spawnImpl: this.spawnImpl,
      onDestroy: (s, err, g) => this.destroySession(s, err, g)
    })
    this.activeChild = session
    return session
  }

  private async sendFrameOnSession<TResponse>(
    session: ActiveBridgeChild,
    request: Record<string, unknown>,
    timeoutMs: number
  ): Promise<TResponse> {
    return await sendBridgeFrameOnSession<TResponse>({
      session,
      request,
      timeoutMs,
      onDestroy: (s, err, g) => this.destroySession(s, err, g)
    })
  }

  private async invokeFrame<TResponse>(
    request: Record<string, unknown>,
    timeoutMs: number
  ): Promise<TResponse> {
    if (this.disposed) {
      throw new Error('Native Gemini bridge transport disposed')
    }
    this.clearIdleTimer()
    this.queuedCount += 1

    const runTask = async (): Promise<TResponse> => {
      this.clearIdleTimer()
      try {
        if (this.disposed) {
          throw new Error('Native Gemini bridge transport disposed')
        }
        const session = await this.ensureChildSession()
        return await this.sendFrameOnSession<TResponse>(session, request, timeoutMs)
      } finally {
        this.queuedCount -= 1
        if (
          !this.disposed &&
          this.queuedCount === 0 &&
          this.activeChild &&
          !this.activeChild.destroyed
        ) {
          this.scheduleIdleShutdown()
        }
      }
    }

    const resultPromise = this.queueTail.then(runTask, runTask)
    // Keep queueTail settled so a single failed frame never blocks subsequent requests.
    this.queueTail = resultPromise.then(
      () => undefined,
      () => undefined
    )
    return await resultPromise
  }

  private async invokeAction<TResponse>(
    action: string,
    fields: Record<string, unknown>,
    timeoutMs: number
  ): Promise<TResponse> {
    const req: Record<string, unknown> = { action }
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined && value !== '') {
        req[key] = value
      }
    }
    return await this.invokeFrame<TResponse>(req, timeoutMs)
  }

  probe = () => this.invokeAction<BridgeProbePayload>('probe', {}, 12_000)
  prepareAndWrite: GeminiDesktopBridgeTransport['prepareAndWrite'] = (p) =>
    this.invokeAction<BridgePrepareWriteResult>(
      'prepare_and_write',
      {
        text: p.text,
        expected_process_instance_id: p.expectedProcessInstanceId,
        expected_transcript_fingerprint: p.expectedTranscriptFingerprint,
        expected_ui_mode: p.expectedUiMode
      },
      15_000
    )
  invokeSendOnce: GeminiDesktopBridgeTransport['invokeSendOnce'] = (p) =>
    this.invokeAction<BridgeInvokeSendOnceResult>(
      'invoke_send_once',
      {
        expected_process_instance_id: p.expectedProcessInstanceId,
        expected_transcript_fingerprint: p.expectedTranscriptFingerprint,
        expected_text_digest: p.expectedTextDigest,
        expected_ui_mode: p.expectedUiMode
      },
      12_000
    )
  clearEditor: GeminiDesktopBridgeTransport['clearEditor'] = (p) =>
    this.invokeAction<{ ok: boolean }>(
      'clear_editor',
      {
        expected_process_instance_id: p.expectedProcessInstanceId,
        expected_transcript_fingerprint: p.expectedTranscriptFingerprint,
        expected_text_digest: p.expectedTextDigest
      },
      8_000
    )
  pollReply: GeminiDesktopBridgeTransport['pollReply'] = (p) =>
    this.invokeAction<BridgePollReplyResult>(
      'poll_reply',
      {
        expected_process_instance_id: p?.expectedProcessInstanceId,
        baseline_fingerprint: p?.baselineFingerprint,
        expected_prompt: p?.expectedPrompt,
        baseline_tail: p?.baselineTail,
        wait_ms:
          typeof p?.waitMs === 'number' && Number.isFinite(p.waitMs)
            ? Math.trunc(p.waitMs)
            : undefined,
        last_reply_len:
          typeof p?.lastReplyLen === 'number' && Number.isFinite(p.lastReplyLen)
            ? Math.trunc(p.lastReplyLen)
            : undefined
      },
      10_000
    )
  stopGeneration: GeminiDesktopBridgeTransport['stopGeneration'] = (p) =>
    this.invokeAction<BridgeStopResult>(
      'stop_generation',
      {
        expected_process_instance_id: p?.expectedProcessInstanceId,
        baseline_fingerprint: p?.baselineFingerprint,
        expected_prompt: p?.expectedPrompt,
        baseline_tail: p?.baselineTail
      },
      10_000
    )
  listControls: NonNullable<GeminiDesktopBridgeTransport['listControls']> = (p) =>
    this.invokeAction<BridgeControlsPayload>(
      'list_controls',
      { expected_process_instance_id: p?.expectedProcessInstanceId },
      10_000
    )
  selectModel: NonNullable<GeminiDesktopBridgeTransport['selectModel']> = (p) =>
    this.invokeAction<BridgeControlsPayload>(
      'select_model',
      {
        expected_process_instance_id: p.expectedProcessInstanceId,
        model_label: p.modelLabel,
        model_tier: p.modelTier,
        thinking_level: p.thinkingLevel
      },
      12_000
    )
  toggleDeepResearch: NonNullable<GeminiDesktopBridgeTransport['toggleDeepResearch']> = (p) =>
    this.invokeAction<BridgeControlsPayload>(
      'toggle_deep_research',
      {
        expected_process_instance_id: p.expectedProcessInstanceId,
        ...(typeof p.desiredEnabled === 'boolean' ? { desired_enabled: p.desiredEnabled } : {})
      },
      12_000
    )
  setMode: NonNullable<GeminiDesktopBridgeTransport['setMode']> = (p) =>
    this.invokeAction<BridgeControlsPayload>(
      'set_mode',
      { expected_process_instance_id: p.expectedProcessInstanceId, mode: p.mode },
      12_000
    )
  clickCardAction: NonNullable<GeminiDesktopBridgeTransport['clickCardAction']> = (p) =>
    this.invokeAction<BridgeClickCardActionResult>(
      'click_card_action',
      {
        expected_process_instance_id: p.expectedProcessInstanceId,
        expected_card_fingerprint: p.expectedCardFingerprint,
        button_name: p.buttonName,
        custom_input_text: p.customInputText,
        expected_transcript_fingerprint: p.expectedTranscriptFingerprint || undefined,
        expected_prompt: p.expectedPrompt || undefined,
        baseline_tail: p.baselineTail || undefined
      },
      10_000
    )
}
