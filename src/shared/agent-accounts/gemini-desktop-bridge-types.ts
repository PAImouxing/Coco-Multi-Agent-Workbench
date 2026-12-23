import type {
  GeminiDesktopInteractiveCard,
  GeminiDesktopPageView
} from './gemini-desktop-controls-types'

export * from './gemini-desktop-controls-types'

export const GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION = 'web-v1'

export const GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS = 2_000
export const GEMINI_DESKTOP_BRIDGE_WINDOW_MS = 5 * 60 * 1000
export const GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT = 6
export const GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT = 15
export const GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT = 40
export const GEMINI_DESKTOP_BRIDGE_MAX_WAIT_MS = 180_000
export const GEMINI_DESKTOP_BRIDGE_MAX_CHARS = 8_000
export const GEMINI_DESKTOP_BRIDGE_GESTURE_TTL_MS = 15_000

export type GeminiDesktopHealthCheckId =
  | 'binary_integrity'
  | 'official_process'
  | 'virtual_desktop'
  | 'window_visible'
  | 'chat_mode'
  | 'editor_ready'
  | 'safety_clear'

export type GeminiDesktopHealthItemStatus = 'pass' | 'fail' | 'warn'

export type GeminiDesktopHealthCheckItem = {
  id: GeminiDesktopHealthCheckId
  label: string
  status: GeminiDesktopHealthItemStatus
  detail: string
  actionHint?: string
}

export type GeminiDesktopSafetyState =
  | 'ok'
  | 'captcha'
  | 'auth_wall'
  | 'rate_limited'
  | 'confirm_card'

export type GeminiDesktopCircuitReason =
  | 'captcha'
  | 'auth_wall'
  | 'rate_limited'
  | 'confirm_card'
  | 'minimized'
  | 'desktop_not_isolated'
  | 'non_chat_page'
  | 'ui_changed'
  | 'multiple_windows'
  | 'signature_invalid'
  | 'binary_unverified'
  | 'unknown_send_result'

export type GeminiDesktopBridgeBarState =
  | 'unconsented'
  | 'ready'
  | 'busy_or_cooldown'
  | 'tripped_or_not_ready'
  | 'quota_exhausted'

export type GeminiDesktopConsentState = {
  accepted: boolean
  version: string
  acceptedAt?: number
  revokedAt?: number
}

export type GeminiDesktopQuotaSnapshot = {
  hourlyUsed: number
  hourlyLimit: number
  dailyUsed: number
  dailyLimit: number
  windowUsed?: number
  windowLimit?: number
  windowCooldownRemainingMs?: number
  cooldownRemainingMs: number
  nextAvailableAt?: number
  inFlight: boolean
}

export type GeminiDesktopCircuitState = {
  tripped: boolean
  reasonCode?: GeminiDesktopCircuitReason
  message?: string
  trippedAt?: number
}

export type GeminiDesktopSessionAnchor = {
  processInstanceId: string
  transcriptFingerprint: string
  boundAt: number
}

export type GeminiDesktopHealthReport = {
  checkedAt: number
  allPassed: boolean
  items: GeminiDesktopHealthCheckItem[]
  processInstanceId?: string
  transcriptFingerprint?: string
  detectedModel?: string
  pageView?: GeminiDesktopPageView
  nonChatPageName?: string
  deepResearchEnabled?: boolean
  interactiveCards?: GeminiDesktopInteractiveCard[]
  safetyState: GeminiDesktopSafetyState
  barState: GeminiDesktopBridgeBarState
  summary: string
  circuitReason?: GeminiDesktopCircuitReason
}

export type GeminiDesktopStatusSnapshot = {
  platform: string
  consent: GeminiDesktopConsentState
  quota: GeminiDesktopQuotaSnapshot
  circuit: GeminiDesktopCircuitState
  lastHealth: GeminiDesktopHealthReport | null
  barState: GeminiDesktopBridgeBarState
  unknownSendSessionIds: string[]
  frozenSessions?: Record<string, string>
}

export type GeminiDesktopTaskStatus =
  | 'none'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled'

export type GeminiDesktopSendErrorCode =
  | 'consent_required'
  | 'gesture_token_invalid'
  | 'window_not_visible'
  | 'invalid_text'
  | 'text_too_long'
  | 'single_flight_busy'
  | 'cooldown_active'
  | 'hourly_quota_exceeded'
  | 'daily_quota_exceeded'
  | 'circuit_tripped'
  | 'health_check_failed'
  | 'ui_mode_mismatch'
  | 'session_anchor_mismatch'
  | 'session_discarded'
  | 'write_verify_failed'
  | 'not_invoked'
  | 'unknown_send_result'
  | 'binary_unavailable'

