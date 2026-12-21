import {
  isForbiddenGeminiCardActionName,
  type GeminiDesktopCardActionResult
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { BridgeControlsEngineDeps } from './coco-gemini-bridge-controls'
import { normalizeWireInteractiveCards } from './coco-gemini-bridge-wire-normalize'

export type BridgeClickCardActionInput = {
  expectedProcessInstanceId: string
  expectedCardFingerprint: string
  buttonName: string
  sessionId?: string
  customInputText?: string
  windowVisible: boolean
}

export type BridgeCardActionGuardState = {
  controlLockHeld: boolean
  sendLockHeld: boolean
  activeRun: { sessionId: string; phase: 'preparing' | 'invoking' | 'streaming' } | null
}

export function checkBridgeCardActionConcurrency(
  state: BridgeCardActionGuardState,
  sessionId?: string
): GeminiDesktopCardActionResult | null {
  if (
    state.controlLockHeld ||
    (state.sendLockHeld && (!state.activeRun || state.activeRun.phase !== 'streaming'))
  ) {
    return {
      ok: false,
      code: 'single_flight_busy',
      message: '桌面端桥接正在发送或执行其他操作（全应用单飞锁定），请稍后再试。'
    }
  }
  const sid = sessionId?.trim()
  if (state.activeRun && sid && state.activeRun.sessionId !== sid) {
    return {
      ok: false,
      code: 'session_switched',
      message: '当前桌面端正在处理其他会话，禁止跨会话点击旧卡片。'
    }
  }
  return null
}

export async function executeBridgeClickCardAction(
  deps: BridgeControlsEngineDeps,
  params: BridgeClickCardActionInput
): Promise<GeminiDesktopCardActionResult> {
  if (!params.windowVisible) {
    return {
      ok: false,
      code: 'window_not_visible',
      message: '仅允许在 Coco 主窗口可见时由用户亲自点击触发桌面端卡片操作。'
    }
  }
  const state = await deps.store.load(deps.now(), { activeRequestId: deps.activeRequestId })
  if (!state.consent.accepted) {
    return { ok: false, code: 'consent_required', message: '请先同意桌面端桥接风险知情说明。' }
  }
  if (deps.lastHealth) {
    if (
      deps.lastHealth.pageView === 'non_chat_page' ||
      deps.lastHealth.items.some((item) => item.id === 'chat_mode' && item.status !== 'pass')
    ) {
      return {
        ok: false,
        code: 'not_in_chat_mode',
        message: '仅允许在对话或工作模式下操作镜面卡片，非交互页请先切回对话或任务界面。'
      }
    }
    if (
      deps.lastHealth.safetyState === 'captcha' ||
      deps.lastHealth.safetyState === 'auth_wall' ||
      deps.lastHealth.safetyState === 'rate_limited'
    ) {
      return {
        ok: false,
        code: 'blocked_safety_wall',
        message: '检测到验证码、登录墙或限流拦截，严禁通过桥接点击卡片，请前往官方桌面端处理。'
      }
    }
  }
  const expectedProcessInstanceId = params.expectedProcessInstanceId.trim()
  const expectedCardFingerprint = params.expectedCardFingerprint.trim()
  const buttonName = params.buttonName.trim()
  if (!expectedProcessInstanceId || !expectedCardFingerprint || !buttonName) {
    return {
      ok: false,
      code: 'missing_card_binding',
      message: '卡片操作缺少进程实例、卡片指纹或精确按钮名。'
    }
  }
  if (isForbiddenGeminiCardActionName(params.buttonName)) {
    return {
      ok: false,
      code: 'forbidden_action',
      message: '出于安全限制，禁止通过桥接点击「始终允许 / 记住选择」类持久授权按钮。'
    }
  }

  let expectedTranscriptFingerprint = ''
  let expectedPrompt = ''
  let baselineTail = ''
  const sessionId = params.sessionId?.trim()
  if (sessionId) {
    // Reject stale card actions on frozen sessions or after desktop process restart.
    if (state.frozenSessions[sessionId]) {
      return {
        ok: false,
        code: 'session_frozen',
        message: '该会话已因桌面端切换或重启冻结，禁止继续点击旧卡片。'
      }
    }
    const anchor = deps.getSessionAnchor?.(sessionId) ?? state.sessionAnchors[sessionId] ?? null
    const activeCtx = deps.getActiveRunForSession?.(sessionId) ?? null
    if (anchor?.processInstanceId && anchor.processInstanceId !== expectedProcessInstanceId) {
      return {
        ok: false,
        code: 'session_switched',
        message: '桌面端进程实例已变化，旧会话卡片已失效。'
      }
    }
    expectedTranscriptFingerprint =
      activeCtx?.baselineFingerprint || anchor?.transcriptFingerprint || ''
    expectedPrompt = activeCtx?.expectedPrompt || ''
    baselineTail = activeCtx?.baselineTail || ''
  }

  if (!deps.transport.clickCardAction) {
    return { ok: false, code: 'unsupported', message: '当前桥接传输层不支持镜面卡片操作。' }
  }
  try {
    const raw = await deps.transport.clickCardAction({
      expectedProcessInstanceId,
      expectedCardFingerprint,
      buttonName,
      ...(typeof params.customInputText === 'string' && params.customInputText.length > 0
        ? { customInputText: params.customInputText.slice(0, 2000) }
        : {}),
      ...(expectedTranscriptFingerprint ? { expectedTranscriptFingerprint } : {}),
      ...(expectedPrompt ? { expectedPrompt } : {}),
      ...(baselineTail ? { baselineTail } : {})
    })
    if (!raw || !raw.ok) {
      return {
        ok: false,
        code: raw?.code || 'card_action_failed',
        message: raw?.error || '桌面端卡片已变化或操作未成功，请刷新状态后重试。',
        ...(typeof raw?.foreground_unchanged === 'boolean'
          ? { foregroundUnchanged: raw.foreground_unchanged }
          : {})
      }
    }
    const refreshedCards = Array.isArray(raw.interactive_cards)
      ? normalizeWireInteractiveCards(raw.interactive_cards, 'ok')
      : undefined
    return {
      ok: true,
      foregroundUnchanged: raw.foreground_unchanged !== false,
      ...(typeof raw.transcript_fingerprint === 'string' && raw.transcript_fingerprint
        ? { transcriptFingerprint: raw.transcript_fingerprint }
        : {}),
      ...(refreshedCards !== undefined ? { interactiveCards: refreshedCards } : {})
    }
  } catch (error) {
    return {
      ok: false,
      code: 'card_action_failed',
      message: error instanceof Error ? error.message : String(error)
    }
  }
}
