import type { GeminiDesktopSafetyState } from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { CocoGeminiBridgeBinaryCheckResult } from './coco-gemini-bridge-binary'

export type BridgeProbePayload = {
  ok: boolean
  window_found: boolean
  multiple_windows: boolean
  pid: number
  process_instance_id: string
  executable_path: string
  is_app_executable: boolean
  signature_valid: boolean
  signature_subject: string
  signature_error: string
  minimized: boolean
  cloaked: number
  virtual_desktop_checked: boolean
  on_current_virtual_desktop: boolean
  isolated_other_desktop: boolean
  editor_found: boolean
  editor_empty: boolean
  editor_placeholder: string
  chat_button_state: string
  task_button_state: string
  in_chat_mode: boolean
  busy: boolean
  send_button_ready: boolean
  has_confirm_card: boolean
  safety_state: GeminiDesktopSafetyState
  safety_reason: string
  transcript_fingerprint: string
  detected_model?: string
  gemini_memory_mb: number
  process_count: number
}

export type BridgePrepareWriteResult =
  | {
      ok: true
      baseline_fingerprint: string
      baseline_tail?: string
      process_instance_id: string
      editor_readback_len: number
      send_button_ready: boolean
      foreground_unchanged: boolean
    }
  | {
      ok: false
      code: string
      error: string
      foreground_unchanged?: boolean
    }

export type BridgeInvokeSendOnceResult =
  | {
      ok: true
      invoke_state: 'confirmed'
      process_instance_id: string
      foreground_unchanged: boolean
    }
  | {
      ok: false
      code: string
      invoke_state: 'not_invoked' | 'invoked_unconfirmed'
      error: string
      foreground_unchanged?: boolean
    }

export type BridgePollReplyResult = {
  ok: boolean
  code?: string
  window_found?: boolean
  multiple_windows?: boolean
  minimized?: boolean
  isolated_other_desktop?: boolean
  process_instance_id?: string
  busy?: boolean
  has_confirm_card?: boolean
  safety_state?: GeminiDesktopSafetyState
  safety_reason?: string
  transcript_fingerprint?: string
  reply_text?: string
  text_length?: number
  prompt_observed?: boolean
  session_switched?: boolean
}

export type BridgeStopResult = {
  ok: boolean
  had_stop_button?: boolean
  stopped?: boolean
  session_switched?: boolean
  process_instance_id?: string
  transcript_fingerprint?: string
  reply_text?: string
  prompt_observed?: boolean
  foreground_unchanged?: boolean
}

export type GeminiDesktopBridgeTransport = {
  verifyBinary: () => Promise<CocoGeminiBridgeBinaryCheckResult>
  probe: () => Promise<BridgeProbePayload>
  prepareAndWrite: (params: {
    text: string
    expectedProcessInstanceId?: string
    expectedTranscriptFingerprint?: string
  }) => Promise<BridgePrepareWriteResult>
  invokeSendOnce: (params: {
    expectedProcessInstanceId: string
    expectedTranscriptFingerprint: string
    expectedTextDigest: string
  }) => Promise<BridgeInvokeSendOnceResult>
  clearEditor: (params: {
    expectedProcessInstanceId: string
    expectedTranscriptFingerprint: string
    expectedTextDigest: string
  }) => Promise<{ ok: boolean }>
  pollReply: (params?: {
    expectedProcessInstanceId?: string
    baselineFingerprint?: string
    expectedPrompt?: string
    baselineTail?: string
    waitMs?: number
    lastReplyLen?: number
  }) => Promise<BridgePollReplyResult>
  stopGeneration: (params?: {
    expectedProcessInstanceId?: string
    baselineFingerprint?: string
    expectedPrompt?: string
    baselineTail?: string
  }) => Promise<BridgeStopResult>
  dispose?: () => void
}
