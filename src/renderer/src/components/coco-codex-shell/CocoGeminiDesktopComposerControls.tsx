import type React from 'react'
import { ExternalLink, FileCode2, FlaskConical, Plus, X } from 'lucide-react'
import type { GeminiDesktopStatusSnapshot } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { GeminiDesktopTextAttachment } from './coco-gemini-text-context'

export { CocoGeminiDesktopModelPicker } from './CocoGeminiDesktopModelPicker'

export function CocoGeminiTextContextChips(props: {
  attachments: readonly GeminiDesktopTextAttachment[]
  onRemove: (id: string) => void
}): React.JSX.Element | null {
  if (props.attachments.length === 0) {
    return null
  }
  return (
    <div className="coco-v2-msg-actions coco-gemini-text-chips" data-testid="gemini-text-chips">
      {props.attachments.map((item) => (
        <span
          key={item.id}
          className="coco-v2-branch-pill coco-gemini-text-chip"
          title={`${item.name}（${item.charCount} 字${item.truncated ? '，已截断' : ''}）`}
        >
          <FileCode2 size={11} aria-hidden="true" />
          <span>{item.name}</span>
          <span className="coco-gemini-chip-meta">
            {item.charCount}字{item.truncated ? '·截断' : ''}
          </span>
          <button
            type="button"
            className="coco-v2-icon-btn"
            style={{ width: 16, height: 16 }}
            aria-label={`移除 ${item.name}`}
            onClick={() => props.onRemove(item.id)}
          >
            <X size={10} />
          </button>
        </span>
      ))}
    </div>
  )
}

export function CocoGeminiDesktopLeftControls(props: {
  deepResearchEnabled: boolean
  loadingControls?: boolean
  disabled?: boolean
  onPickTextFiles: () => void
  onToggleDeepResearch: () => void
  onOpenOfficialApp: () => void
}): React.JSX.Element {
  const {
    deepResearchEnabled,
    loadingControls = false,
    disabled = false,
    onPickTextFiles,
    onToggleDeepResearch,
    onOpenOfficialApp
  } = props
  return (
    <>
      <button
        type="button"
        className="coco-v2-icon-btn"
        data-testid="gemini-desktop-add-text-file"
        title="添加代码或纯文本文件作为上下文（守 8,000 字上限）"
        aria-label="添加代码或文本文件"
        disabled={disabled}
        onClick={onPickTextFiles}
      >
        <Plus size={15} />
      </button>
      <button
        type="button"
        className="coco-v2-select-trigger coco-gemini-deep-research-btn"
        data-testid="gemini-desktop-deep-research-toggle"
        data-active={deepResearchEnabled ? 'true' : 'false'}
        aria-pressed={deepResearchEnabled}
        disabled={disabled || loadingControls}
        title="切换官方桌面端 Deep research 模式（零抢焦同步）"
        onClick={onToggleDeepResearch}
      >
        <FlaskConical size={12} aria-hidden="true" />
        <span>Deep research</span>
      </button>
      <button
        type="button"
        className="coco-gemini-official-link"
        data-testid="gemini-desktop-open-official"
        title="打开或切换到官方 Gemini 桌面端"
        onClick={onOpenOfficialApp}
      >
        <ExternalLink size={11} aria-hidden="true" />
        <span>去官方桌面端</span>
      </button>
    </>
  )
}

export function CocoGeminiDesktopFooterBar(props: {
  status?: GeminiDesktopStatusSnapshot | null
  consentAccepted: boolean
  onOpenHealthModal?: () => void
}): React.JSX.Element {
  const { status, consentAccepted, onOpenHealthModal } = props
  const health = status?.lastHealth
  const isNonChat =
    health?.pageView === 'non_chat_page' || status?.circuit.reasonCode === 'non_chat_page'
  const barState = !consentAccepted ? 'unconsented' : (status?.barState ?? 'ready')
  const dotClass =
    barState === 'ready'
      ? 'coco-gemini-bridge-dot coco-gemini-bridge-dot-ok'
      : barState === 'busy_or_cooldown'
        ? 'coco-gemini-bridge-dot coco-gemini-bridge-dot-sending'
        : isNonChat
          ? 'coco-gemini-bridge-dot coco-gemini-bridge-dot-warn'
          : 'coco-gemini-bridge-dot coco-gemini-bridge-dot-fail'

  const label = !consentAccepted
    ? '等待桌面端桥接风险确认'
    : isNonChat
      ? `桌面端停留在非对话页${health?.nonChatPageName ? `（${health.nonChatPageName}）` : ''}`
      : barState === 'ready'
        ? `已连接桌面 2 · 今日 ${status?.quota.dailyUsed ?? 0}/${status?.quota.dailyLimit ?? 40}`
        : barState === 'busy_or_cooldown'
          ? '桌面 2 后台运行或冷却中'
          : barState === 'quota_exhausted'
            ? '今日或本小时桥接配额已满'
            : '桌面端连接待检查'

  return (
    <div className="coco-gemini-footer-strip" data-testid="gemini-desktop-footer-strip">
      <span className="coco-gemini-footer-status">
        <span className={dotClass} aria-hidden="true" />
        <span>{label}</span>
      </span>
      {onOpenHealthModal ? (
        <button
          type="button"
          className="coco-gemini-footer-link"
          data-testid="gemini-desktop-health-entry"
          onClick={onOpenHealthModal}
        >
          连接体检
        </button>
      ) : null}
    </div>
  )
}
