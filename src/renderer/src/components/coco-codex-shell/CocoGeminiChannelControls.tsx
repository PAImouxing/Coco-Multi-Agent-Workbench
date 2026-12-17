import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Lock,
  Monitor,
  Terminal,
  Zap
} from 'lucide-react'
import {
  COCO_GEMINI_CHANNELS,
  GEMINI_CLI_SLOW_RESPONSE_MS,
  diagnoseGeminiCliErrorText,
  getGeminiChannelMeta,
  type CocoGeminiChannel,
  type GeminiSessionIsolationState
} from './coco-gemini-channels'

export {
  CocoGeminiDesktopRiskModal,
  type CocoGeminiDesktopRiskModalProps,
  type GeminiDesktopInstallStatus
} from './CocoGeminiDesktopRiskModal'

function renderChannelIcon(channel: CocoGeminiChannel): React.JSX.Element {
  if (channel === 'api') {
    return <Zap size={13} aria-hidden="true" />
  }
  if (channel === 'desktop-bridge') {
    return <Monitor size={13} aria-hidden="true" />
  }
  return <Terminal size={13} aria-hidden="true" />
}

export type CocoGeminiChannelSwitcherProps = {
  channel: CocoGeminiChannel
  consentAccepted: boolean
  onSelectChannel: (next: CocoGeminiChannel) => void
  onRequestDesktopRiskModal: () => void
}

