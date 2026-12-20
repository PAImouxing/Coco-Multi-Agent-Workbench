import type {
  GeminiDesktopCircuitState,
  GeminiDesktopHealthCheckItem,
  GeminiDesktopHealthReport,
  GeminiDesktopQuotaSnapshot
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { CocoGeminiBridgeBinaryCheckResult } from './coco-gemini-bridge-binary'
import { deriveGeminiBridgeBarState } from './coco-gemini-bridge-preconditions'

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
