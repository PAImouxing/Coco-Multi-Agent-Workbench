import { createHash, randomBytes } from 'node:crypto'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  GEMINI_DESKTOP_BRIDGE_GESTURE_TTL_MS,
  GEMINI_DESKTOP_BRIDGE_MAX_CHARS,
  GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT,
  type GeminiDesktopBridgeBarState,
  type GeminiDesktopCircuitReason,
  type GeminiDesktopCircuitState,
  type GeminiDesktopHealthReport,
  type GeminiDesktopQuotaSnapshot,
  type GeminiDesktopSendErrorCode,
  type GeminiDesktopSessionAnchor,
  type GeminiDesktopTaskStatus
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { ActiveBridgeRun } from './coco-gemini-bridge-reply-poller'
import type { PersistedGeminiDesktopBridgeState } from './coco-gemini-bridge-state-schema'
import type { BridgeProbePayload, BridgeStopResult } from './coco-gemini-bridge-transport'

export function deriveGeminiBridgeBarState(params: {
  consentAccepted: boolean
  quota: GeminiDesktopQuotaSnapshot
  circuit: GeminiDesktopCircuitState
  lastHealth: GeminiDesktopHealthReport | null
}): GeminiDesktopBridgeBarState {
  const { consentAccepted, quota, circuit, lastHealth } = params
  if (!consentAccepted) {
    return 'unconsented'
  }
  if (quota.hourlyUsed >= quota.hourlyLimit || quota.dailyUsed >= quota.dailyLimit) {
    return 'quota_exhausted'
  }
  if (circuit.tripped) {
    return 'tripped_or_not_ready'
  }
  if (quota.inFlight || quota.cooldownRemainingMs > 0) {
    return 'busy_or_cooldown'
  }
  if (lastHealth && !lastHealth.allPassed) {
    return 'tripped_or_not_ready'
  }
  return 'ready'
}

export function mapHardSafetyToCircuitReason(
  safetyState: BridgeProbePayload['safety_state'] | undefined
): GeminiDesktopCircuitReason | null {
  if (safetyState === 'captcha' || safetyState === 'auth_wall' || safetyState === 'rate_limited') {
    return safetyState
  }
  return null
}

export function mapSafetyToCircuitReason(
  safetyState: BridgeProbePayload['safety_state']
): GeminiDesktopCircuitReason | null {
  return (
    mapHardSafetyToCircuitReason(safetyState) ??
    (safetyState === 'confirm_card' ? 'confirm_card' : null)
  )
}

export function normalizeBridgeTaskStatus(value: unknown): GeminiDesktopTaskStatus {
  if (
    value === 'running' ||
    value === 'awaiting_approval' ||
    value === 'completed' ||
    value === 'failed' ||
    value === 'cancelled'
  ) {
    return value
  }
  return 'none'
}

export type BridgePreconditionError = {
  code: GeminiDesktopSendErrorCode
  message: string
}

export function normalizeGeminiBridgeText(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
}

