import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, Lock, Monitor, Zap } from 'lucide-react'
import type { CocoAttachedFile } from './coco-codex-shell-types'
import {
  COCO_GEMINI_CHANNELS,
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
  return <Lock size={13} aria-hidden="true" />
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
            选择 Gemini 通道（已移除命令行通道 · 各通道会话严格隔离）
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
  errorText?: string | null
  hasGeminiApiToken: boolean
  onSwitchToApi: () => void
  onSwitchToAntigravity: () => void
  onOpenDesktopRiskModal: () => void
}

export function CocoGeminiSlowAndErrorBar(
  props: CocoGeminiSlowAndErrorBarProps
): React.JSX.Element | null {
  const {
    channel,
    errorText,
    hasGeminiApiToken,
    onSwitchToApi,
    onSwitchToAntigravity,
    onOpenDesktopRiskModal
  } = props

  const cleanedError = typeof errorText === 'string' ? errorText.trim().replace(/\s+/g, ' ') : ''
  const showMissingApiTokenNotice = channel === 'api' && !hasGeminiApiToken

  if (!cleanedError && !showMissingApiTokenNotice) {
    return null
  }

  return (
    <div className="coco-gemini-status-stack">
      {cleanedError ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-error-bar"
          data-testid="gemini-error-notice"
          role="alert"
        >
          <span className="coco-gemini-notice-text">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>Gemini 官方接口报错：{cleanedError}</span>
          </span>
          <div className="coco-gemini-notice-actions">
            <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToApi}>
              {hasGeminiApiToken ? '检查 API 配置' : '配置 API 令牌'}
            </button>
            <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToAntigravity}>
              切到 Antigravity
            </button>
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
            <span>
              官方 API 直连已就绪：配置 Google Gemini API 令牌即可零安装流式开聊；个人号也可改用
              Antigravity
            </span>
          </span>
          <div className="coco-gemini-notice-actions">
            <button type="button" className="coco-v2-btn-primary" onClick={onSwitchToApi}>
              配置 API 令牌
            </button>
            <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToAntigravity}>
              改用 Antigravity
            </button>
            <button type="button" className="coco-v2-pill-btn" onClick={onOpenDesktopRiskModal}>
              桌面端桥接（第二波）
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export type CocoGeminiChannelReadonlyBarProps = {
  isolation: NonNullable<GeminiSessionIsolationState>
  legacyDraftText?: string | null
  legacyDraft?: { text: string; files: CocoAttachedFile[] } | null
  onCreateNewSession: () => void
  onSwitchToApi: () => void
  onSwitchToAntigravity?: () => void
  onOpenRiskModal: () => void
  onOpenApiTokenSettings?: () => void
  onCopyLegacyDraft?: () => void
}

export function CocoGeminiChannelReadonlyBar(
  props: CocoGeminiChannelReadonlyBarProps
): React.JSX.Element {
  const {
    isolation,
    legacyDraftText,
    legacyDraft,
    onCreateNewSession,
    onSwitchToApi,
    onSwitchToAntigravity,
    onOpenRiskModal,
    onOpenApiTokenSettings,
    onCopyLegacyDraft
  } = props

  const rawDraftText = legacyDraft ? legacyDraft.text : (legacyDraftText ?? '')
  const draftFiles = legacyDraft?.files ?? []
  const hasDraft = rawDraftText.length > 0 || draftFiles.length > 0
  const handleCopyDraft = (): void => {
    if (onCopyLegacyDraft) {
      onCopyLegacyDraft()
      return
    }
    if (
      rawDraftText.length > 0 &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard?.writeText
    ) {
      void navigator.clipboard.writeText(rawDraftText).catch(() => undefined)
    }
  }
  const legacyDraftBody = hasDraft ? (
    <div className="coco-gemini-legacy-draft" data-testid="gemini-legacy-draft">
      <span className="coco-gemini-legacy-draft-label">已保留的未发草稿（只读）：</span>
      {rawDraftText.length > 0 ? (
        <span style={{ whiteSpace: 'pre-wrap' }} data-testid="gemini-legacy-draft-text">
          {rawDraftText}
        </span>
      ) : null}
      {draftFiles.length > 0 ? (
        <span data-testid="gemini-legacy-draft-files">
          {rawDraftText.length > 0 ? ' · ' : ''}附件：{draftFiles.map((f) => f.name).join('、')}
        </span>
      ) : null}
    </div>
  ) : undefined
  const copyDraftButton =
    rawDraftText.length > 0 ? (
      <button type="button" className="coco-v2-pill-btn" onClick={handleCopyDraft}>
        复制未发草稿
      </button>
    ) : null

  const wrap = (
    message: string,
    actions: React.JSX.Element,
    extraBody: React.JSX.Element | undefined = legacyDraftBody
  ): React.JSX.Element => (
    <div
      className="coco-v2-removed-agent-bar coco-gemini-readonly-bar"
      data-testid="gemini-readonly-bar"
      role="status"
    >
      <div className="coco-gemini-readonly-body">
        <span className="coco-gemini-readonly-text">
          <Lock size={14} aria-hidden="true" />
          <span>{message}</span>
        </span>
        {extraBody}
      </div>
      <div className="coco-v2-removed-agent-actions">
        {actions}
        {copyDraftButton}
      </div>
    </div>
  )

  if (isolation.reason === 'cli-channel-removed') {
    return wrap(
      '此会话或配置来自已下线的 Gemini CLI 通道，历史记录与未发草稿已完整只读保留；为防误扣费绝不静默切付费 API，请确认后另开新会话。',
      <>
        <button type="button" className="coco-v2-btn-primary" onClick={onSwitchToApi}>
          用官方 API 新建对话
        </button>
        {onSwitchToAntigravity ? (
          <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToAntigravity}>
            改用 Antigravity
          </button>
        ) : null}
      </>
    )
  }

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
      } else {
        onOpenRiskModal()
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
    'Gemini 桌面端桥接将在第二波专题（Wave 2B）解锁（零 Python 依赖原生无障碍低频人工桥接），当前暂不开放发送。',
    <>
      <button type="button" className="coco-v2-btn-primary" onClick={onSwitchToApi}>
        改用官方 API 直连
      </button>
      <button type="button" className="coco-v2-pill-btn" onClick={onOpenRiskModal}>
        查看风险说明
      </button>
      {onSwitchToAntigravity ? (
        <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToAntigravity}>
          改用 Antigravity
        </button>
      ) : null}
    </>
  )
}