export type GeminiDesktopSendResult =
  | {
      ok: true
      requestId: string
      sessionId: string
      anchor: GeminiDesktopSessionAnchor
      clearDraft: true
      quota: GeminiDesktopQuotaSnapshot
    }
  | {
      ok: false
      code: GeminiDesktopSendErrorCode
      message: string
      preserveDraft: boolean
      sessionFrozen?: boolean
      unknownSendResult?: boolean
      quota: GeminiDesktopQuotaSnapshot
      health?: GeminiDesktopHealthReport
    }

export type GeminiDesktopOfficialUsageStatus =
  | 'ok'
  | 'limited'
  | 'text_only'
  | 'unavailable'
  | 'expired'

export type GeminiDesktopOfficialUsageSourcePath =
  | '/usage'
  | 'settings_usage_limits'
  | 'rate_limit_banner'

export type GeminiDesktopOfficialUsageTierItem = {
  label: string
  usedPercent: number | null
  remainingPercent: number | null
  resetsAt: number | null
  resetText: string | null
  detailText?: string
}

export type GeminiDesktopOfficialUsageSnapshot = {
  status: GeminiDesktopOfficialUsageStatus
  accountKey: string
  fetchedAt: number
  sourcePath: GeminiDesktopOfficialUsageSourcePath
  summaryText?: string
  usedPercent: number | null
  remainingPercent: number | null
  resetsAt: number | null
  resetText: string | null
  items: GeminiDesktopOfficialUsageTierItem[]
  turnsSinceSync: number
  stale: boolean
  expired: boolean
  rateLimitBannerText?: string
}

export type GeminiDesktopOfficialUsageRefreshResult =
  | { ok: true; snapshot: GeminiDesktopOfficialUsageSnapshot | null }
  | {
      ok: false
      reason: 'cooldown' | 'send_in_flight' | 'aborted' | 'error'
      cooldownRemainingMs?: number
      snapshot: GeminiDesktopOfficialUsageSnapshot | null
    }

export type GeminiDesktopSourceItem = { title: string; url: string }

export type GeminiDesktopGeneratedImage = {
  id: string
  url: string
  mimeType: string
  sizeBytes: number
}

export type GeminiDesktopBridgeEvent =
  | {
      type: 'status_changed'
      snapshot: GeminiDesktopStatusSnapshot
    }
  | {
      type: 'official_usage_changed'
      snapshot: GeminiDesktopOfficialUsageSnapshot | null
    }
  | {
      type: 'reply_chunk'
      requestId: string
      sessionId: string
      replyText: string
      busy: boolean
      thoughtSummary?: string
      sources?: GeminiDesktopSourceItem[]
      generatedImages?: GeminiDesktopGeneratedImage[]
      taskStatus?: GeminiDesktopTaskStatus
      taskProgress?: string
      interactiveCards?: GeminiDesktopInteractiveCard[]
    }
  | {
      type: 'completed'
      requestId: string
      sessionId: string
      replyText: string
      anchor: GeminiDesktopSessionAnchor
      thoughtSummary?: string
      sources?: GeminiDesktopSourceItem[]
      generatedImages?: GeminiDesktopGeneratedImage[]
      taskStatus?: GeminiDesktopTaskStatus
      interactiveCards?: GeminiDesktopInteractiveCard[]
    }
  | {
      type: 'stopped'
      requestId: string
      sessionId: string
      replyText: string
      anchor?: GeminiDesktopSessionAnchor
      thoughtSummary?: string
      sources?: GeminiDesktopSourceItem[]
      generatedImages?: GeminiDesktopGeneratedImage[]
      taskStatus?: GeminiDesktopTaskStatus
      interactiveCards?: GeminiDesktopInteractiveCard[]
    }
  | {
      type: 'interactive_cards'
      sessionId: string
      processInstanceId: string
      cards: GeminiDesktopInteractiveCard[]
    }
  | {
      type: 'session_frozen'
      sessionId: string
      reason: string
    }
  | {
      type: 'send_unknown'
      requestId: string
      sessionId: string
      message: string
      replyText?: string
    }
  | {
      type: 'error'
      requestId: string
      sessionId: string
      code: string
      message: string
      replyText?: string
      trippedCircuit?: boolean
    }
