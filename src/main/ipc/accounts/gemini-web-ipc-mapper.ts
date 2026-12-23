import {
  GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT,
  GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT
} from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type * as BT from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type * as WT from '../../gemini/web/web-engine-types'
import { isSafetyWallCode, type GeminiWebErrorCode } from '../../gemini/web/web-errors'

export const GEMINI_WEB_PROCESS_INSTANCE_ID = 'gemini-web'

const DIRECT_SEND_CODES: Partial<Record<GeminiWebErrorCode, BT.GeminiDesktopSendErrorCode>> = {
  consent_required: 'consent_required',
  single_flight_busy: 'single_flight_busy',
  cooldown_active: 'cooldown_active',
  circuit_tripped: 'circuit_tripped',
  unknown_send_result: 'unknown_send_result',
  invalid_text: 'invalid_text',
  session_anchor_mismatch: 'session_anchor_mismatch'
}

const mkHealthItem = (
  id: BT.GeminiDesktopHealthCheckItem['id'],
  label: string,
  status: BT.GeminiDesktopHealthItemStatus,
  detail: string,
  actionHint?: string
): BT.GeminiDesktopHealthCheckItem => ({
  id,
  label,
  status,
  detail,
  ...(actionHint ? { actionHint } : {})
})

export function buildWebQuotaSnapshot(
  status: WT.GeminiWebEngineStatus,
  nowMs: number
): BT.GeminiDesktopQuotaSnapshot {
  const cooldownRemainingMs = Math.max(0, status.cooldownRemainingMs)
  return {
    hourlyUsed: 0,
    hourlyLimit: GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT,
    dailyUsed: 0,
    dailyLimit: GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT,
    cooldownRemainingMs,
    ...(cooldownRemainingMs > 0 ? { nextAvailableAt: nowMs + cooldownRemainingMs } : {}),
    inFlight: status.inFlight
  }
}

export function mapWebCircuitReason(
  code?: GeminiWebErrorCode
): BT.GeminiDesktopCircuitReason | undefined {
  if (!code) {
    return undefined
  }
  if (
    code === 'captcha' ||
    code === 'auth_wall' ||
    code === 'rate_limited' ||
    code === 'unknown_send_result'
  ) {
    return code
  }
  return code === 'browser_rejected' ? 'auth_wall' : 'ui_changed'
}

export const mapWebSafetyState = (code?: GeminiWebErrorCode): BT.GeminiDesktopSafetyState =>
  code === 'captcha' || code === 'auth_wall' || code === 'rate_limited'
    ? code
    : code === 'browser_rejected'
      ? 'auth_wall'
      : 'ok'

export function mapWebErrorToSendErrorCode(
  code: GeminiWebErrorCode
): BT.GeminiDesktopSendErrorCode {
  const direct = DIRECT_SEND_CODES[code]
  if (direct) {
    return direct
  }
  if (code === 'browser_not_found' || code === 'window_helper_failed') {
    return 'binary_unavailable'
  }
  if (isSafetyWallCode(code)) {
    return 'circuit_tripped'
  }
  return code === 'mode_mismatch' || code === 'mode_switch_failed'
    ? 'ui_mode_mismatch'
    : 'health_check_failed'
}

export function deriveWebBarState(
  status: WT.GeminiWebEngineStatus,
  lastHealth: BT.GeminiDesktopHealthReport | null
): BT.GeminiDesktopBridgeBarState {
  if (!status.consentAccepted) {
    return 'unconsented'
  }
  if (status.circuitTripped) {
    return 'tripped_or_not_ready'
  }
  if (status.inFlight || status.cooldownRemainingMs > 0) {
    return 'busy_or_cooldown'
  }
  return lastHealth && !lastHealth.allPassed ? 'tripped_or_not_ready' : 'ready'
}

export function mapWebStatusToDesktopStatus(
  status: WT.GeminiWebEngineStatus,
  lastHealth: BT.GeminiDesktopHealthReport | null,
  platform: string,
  nowMs: number
): BT.GeminiDesktopStatusSnapshot {
  const unknown = status.state.unknownSendSessions
  const reasonCode = mapWebCircuitReason(status.state.circuit.reasonCode)
  const { consent, circuit } = status.state
  return {
    platform,
    consent: {
      accepted: status.consentAccepted,
      version: consent.version,
      ...(consent.acceptedAt !== undefined ? { acceptedAt: consent.acceptedAt } : {}),
      ...(consent.revokedAt !== undefined ? { revokedAt: consent.revokedAt } : {})
    },
    quota: buildWebQuotaSnapshot(status, nowMs),
    circuit: {
      tripped: status.circuitTripped,
      ...(reasonCode ? { reasonCode } : {}),
      ...(circuit.message ? { message: circuit.message } : {}),
      ...(circuit.trippedAt !== undefined ? { trippedAt: circuit.trippedAt } : {})
    },
    lastHealth,
    barState: deriveWebBarState(status, lastHealth),
    unknownSendSessionIds: Object.keys(unknown),
    frozenSessions: Object.fromEntries(Object.entries(unknown).map(([k, v]) => [k, v.reason]))
  }
}

