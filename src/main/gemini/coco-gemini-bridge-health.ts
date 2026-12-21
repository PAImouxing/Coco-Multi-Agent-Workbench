import type {
  GeminiDesktopCircuitReason,
  GeminiDesktopCircuitState,
  GeminiDesktopHealthCheckItem,
  GeminiDesktopHealthReport,
  GeminiDesktopQuotaSnapshot
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import {
  buildBinaryFailedHealthReport,
  buildProbeErrorHealthReport
} from './coco-gemini-bridge-health-fallbacks'
import {
  deriveGeminiBridgeBarState,
  mapSafetyToCircuitReason
} from './coco-gemini-bridge-preconditions'
import {
  buildChatAndEditorHealthItems,
  normalizeBridgePageView,
  normalizeWireInteractiveCards
} from './coco-gemini-bridge-wire-normalize'
import type { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type {
  BridgeProbePayload,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport'

export {
  buildBinaryFailedHealthReport,
  buildProbeErrorHealthReport,
  deriveGeminiBridgeBarState,
  mapSafetyToCircuitReason
}

const MAX_DETECTED_MODEL_LENGTH = 64

function normalizeDetectedModel(value: unknown): string | undefined {
  // Trim and cap untrusted UIA button labels before surfacing in health reports.
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }
  return trimmed.slice(0, MAX_DETECTED_MODEL_LENGTH)
}

function makeHealthItem(
  id: GeminiDesktopHealthCheckItem['id'],
  label: string,
  ok: boolean,
  detail: string,
  actionHint: string
): GeminiDesktopHealthCheckItem {
  return { id, label, status: ok ? 'pass' : 'fail', detail, ...(ok ? {} : { actionHint }) }
}

export function evaluateProbeHealthReport(params: {
  now: number
  probe: BridgeProbePayload
  consentAccepted: boolean
  quota: GeminiDesktopQuotaSnapshot
  circuit: GeminiDesktopCircuitState
}): {
  report: GeminiDesktopHealthReport
  canClearCircuit: boolean
} {
  const { now, probe, consentAccepted, quota, circuit } = params
  const officialOk =
    probe.window_found &&
    !probe.multiple_windows &&
    probe.is_app_executable &&
    probe.signature_valid
  const virtualDesktopOk =
    probe.window_found && !probe.multiple_windows && probe.isolated_other_desktop
  const windowVisibleOk = probe.window_found && !probe.multiple_windows && !probe.minimized
  const pageView =
    normalizeBridgePageView(probe.page_view) ??
    (probe.is_task_mode || probe.task_button_state === 'on'
      ? 'task'
      : probe.in_chat_mode
        ? 'chat'
        : undefined)
  const nonChatPageName =
    typeof probe.non_chat_page_name === 'string' ? probe.non_chat_page_name.trim() : ''
  const isNonChatPage =
    pageView === 'non_chat_page' && !probe.editor_found && probe.safety_state === 'ok'
  const isTaskMode = Boolean(
    probe.editor_found &&
    (probe.is_task_mode === true || pageView === 'task' || probe.task_button_state === 'on')
  )
  const chatModeOk = windowVisibleOk && (probe.in_chat_mode || isTaskMode)
  const interactiveCards = chatModeOk
    ? normalizeWireInteractiveCards(probe.interactive_cards, probe.safety_state)
    : []
  const editorReadyOk = windowVisibleOk && probe.editor_found && !probe.busy && probe.editor_empty
  const probeSafetyOk = probe.safety_state === 'ok' && !probe.has_confirm_card
  const safetyClearOk = probeSafetyOk && !circuit.tripped

  const items: GeminiDesktopHealthCheckItem[] = [
    {
      id: 'binary_integrity',
      label: '原生小组件与完整性校验',
      status: 'pass',
      detail: '已通过 .NET 4.x 与 SHA-256 完整性验真'
    },
    makeHealthItem(
      'official_process',
      '官方 Gemini 桌面端与 Google LLC 签名',
      officialOk,
      !probe.window_found
        ? '未检测到运行中的官方 Gemini 桌面端窗口'
        : probe.multiple_windows
          ? '检测到多个 Gemini 窗口，为防串台已拒绝连接'
          : !probe.signature_valid
            ? `进程数字签名校验失败（${probe.signature_error || '非 Google LLC 签名'}）`
            : `已验证官方进程 PID ${probe.pid}（Google LLC）`,
      '请只保留 1 个官方安装的 Gemini 桌面端窗口运行。'
    ),
    makeHealthItem(
      'virtual_desktop',
      '双重虚拟桌面防抢焦隔离',
      virtualDesktopOk,
      virtualDesktopOk
        ? '已隔离在非当前虚拟桌面（桌面 2），零抢焦就绪'
        : probe.on_current_virtual_desktop
          ? '窗口位于当前桌面或被固定到所有桌面，未满足防抢焦隔离'
          : '未检测到窗口处于后台虚拟桌面隔离态（DWM 未隐藏）',
      '请按 Win+Tab 将 Gemini 窗口移至桌面 2，并取消「在所有桌面上显示」。'
    ),
    makeHealthItem(
      'window_visible',
      '窗口未最小化',
      windowVisibleOk,
      windowVisibleOk ? '窗口处于非最小化可见态' : 'Gemini 窗口已最小化，系统无法无障碍读取',
      '请在桌面 2 还原 Gemini 窗口（勿最小化）。'
    ),
    ...buildChatAndEditorHealthItems({
      chatModeOk,
      isTaskMode,
      isNonChatPage,
      nonChatPageName,
      editorReadyOk,
      editorFound: probe.editor_found,
      busy: probe.busy,
      editorEmpty: probe.editor_empty
    }),
    makeHealthItem(
      'safety_clear',
      '无验证码 / 确认卡 / 异常熔断',
      safetyClearOk,
      !probeSafetyOk
        ? `检测到异常界面状态（${probe.safety_state}）：${probe.safety_reason || '需人工处理'}`
        : circuit.tripped
          ? circuit.message || '处于异常熔断保护中，请确认桌面端状态后点击「重新检查」'
          : '界面状态干净，无验证码、登录墙或权限确认卡',
      '请前往桌面 2 人工处理后，回到 Coco 点击「重新检查」恢复。'
    )
  ]

  const allPassed = items.every((item) => item.status === 'pass')
  const firstFail = items.find((item) => item.status !== 'pass')
  const circuitReason: GeminiDesktopCircuitReason | undefined = !probeSafetyOk
    ? (mapSafetyToCircuitReason(probe.safety_state) ?? 'confirm_card')
    : !probe.window_found
      ? 'ui_changed'
      : probe.multiple_windows
        ? 'multiple_windows'
        : !probe.signature_valid || !probe.is_app_executable
          ? 'signature_invalid'
          : !probe.isolated_other_desktop
            ? 'desktop_not_isolated'
            : probe.minimized
              ? 'minimized'
              : isNonChatPage
                ? 'non_chat_page'
                : !chatModeOk || !probe.editor_found
                  ? 'ui_changed'
                  : undefined
  const detectedModel = normalizeDetectedModel(probe.detected_model)
  const draft: GeminiDesktopHealthReport = {
    checkedAt: now,
    allPassed,
    items,
    ...(probe.process_instance_id ? { processInstanceId: probe.process_instance_id } : {}),
    ...(probe.transcript_fingerprint
      ? { transcriptFingerprint: probe.transcript_fingerprint }
      : {}),
    ...(detectedModel ? { detectedModel } : {}),
    ...(pageView ? { pageView } : {}),
    ...(nonChatPageName ? { nonChatPageName } : {}),
    ...(typeof probe.deep_research_enabled === 'boolean'
      ? { deepResearchEnabled: probe.deep_research_enabled }
      : {}),
    ...(interactiveCards.length > 0 ? { interactiveCards } : {}),
    safetyState: probe.safety_state,
    barState: 'ready',
    summary: allPassed
      ? '7 项体检全部通过，可在当前会话低频手动发送'
      : firstFail?.detail || '环境未就绪，请先按提示排查',
    ...(circuitReason ? { circuitReason } : {})
  }
  return {
    report: {
      ...draft,
      barState: deriveGeminiBridgeBarState({ consentAccepted, quota, circuit, lastHealth: draft })
    },
    canClearCircuit:
      officialOk &&
      virtualDesktopOk &&
      windowVisibleOk &&
      chatModeOk &&
      probe.editor_found &&
      probeSafetyOk
  }
}

export async function executeGeminiBridgeHealthCheck(params: {
  now: number
  inFlight: boolean
  clearCircuit?: boolean
  activeRequestId?: string
  store: GeminiDesktopBridgeStore
  transport: GeminiDesktopBridgeTransport
}): Promise<GeminiDesktopHealthReport> {
  const { now, inFlight, clearCircuit, activeRequestId, store, transport } = params
  const state = await store.load(now, { activeRequestId })
  const quota = await store.getQuotaSnapshot(now, inFlight, { activeRequestId })
  const binaryCheck = await transport.verifyBinary()
  if (!binaryCheck.ok) {
    return buildBinaryFailedHealthReport({
      now,
      binaryCheck,
      consentAccepted: state.consent.accepted,
      quota,
      circuit: state.circuit
    })
  }
  let probe
  try {
    probe = await transport.probe()
  } catch (error) {
    return buildProbeErrorHealthReport(now, error instanceof Error ? error.message : String(error))
  }
  let circuit = state.circuit
  const firstPass = evaluateProbeHealthReport({
    now,
    probe,
    consentAccepted: state.consent.accepted,
    quota,
    circuit
  })
  if (clearCircuit && circuit.tripped && firstPass.canClearCircuit) {
    circuit = await store.clearCircuitBreaker(now, activeRequestId)
  }
  return evaluateProbeHealthReport({
    now,
    probe,
    consentAccepted: state.consent.accepted,
    quota,
    circuit
  }).report
}