export function CocoGeminiChannelSwitcher(
  props: CocoGeminiChannelSwitcherProps
): React.JSX.Element {
  const { channel, consentAccepted, onSelectChannel, onRequestDesktopRiskModal } = props
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const activeMeta = getGeminiChannelMeta(channel)

  useEffect(() => {
    if (!open) {
      return
    }
    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target
      if (
        containerRef.current &&
        target instanceof Node &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleChoose = (next: CocoGeminiChannel): void => {
    setOpen(false)
    if (next === 'desktop-bridge' && !consentAccepted) {
      onRequestDesktopRiskModal()
      return
    }
    onSelectChannel(next)
  }

  return (
    <div ref={containerRef} className="coco-gemini-channel-switcher">
      <button
        type="button"
        className="coco-v2-pill-btn coco-gemini-channel-trigger"
        data-testid="gemini-channel-trigger"
        data-active={open ? 'true' : 'false'}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        {renderChannelIcon(channel)}
        <span>{activeMeta.shortLabel}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      {open ? (
        <div
          className="coco-gemini-channel-popover"
          data-testid="gemini-channel-popover"
          role="listbox"
          aria-label="选择 Gemini 对话通道"
        >
          <div className="coco-gemini-channel-popover-head">
            选择 Gemini 对话通道（切换将新建独立会话，不混用历史记录）
          </div>
          <div className="coco-gemini-channel-options">
            {COCO_GEMINI_CHANNELS.map((item) => {
              const isSelected = item.id === channel
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-testid={`gemini-channel-option-${item.id}`}
                  className={
                    isSelected
                      ? 'coco-gemini-channel-option coco-gemini-channel-option-active'
                      : 'coco-gemini-channel-option'
                  }
                  onClick={() => handleChoose(item.id)}
                >
                  <div className="coco-gemini-channel-option-top">
                    <span className="coco-gemini-channel-option-title">
                      {renderChannelIcon(item.id)}
                      <span>{item.label}</span>
                    </span>
                    <span className="coco-gemini-channel-option-right">
                      <span
                        className={
                          item.badgeTone === 'ok'
                            ? 'coco-gemini-channel-badge coco-gemini-channel-badge-ok'
                            : 'coco-gemini-channel-badge coco-gemini-channel-badge-exp'
                        }
                      >
                        {item.badge}
                      </span>
                      {isSelected ? <Check size={14} aria-hidden="true" /> : null}
                    </span>
                  </div>
                  <div className="coco-gemini-channel-option-desc">{item.desc}</div>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export type CocoGeminiSlowAndErrorBarProps = {
  channel: CocoGeminiChannel
  isWorking: boolean
  errorText?: string | null
  hasGeminiApiToken: boolean
  slowThresholdMs?: number
  onSwitchToApi: () => void
  onSwitchToAntigravity: () => void
  onOpenDesktopRiskModal: () => void
}

export function CocoGeminiSlowAndErrorBar(
  props: CocoGeminiSlowAndErrorBarProps
): React.JSX.Element | null {
  const {
    channel,
    isWorking,
    errorText,
    hasGeminiApiToken,
    slowThresholdMs = GEMINI_CLI_SLOW_RESPONSE_MS,
    onSwitchToApi,
    onSwitchToAntigravity,
    onOpenDesktopRiskModal
  } = props

  const thresholdMs =
    typeof slowThresholdMs === 'number' && Number.isFinite(slowThresholdMs) && slowThresholdMs > 0
      ? slowThresholdMs
      : GEMINI_CLI_SLOW_RESPONSE_MS

  const [elapsedMs, setElapsedMs] = useState(0)

  useEffect(() => {
    if (channel !== 'cli' || !isWorking) {
      return
    }
    const startedAt = Date.now()
    // 兼顾阈值毫秒级精准触发与后续每秒递增读数，且绝不自动中断正在执行的请求
    const thresholdTimer = window.setTimeout(() => {
      setElapsedMs(Date.now() - startedAt)
    }, thresholdMs)
    const stopTick = installWindowVisibilityInterval({
      run: () => setElapsedMs(Date.now() - startedAt),
      intervalMs: 1000
    })

    return () => {
      window.clearTimeout(thresholdTimer)
      stopTick()
      setElapsedMs(0)
    }
  }, [channel, isWorking, thresholdMs])

  const showSlowNotice = channel === 'cli' && isWorking && elapsedMs >= thresholdMs
  const waitedSeconds = Math.max(1, Math.floor(elapsedMs / 1000))
  const errorDiagnosis = diagnoseGeminiCliErrorText(errorText)
  const showMissingApiTokenNotice = channel === 'api' && !hasGeminiApiToken

  if (!showSlowNotice && !errorDiagnosis && !showMissingApiTokenNotice) {
    return null
  }

  return (
    <div className="coco-gemini-status-stack">
      {showSlowNotice ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-slow-bar"
          data-testid="gemini-slow-notice"
          role="status"
        >
          <span className="coco-gemini-notice-text">
            <Clock size={14} aria-hidden="true" />
            <span>
              Gemini CLI 响应较慢（已等待 {waitedSeconds} 秒），当前仍在继续等待且不会自动中断。
            </span>
          </span>
          <div className="coco-gemini-notice-actions">
            <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToApi}>
              切到官方 API
            </button>
            <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToAntigravity}>
              切到 Antigravity
            </button>
          </div>
        </div>
      ) : null}

      {errorDiagnosis ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-error-bar"
          data-testid="gemini-error-notice"
          role="alert"
        >
          <span className="coco-gemini-notice-text">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>{errorDiagnosis.summary}</span>
          </span>
          <div className="coco-gemini-notice-actions">
            {errorDiagnosis.suggestApiSwitch ? (
              <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToApi}>
                切到官方 API
              </button>
            ) : null}
            {errorDiagnosis.suggestAntigravitySwitch ? (
              <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToAntigravity}>
                切到 Antigravity
              </button>
            ) : null}
            <button type="button" className="coco-v2-pill-btn" onClick={onOpenDesktopRiskModal}>
              了解桌面端桥接
            </button>
          </div>
        </div>
      ) : null}

      {showMissingApiTokenNotice ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-api-tip-bar"
          data-testid="gemini-api-missing-notice"
          role="status"
        >
          <span className="coco-gemini-notice-text">
            <Zap size={14} aria-hidden="true" />
            <span>尚未配置 Google Gemini API 令牌，配置后即可零安装直连</span>
          </span>
          <div className="coco-gemini-notice-actions">
            <button type="button" className="coco-v2-btn-primary" onClick={onSwitchToApi}>
              配置 API 令牌
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export type CocoGeminiChannelReadonlyBarProps = {
  isolation: NonNullable<GeminiSessionIsolationState>
  onCreateNewSession: () => void
  onSwitchToCli: () => void
  onSwitchToApi: () => void
  onOpenRiskModal: () => void
  onOpenApiTokenSettings?: () => void
}

export function CocoGeminiChannelReadonlyBar(
  props: CocoGeminiChannelReadonlyBarProps
): React.JSX.Element {
  const {
    isolation,
    onCreateNewSession,
    onSwitchToCli,
    onSwitchToApi,
    onOpenRiskModal,
    onOpenApiTokenSettings
  } = props

  const wrap = (message: string, actions: React.JSX.Element): React.JSX.Element => (
    <div
      className="coco-v2-removed-agent-bar coco-gemini-readonly-bar"
      data-testid="gemini-readonly-bar"
      role="status"
    >
      <span className="coco-gemini-readonly-text">
        <Lock size={14} aria-hidden="true" />
        <span>{message}</span>
      </span>
      <div className="coco-v2-removed-agent-actions">{actions}</div>
    </div>
  )

  if (isolation.reason === 'legacy-unknown-channel') {
    return wrap(
      '该历史记录缺少 Gemini 通道来源标识，当前保持只读查看，绝不静默转发。',
      <button type="button" className="coco-v2-btn-primary" onClick={onCreateNewSession}>
        新建独立会话
      </button>
    )
  }

  if (isolation.reason === 'account-mismatch-or-unavailable') {
    return wrap(
      '该历史会话绑定的官方 Gemini API 令牌已失效、被删除或端点已变更，为防止跨账号混发已保持只读。',
      <>
        <button type="button" className="coco-v2-btn-primary" onClick={onCreateNewSession}>
          新建当前通道会话
        </button>
        <button
          type="button"
          className="coco-v2-pill-btn"
          onClick={onOpenApiTokenSettings ?? onSwitchToApi}
        >
          配置 API 令牌
        </button>
      </>
    )
  }

  if (isolation.reason === 'channel-mismatch') {
    const sessionChannelLabel = isolation.sessionChannel
      ? getGeminiChannelMeta(isolation.sessionChannel).shortLabel
      : '原通道'
    const activeChannelLabel = getGeminiChannelMeta(isolation.activeChannel).shortLabel
    const handleReturnOriginalChannel = (): void => {
      if (isolation.sessionChannel === 'api') {
        onSwitchToApi()
      } else if (isolation.sessionChannel === 'desktop-bridge') {
        onOpenRiskModal()
      } else {
        onSwitchToCli()
      }
    }
    return wrap(
      `该历史会话归属「${sessionChannelLabel}」，与当前所选「${activeChannelLabel}」隔离，当前保持只读查看。`,
      <>
        <button type="button" className="coco-v2-btn-primary" onClick={onCreateNewSession}>
          新建当前通道会话
        </button>
        <button type="button" className="coco-v2-pill-btn" onClick={handleReturnOriginalChannel}>
          切回原通道
        </button>
      </>
    )
  }

  return wrap(
    '实验性桌面端桥接第一波仅开放界面、风险确认与只读检测，发送功能将于第二波 5 项兼容验证后正式解锁。',
    <>
      <button type="button" className="coco-v2-pill-btn" onClick={onOpenRiskModal}>
        查看风险说明
      </button>
      <button type="button" className="coco-v2-btn-secondary" onClick={onSwitchToCli}>
        切回官方命令行
      </button>
      <button type="button" className="coco-v2-btn-primary" onClick={onSwitchToApi}>
        切到官方 API
      </button>
    </>
  )
}