export function mapWebHealthToDesktopHealth(
  res: WT.GeminiWebHealthResult,
  status: WT.GeminiWebEngineStatus,
  nowMs: number
): BT.GeminiDesktopHealthReport {
  if (!res.ok) {
    const circuitReason = mapWebCircuitReason(res.error.code)
    return {
      checkedAt: nowMs,
      allPassed: false,
      items: [
        mkHealthItem(
          'safety_clear',
          'Gemini Web 桥接状态',
          'fail',
          res.error.message,
          res.error.actionHint
        )
      ],
      processInstanceId: GEMINI_WEB_PROCESS_INSTANCE_ID,
      safetyState: mapWebSafetyState(res.error.code),
      barState: status.consentAccepted ? 'tripped_or_not_ready' : 'unconsented',
      summary: res.error.message,
      ...(circuitReason ? { circuitReason } : {})
    }
  }
  const allPassed = res.pageReady && !status.circuitTripped
  return {
    checkedAt: nowMs,
    allPassed,
    items: [
      mkHealthItem(
        'official_process',
        '隔离浏览器扩展连接',
        status.connected ? 'pass' : 'warn',
        status.connected ? '已通过本机 WS 与隔离浏览器扩展建立连接' : '扩展连接待唤醒'
      ),
      mkHealthItem(
        'editor_ready',
        'Gemini 网页输入就绪',
        res.pageReady ? 'pass' : 'fail',
        res.pageReady ? 'Gemini 网页输入框已就绪' : 'Gemini 网页尚未就绪，请打开隔离窗口确认'
      ),
      mkHealthItem(
        'safety_clear',
        '安全墙与熔断状态',
        status.circuitTripped ? 'fail' : 'pass',
        status.circuitTripped
          ? (status.state.circuit.message ?? '桥接处于安全熔断状态')
          : '未检测到登录墙、验证码或限流拦截'
      )
    ],
    processInstanceId: GEMINI_WEB_PROCESS_INSTANCE_ID,
    ...(res.currentModel ? { detectedModel: res.currentModel } : {}),
    pageView: res.currentMode ?? 'chat',
    ...(res.deepResearchEnabled !== undefined
      ? { deepResearchEnabled: res.deepResearchEnabled }
      : {}),
    safetyState: status.circuitTripped ? mapWebSafetyState(status.state.circuit.reasonCode) : 'ok',
    barState: allPassed ? deriveWebBarState(status, null) : 'tripped_or_not_ready',
    summary: allPassed ? 'Gemini Web 独立隔离浏览器已就绪。' : 'Gemini Web 网页未就绪或已熔断。'
  }
}

export function mapWebControlsToDesktopControls(
  snap: WT.GeminiWebControlsSnapshot
): BT.GeminiDesktopControlsSnapshot {
  return {
    processInstanceId: GEMINI_WEB_PROCESS_INSTANCE_ID,
    uiMode: snap.currentMode ?? 'chat',
    pageView: snap.currentMode ?? 'chat',
    currentModel: snap.currentModel ?? '',
    models: snap.models.map((item) => ({
      id: item.id,
      label: item.label,
      selected: Boolean(item.selected || (snap.currentModel && item.id === snap.currentModel))
    })),
    ...(snap.currentThinkingLevel ? { thinkingLevel: snap.currentThinkingLevel } : {}),
    thinkingLevels: snap.thinkingLevels.map((item) => ({
      id: item.id,
      label: item.label,
      selected: Boolean(
        item.selected || (snap.currentThinkingLevel && item.id === snap.currentThinkingLevel)
      )
    })),
    deepResearchEnabled: Boolean(snap.deepResearchEnabled),
    deepResearchAvailable: snap.deepResearchAvailable,
    foregroundUnchanged: true
  }
}

export function mapWebControlFailure(error: { code: string; message: string }): {
  ok: false
  code: string
  message: string
  foregroundUnchanged: true
} {
  return { ok: false, code: error.code, message: error.message, foregroundUnchanged: true }
}

export {
  mapWebEngineEventToDesktopEvent,
  mapWebGeneratedImages,
  mapWebInteractiveCards,
  mapWebSendOutcome
} from './gemini-web-ipc-event-mapper'
