import type {
  GeminiDesktopSafetyState,
  GeminiDesktopTaskStatus,
  GeminiDesktopUiMode
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { CocoGeminiBridgeBinaryCheckResult } from './coco-gemini-bridge-binary'

export type BridgeInteractiveCardActionWire = {
  name: string
  label?: string
  kind?: string
  index?: number
  selected?: boolean
}

export type BridgeInteractiveCardWire = {
  fingerprint: string
  kind: string
  title: string
  body: string
  steps?: string[]
  high_risk?: boolean
  allows_custom_input?: boolean
  custom_input_placeholder?: string
  actions: BridgeInteractiveCardActionWire[]
}

export type BridgeControlsPayload = {
  ok: boolean
  code?: string
  error?: string
  process_instance_id?: string
  ui_mode?: string
  page_view?: string
  current_model?: string
  thinking_level?: string
  deep_research_enabled?: boolean
  deep_research_available?: boolean
  foreground_unchanged?: boolean
  models?: {
    id: string
    label: string
    description?: string
    tier?: string
    selected?: boolean
  }[]
  thinking_levels?: {
    id: string
    label: string
    selected?: boolean
  }[]
}

export type BridgeClickCardActionResult = {
  ok: boolean
  code?: string
  error?: string
  foreground_unchanged?: boolean
  transcript_fingerprint?: string
  interactive_cards?: BridgeInteractiveCardWire[]
}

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
  is_task_mode?: boolean
  busy: boolean
  busy_signal_reason?: string
  send_button_ready: boolean
  has_confirm_card: boolean
  safety_state: GeminiDesktopSafetyState
  safety_reason: string
  transcript_fingerprint: string
  detected_model?: string
  page_view?: string
  ui_mode?: string
  non_chat_page_name?: string
  deep_research_enabled?: boolean
  task_status?: GeminiDesktopTaskStatus
  task_progress?: string
  interactive_cards?: BridgeInteractiveCardWire[]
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
  page_view?: string
  ui_mode?: string
  non_chat_page_name?: string
  deep_research_enabled?: boolean
  task_status?: GeminiDesktopTaskStatus
  task_progress?: string
  interactive_cards?: BridgeInteractiveCardWire[]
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
    expectedUiMode?: GeminiDesktopUiMode
  }) => Promise<BridgePrepareWriteResult>
  invokeSendOnce: (params: {
    expectedProcessInstanceId: string
    expectedTranscriptFingerprint: string
    expectedTextDigest: string
    expectedUiMode?: GeminiDesktopUiMode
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
  listControls?: (params?: { expectedProcessInstanceId?: string }) => Promise<BridgeControlsPayload>
  selectModel?: (params: {
    expectedProcessInstanceId?: string
    modelLabel?: string
    modelTier?: string
    thinkingLevel?: string
  }) => Promise<BridgeControlsPayload>
  toggleDeepResearch?: (params: {
    expectedProcessInstanceId?: string
    desiredEnabled?: boolean
  }) => Promise<BridgeControlsPayload>
  setMode?: (params: {
    expectedProcessInstanceId?: string
    mode: 'chat' | 'task'
  }) => Promise<BridgeControlsPayload>
  clickCardAction?: (params: {
    expectedProcessInstanceId: string
    expectedCardFingerprint: string
    buttonName: string
    customInputText?: string
    expectedTranscriptFingerprint?: string
    expectedPrompt?: string
    baselineTail?: string
  }) => Promise<BridgeClickCardActionResult>
  dispose?: () => void
}