export function computeGeminiBridgeTextDigest(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function computeNormalizedBridgeDigest(text: string): string {
  return createHash('sha256').update(normalizeGeminiBridgeText(text), 'utf8').digest('hex')
}

type IssuedGestureToken = {
  token: string
  sessionId: string
  textDigest: string
  senderId?: number
  expiresAt: number
}

export class HumanGestureTokenStore {
  private readonly tokens = new Map<string, IssuedGestureToken>()

  clear(): void {
    this.tokens.clear()
  }

  issue(params: {
    sessionId: string
    textDigest: string
    windowVisible: boolean
    senderId?: number
    now: number
  }): { ok: true; token: string; expiresAt: number } | { ok: false; message: string } {
    if (!params.windowVisible) {
      return { ok: false, message: '仅允许在 Coco 主窗口可见时通过人工手势触发桌面端桥接发送。' }
    }
    const sessionId = params.sessionId.trim()
    const textDigest = params.textDigest.trim().toLowerCase()
    if (!sessionId || !/^[0-9a-f]{64}$/.test(textDigest)) {
      return { ok: false, message: '人工手势凭证参数无效。' }
    }
    for (const [key, entry] of this.tokens) {
      if (entry.expiresAt <= params.now) {
        this.tokens.delete(key)
      }
    }
    const token = randomBytes(24).toString('hex')
    const expiresAt = params.now + GEMINI_DESKTOP_BRIDGE_GESTURE_TTL_MS
    this.tokens.set(token, {
      token,
      sessionId,
      textDigest,
      ...(params.senderId !== undefined ? { senderId: params.senderId } : {}),
      expiresAt
    })
    return { ok: true, token, expiresAt }
  }

  consume(
    token: string,
    sessionId: string,
    textDigest: string,
    now: number,
    senderId?: number
  ): boolean {
    const entry = this.tokens.get(token)
    if (!entry) {
      return false
    }
    this.tokens.delete(token)
    if (entry.expiresAt < now) {
      return false
    }
    if (entry.senderId !== undefined && entry.senderId !== senderId) {
      return false
    }
    return entry.sessionId === sessionId && entry.textDigest === textDigest
  }
}

export function applyStoppedResultToRun(
  run: ActiveBridgeRun,
  result: BridgeStopResult,
  now: number
): void {
  if (
    result.ok &&
    result.transcript_fingerprint &&
    result.prompt_observed !== false &&
    (!run.expectedInstanceId ||
      !result.process_instance_id ||
      result.process_instance_id === run.expectedInstanceId)
  ) {
    const anchor: GeminiDesktopSessionAnchor = {
      processInstanceId: result.process_instance_id || run.expectedInstanceId || '',
      transcriptFingerprint: result.transcript_fingerprint,
      boundAt: now
    }
    run.stoppedAnchor = anchor
    if (typeof result.reply_text === 'string' && result.reply_text.trim()) {
      run.stoppedReplyText = result.reply_text
    }
  }
}

export function validateBridgeSendPreconditions(params: {
  consentAccepted: boolean
  windowVisible: boolean
  sessionId: string
  text: string
  gestureValid: boolean
  circuit: GeminiDesktopCircuitState
  inFlight: boolean
  quota: GeminiDesktopQuotaSnapshot
  frozenReason?: string
}): BridgePreconditionError | null {
  if (!params.consentAccepted) {
    return {
      code: 'consent_required',
      message: '请先完整阅读并确认升级版风险说明后再启用桌面端桥接。'
    }
  }
  if (!params.windowVisible) {
    return { code: 'window_not_visible', message: '仅允许在 Coco 主窗口可见时由人工发起发送。' }
  }
  const trimmed = params.text.trim()
  if (!params.sessionId.trim() || trimmed.length === 0) {
    return { code: 'invalid_text', message: '发送内容不能为空。' }
  }
  if (trimmed.length > GEMINI_DESKTOP_BRIDGE_MAX_CHARS) {
    return {
      code: 'text_too_long',
      message: `桌面端桥接单条纯文本上限为 ${GEMINI_DESKTOP_BRIDGE_MAX_CHARS} 字符（当前 ${trimmed.length} 字符）。`
    }
  }
  if (!params.gestureValid) {
    return {
      code: 'gesture_token_invalid',
      message: '缺少有效的人工手势一次性凭证（已过期、重放或与内容不匹配），已拦截发送。'
    }
  }
  if (params.frozenReason) {
    return { code: 'session_anchor_mismatch', message: params.frozenReason }
  }
  if (params.circuit.tripped) {
    return {
      code: 'circuit_tripped',
      message:
        params.circuit.message || '桌面端桥接已触发异常熔断，请先处理异常并点击「重新检查」。'
    }
  }
  if (params.inFlight) {
    return {
      code: 'single_flight_busy',
      message: '已有桌面端桥接请求正在执行（全应用单飞不排队），请等待完成后再发。'
    }
  }
  if (params.quota.dailyUsed >= params.quota.dailyLimit) {
    return {
      code: 'daily_quota_exceeded',
      message: `已达到桌面端桥接每日 ${params.quota.dailyLimit} 次安全上限，请待次日配额重置后再试。`
    }
  }
  if (params.quota.hourlyUsed >= params.quota.hourlyLimit) {
    return {
      code: 'hourly_quota_exceeded',
      message: `已达到桌面端桥接每小时 ${params.quota.hourlyLimit} 次安全上限，请待本小时配额重置后再试。`
    }
  }
  if (params.quota.cooldownRemainingMs > 0) {
    const windowWaitMs = params.quota.windowCooldownRemainingMs ?? 0
    if (windowWaitMs > 0) {
      const limit = params.quota.windowLimit ?? GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT
      return {
        code: 'cooldown_active',
        message: `已触发后台低频护栏（每 5 分钟最多 ${limit} 次），请 ${Math.ceil(windowWaitMs / 1000)} 秒后再手动发送。`
      }
    }
    return {
      code: 'cooldown_active',
      message: `防连点保护中，请 ${Math.ceil(params.quota.cooldownRemainingMs / 1000)} 秒后再手动发送。`
    }
  }
  return null
}

export function checkLockedSendPreconditions(params: {
  state: PersistedGeminiDesktopBridgeState
  quota: GeminiDesktopQuotaSnapshot
  sessionId: string
  text: string
  textDigest: string
  gestureToken: string
  windowVisible: boolean
  senderId?: number
  now: number
  gestureTokens: HumanGestureTokenStore
}): BridgePreconditionError | null {
  const {
    state,
    quota,
    sessionId,
    text,
    textDigest,
    gestureToken,
    windowVisible,
    senderId,
    now,
    gestureTokens
  } = params
  const consentActive =
    state.consent.accepted && state.consent.version === GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
  const shouldCheckGesture =
    consentActive &&
    windowVisible &&
    sessionId.length > 0 &&
    text.trim().length > 0 &&
    text.trim().length <= GEMINI_DESKTOP_BRIDGE_MAX_CHARS
  const gestureValid = shouldCheckGesture
    ? gestureTokens.consume(gestureToken, sessionId, textDigest, now, senderId)
    : false
  return validateBridgeSendPreconditions({
    consentAccepted: consentActive,
    windowVisible,
    sessionId,
    text,
    gestureValid,
    circuit: state.circuit,
    inFlight: false,
    quota,
    frozenReason: state.frozenSessions[sessionId]
  })
}
