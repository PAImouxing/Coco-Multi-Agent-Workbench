import type {
  GeminiDesktopCircuitReason,
  GeminiDesktopCircuitState,
  GeminiDesktopHealthCheckItem,
  GeminiDesktopHealthReport,
  GeminiDesktopQuotaSnapshot
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { CocoGeminiBridgeBinaryCheckResult } from './coco-gemini-bridge-binary'
import {
  deriveGeminiBridgeBarState,
  mapSafetyToCircuitReason
} from './coco-gemini-bridge-preconditions'
import type { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type {
  BridgeProbePayload,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport'

export { deriveGeminiBridgeBarState, mapSafetyToCircuitReason }

const PENDING_ITEM_META: readonly (readonly [GeminiDesktopHealthCheckItem['id'], string])[] = [
  ['official_process', '官方 Gemini 桌面端与 Google LLC 签名'],
  ['virtual_desktop', '双重虚拟桌面防抢焦隔离'],
  ['window_visible', '窗口未最小化'],
  ['chat_mode', '仅限对话模式（Chat Mode）'],
  ['editor_ready', '输入框空闲且为空'],
  ['safety_clear', '无验证码 / 确认卡 / 异常熔断']
]

function makePendingItems(detail: string): GeminiDesktopHealthCheckItem[] {
  return PENDING_ITEM_META.map(([id, label]) => ({ id, label, status: 'warn', detail }))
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

export function buildBinaryFailedHealthReport(params: {
  now: number
  binaryCheck: Extract<CocoGeminiBridgeBinaryCheckResult, { ok: false }>
  consentAccepted: boolean
  quota: GeminiDesktopQuotaSnapshot
  circuit: GeminiDesktopCircuitState
}): GeminiDesktopHealthReport {
  const { now, binaryCheck, consentAccepted, quota, circuit } = params
  const items: GeminiDesktopHealthCheckItem[] = [
    {
      id: 'binary_integrity',
      label: '原生小组件与完整性校验',
      status: 'fail',
      detail: binaryCheck.message,
      actionHint: binaryCheck.guidance
    },
    ...makePendingItems('等待小组件校验通过后检测')
  ]
  const draft: GeminiDesktopHealthReport = {
    checkedAt: now,
    allPassed: false,
    items,
    safetyState: 'ok',
    barState: 'tripped_or_not_ready',
    summary: binaryCheck.message,
    circuitReason: 'binary_unverified'
  }
  return {
    ...draft,
    barState: deriveGeminiBridgeBarState({ consentAccepted, quota, circuit, lastHealth: draft })
  }
}

export function buildProbeErrorHealthReport(
  now: number,
  message: string
): GeminiDesktopHealthReport {
  return {
    checkedAt: now,
    allPassed: false,
    items: [
      {
        id: 'binary_integrity',
        label: '原生小组件与完整性校验',
        status: 'pass',
        detail: 'SHA-256 校验通过'
      },
      {
        id: 'official_process',
        label: '官方 Gemini 桌面端与 Google LLC 签名',
        status: 'fail',
        detail: `探测失败：${message}`,
        actionHint: '请确认官方 Gemini 桌面端正常运行，然后点击「重新检查」。'
      },
      ...makePendingItems('未完成检测').slice(1)
    ],
    safetyState: 'ok',
    barState: 'tripped_or_not_ready',
    summary: `桌面端探测失败：${message}`,
    circuitReason: 'ui_changed'
  }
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
  const chatModeOk = windowVisibleOk && probe.in_chat_mode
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
    makeHealthItem(
      'chat_mode',
      '仅限对话模式（Chat Mode）',
      chatModeOk,
      chatModeOk
        ? '当前为对话模式（Chat Mode）'
        : '当前不在对话模式（Coco 严禁自动切换模式或触碰任务模式）',
      '请手动在桌面 2 将 Gemini 切回「对话」模式。'
    ),
    makeHealthItem(
      'editor_ready',
      '输入框空闲且为空',
      editorReadyOk,
      !probe.editor_found
        ? '未找到聊天输入框（可能未登录或界面改版）'
        : probe.busy
          ? 'Gemini 桌面端正在生成回答，当前忙碌'
          : !probe.editor_empty
            ? '桌面端输入框内已有未发内容，为防误拼接已拦截'
            : '输入框空闲且为空，可安全写入',
      '请等待桌面端回复结束并清空其输入框后再试。'
    ),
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
              : !probe.in_chat_mode || !probe.editor_found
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
