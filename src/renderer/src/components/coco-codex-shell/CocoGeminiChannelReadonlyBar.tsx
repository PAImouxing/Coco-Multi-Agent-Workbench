import type React from 'react'
import { Lock } from 'lucide-react'
import type { CocoAttachedFile } from './coco-codex-shell-types'
import {
  GEMINI_DESKTOP_RISK_CONSENT_VERSION,
  getGeminiChannelMeta,
  type GeminiSessionIsolationState
} from './coco-gemini-channels'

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
      data-isolation-reason={isolation.reason}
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

  if (isolation.reason === 'desktop-bridge-session-frozen') {
    return wrap(
      `检测到桌面 2 已切换对话或重启，本会话已自动冻结为只读（双锚点防串台，绝不重放历史）。${isolation.freezeReason ? `原因：${isolation.freezeReason}` : ''}`,
      <>
        <button type="button" className="coco-v2-btn-primary" onClick={onCreateNewSession}>
          新建独立桥接会话
        </button>
        <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToApi}>
          改用官方 API 直连
        </button>
      </>
    )
  }

  return wrap(
    `启用 Gemini 桌面端桥接需先完成新版风险知情确认（协议 ${GEMINI_DESKTOP_RISK_CONSENT_VERSION}）；若您已撤销授权，原会话历史与草稿已完整只读保留，官方 API 不受影响。`,
    <>
      <button type="button" className="coco-v2-btn-primary" onClick={onOpenRiskModal}>
        查看风险并启用
      </button>
      <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToApi}>
        改用官方 API 直连
      </button>
      {onSwitchToAntigravity ? (
        <button type="button" className="coco-v2-pill-btn" onClick={onSwitchToAntigravity}>
          改用 Antigravity
        </button>
      ) : null}
    </>
  )
}
