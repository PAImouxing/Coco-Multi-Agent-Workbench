import type React from 'react'
import { AlertTriangle } from 'lucide-react'
import {
  GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT,
  GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT,
  type GeminiDesktopBridgeBarState,
  type GeminiDesktopStatusSnapshot
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { CocoGeminiDesktopHealthCard } from './CocoGeminiDesktopHealthCard'

export type CocoGeminiDesktopStatusBarProps = {
  status: GeminiDesktopStatusSnapshot | null
  consentAccepted: boolean
  checkingHealth: boolean
  isStreaming: boolean
  cooldownRemainingSec: number
  elapsedSec: number
  unknownSendResult: boolean
  onOpenRiskModal: () => void
  onOpenHealthModal: () => void
  onRecheck: () => void
  onRevokeConsent: () => void
  onStopGeneration: () => void
  onSwitchToApi: () => void
}

function resolveBarState(props: CocoGeminiDesktopStatusBarProps): GeminiDesktopBridgeBarState {
  if (!props.consentAccepted) {
    return 'unconsented'
  }
  if (props.isStreaming || props.cooldownRemainingSec > 0) {
    return 'busy_or_cooldown'
  }
  return props.status?.barState ?? 'ready'
}

export function CocoGeminiDesktopStatusBar(
  props: CocoGeminiDesktopStatusBarProps
): React.JSX.Element | null {
  const {
    status,
    checkingHealth,
    isStreaming,
    cooldownRemainingSec,
    elapsedSec,
    unknownSendResult,
    onOpenRiskModal,
    onOpenHealthModal,
    onRecheck,
    onStopGeneration,
    onSwitchToApi
  } = props

  const barState = resolveBarState(props)
  if (barState === 'ready' && !unknownSendResult) {
    return null
  }
  const dailyUsed = status?.quota.dailyUsed ?? 0
  const dailyLimit = status?.quota.dailyLimit ?? GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT
  const hourlyUsed = status?.quota.hourlyUsed ?? 0
  const hourlyLimit = status?.quota.hourlyLimit ?? GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT
  const quotaChip = `今日 ${dailyUsed}/${dailyLimit} · 本小时 ${hourlyUsed}/${hourlyLimit}`
  const lastHealth = status?.lastHealth ?? null
  const failedCount = lastHealth
    ? lastHealth.items.filter((item) => item.status !== 'pass').length
    : 0

  return (
    <div className="coco-gemini-status-stack" data-testid="gemini-desktop-status-stack">
      {barState === 'unconsented' ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-bridge-bar-blocked"
          data-testid="gemini-bridge-bar"
          data-bar-state="unconsented"
          role="status"
        >
          <div className="coco-gemini-bridge-row">
            <div className="coco-gemini-bridge-left">
              <span className="coco-gemini-bridge-dot coco-gemini-bridge-dot-fail" />
              <span className="coco-gemini-bridge-title">尚未启用桌面端桥接授权</span>
              <span className="coco-gemini-bridge-sub">
                需先阅读并确认风险说明（支持随时撤销，官方 API 永久默认且不受影响）
              </span>
            </div>
            <div className="coco-gemini-notice-actions">
              <button type="button" className="coco-v2-btn-primary" onClick={onOpenRiskModal}>
                查看风险并启用
              </button>
              <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToApi}>
                改用官方 API
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {barState === 'busy_or_cooldown' && isStreaming ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-bridge-bar-sending"
          data-testid="gemini-bridge-bar"
          data-bar-state="busy_or_cooldown"
          role="status"
        >
          <div className="coco-gemini-bridge-row">
            <div className="coco-gemini-bridge-left">
              <span className="coco-gemini-bridge-dot coco-gemini-bridge-dot-sending" />
              <span className="coco-gemini-bridge-title">桌面 2 后台生成中</span>
              <span className="coco-gemini-bridge-sub">
                实时增量回显 · 全应用单飞（不影响其他代理 / API）
              </span>
            </div>
            <div className="coco-gemini-notice-actions">
              <span className="coco-gemini-quota-chip">已用 {elapsedSec}s / 180s</span>
              <span className="coco-gemini-quota-chip">{quotaChip}</span>
              <button
                type="button"
                className="coco-v2-pill-btn coco-gemini-pill-danger"
                onClick={onStopGeneration}
              >
                停止等待
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {barState === 'busy_or_cooldown' && !isStreaming ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-bridge-bar-cooldown"
          data-testid="gemini-bridge-bar"
          data-bar-state="busy_or_cooldown"
          role="status"
        >
          <div className="coco-gemini-bridge-row">
            <div className="coco-gemini-bridge-left">
              <span className="coco-gemini-bridge-dot coco-gemini-bridge-dot-warn" />
              <span className="coco-gemini-bridge-title">
                提交冷却中：还剩 {cooldownRemainingSec} 秒
              </span>
              <span className="coco-gemini-bridge-sub">可继续写草稿 · 跨重启保留，重检不清零</span>
            </div>
            <div className="coco-gemini-notice-actions">
              <span className="coco-gemini-quota-chip">{quotaChip}</span>
              <button type="button" className="coco-v2-pill-btn" onClick={onOpenHealthModal}>
                7 项体检
              </button>
              <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToApi}>
                改用官方 API
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {barState === 'tripped_or_not_ready' ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-bridge-bar-blocked"
          data-testid="gemini-bridge-bar"
          data-bar-state="tripped_or_not_ready"
          role="alert"
        >
          <div className="coco-gemini-bridge-row">
            <div className="coco-gemini-bridge-left">
              <span className="coco-gemini-bridge-dot coco-gemini-bridge-dot-fail" />
              <span className="coco-gemini-bridge-title">
                {status?.circuit.tripped
                  ? '桥接已熔断保护'
                  : `环境未就绪（${failedCount || 1} 项体检未通过）`}
              </span>
              <span className="coco-gemini-bridge-sub">
                {status?.circuit.message ||
                  lastHealth?.summary ||
                  '已在发送前拦截、未扣配额 · 按提示处理后点击重新检查'}
              </span>
            </div>
            <div className="coco-gemini-notice-actions">
              <button
                type="button"
                className="coco-v2-btn-primary"
                disabled={checkingHealth}
                onClick={onRecheck}
              >
                {checkingHealth ? '检查中...' : '重新检查'}
              </button>
              <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToApi}>
                改用官方 API
              </button>
            </div>
          </div>
          {lastHealth ? (
            <div className="coco-gemini-blocked-checks">
              <CocoGeminiDesktopHealthCard
                report={lastHealth}
                loading={checkingHealth}
                showRecheckButton={false}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {barState === 'quota_exhausted' ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-bridge-bar-blocked"
          data-testid="gemini-bridge-bar"
          data-bar-state="quota_exhausted"
          role="status"
        >
          <div className="coco-gemini-bridge-row">
            <div className="coco-gemini-bridge-left">
              <span className="coco-gemini-bridge-dot coco-gemini-bridge-dot-fail" />
              <span className="coco-gemini-bridge-title">本机桌面端桥接配额已达上限</span>
              <span className="coco-gemini-bridge-sub">
                跨重启保留且重检不清零，仅限制本通道，官方 API 仍可直连
              </span>
            </div>
            <div className="coco-gemini-notice-actions">
              <span className="coco-gemini-quota-chip">{quotaChip}</span>
              <button type="button" className="coco-v2-btn-primary" onClick={onSwitchToApi}>
                改用官方 API
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {unknownSendResult ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-slow-bar"
          data-testid="gemini-unknown-send-notice"
          role="alert"
        >
          <span className="coco-gemini-notice-text">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>
              上次发送结果未知（照计配额，严禁自动重发）：请先切到桌面 2
              核实是否已发出，再决定是否手动重发。
            </span>
          </span>
        </div>
      ) : null}
    </div>
  )
}
