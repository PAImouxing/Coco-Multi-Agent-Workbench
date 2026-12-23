import type React from 'react'
import { ExternalLink, FileCode2, FlaskConical, Plus, X } from 'lucide-react'
import type {
  GeminiDesktopStatusSnapshot,
  GeminiDesktopUiMode
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { GeminiDesktopTextAttachment } from './coco-gemini-text-context'
import type { CocoQuotaPopoverTab } from './CocoQuotaPopoverContent'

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
  uiMode?: GeminiDesktopUiMode
  deepResearchEnabled: boolean
  loadingControls?: boolean
  isStreaming?: boolean
  disabled?: boolean
  onPickTextFiles: () => void
  onSetMode?: (mode: GeminiDesktopUiMode) => void
  onToggleDeepResearch: () => void
  onOpenOfficialApp: () => void
}): React.JSX.Element {
  const {
    uiMode = 'chat',
    deepResearchEnabled,
    loadingControls = false,
    isStreaming = false,
    disabled = false,
    onPickTextFiles,
    onSetMode,
    onToggleDeepResearch,
    onOpenOfficialApp
  } = props
  const modeSwitchLocked = disabled || isStreaming || loadingControls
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
      <div
        className="coco-gemini-mode-switcher"
        role="group"
        aria-label="网页端工作模式切换"
        data-testid="gemini-desktop-mode-switcher"
        data-mode={uiMode}
      >
        <button
          type="button"
          className="coco-gemini-mode-btn"
          data-testid="gemini-desktop-mode-chat"
          data-active={uiMode === 'chat' ? 'true' : 'false'}
          aria-pressed={uiMode === 'chat'}
          disabled={modeSwitchLocked}
          title={
            modeSwitchLocked
              ? '生成或同步状态期间暂不可切换模式'
              : '切换官方网页端到对话模式（日常问答与 Deep research）'
          }
          onClick={() => {
            if (uiMode !== 'chat') {
              onSetMode?.('chat')
            }
          }}
        >
          对话模式
        </button>
        <button
          type="button"
          className="coco-gemini-mode-btn"
          data-testid="gemini-desktop-mode-task"
          data-active={uiMode === 'task' ? 'true' : 'false'}
          aria-pressed={uiMode === 'task'}
          disabled={modeSwitchLocked}
          title={
            modeSwitchLocked
              ? '生成或同步状态期间暂不可切换模式'
              : '切换官方网页端到工作模式（执行多步任务与工具确认）'
          }
          onClick={() => {
            if (uiMode !== 'task') {
              onSetMode?.('task')
            }
          }}
        >
          工作模式
        </button>
      </div>
      <button
        type="button"
        className="coco-v2-select-trigger coco-gemini-deep-research-btn"
        data-testid="gemini-desktop-deep-research-toggle"
        data-active={deepResearchEnabled ? 'true' : 'false'}
        aria-pressed={deepResearchEnabled}
        disabled={disabled || isStreaming || loadingControls}
        title="切换官方网页端 Deep research 模式（零抢焦同步）"
        onClick={onToggleDeepResearch}
      >
        <FlaskConical size={12} aria-hidden="true" />
        <span>Deep research</span>
      </button>
      <button
        type="button"
        className="coco-gemini-official-link"
        data-testid="gemini-desktop-open-official"
        title="打开或切换到官方 Gemini 网页端"
        onClick={onOpenOfficialApp}
      >
        <ExternalLink size={11} aria-hidden="true" />
        <span>去官方网页端</span>
      </button>
    </>
  )
}

export function CocoGeminiDesktopFooterBar(props: {
  status?: GeminiDesktopStatusSnapshot | null
  uiMode?: GeminiDesktopUiMode
  consentAccepted: boolean
  limitLabel?: string
  activeQuotaTab?: CocoQuotaPopoverTab | null
  onOpenQuotaPopover?: (target: HTMLElement) => void
  onOpenHealthModal?: () => void
}): React.JSX.Element {
  const {
    status,
    uiMode = 'chat',
    consentAccepted,
    limitLabel,
    activeQuotaTab,
    onOpenQuotaPopover,
    onOpenHealthModal
  } = props
  const health = status?.lastHealth
  const isNonChat =
    health?.pageView === 'non_chat_page' || status?.circuit.reasonCode === 'non_chat_page'
  const rawBarState = !consentAccepted ? 'unconsented' : (status?.barState ?? 'ready')
  const barState = rawBarState === 'quota_exhausted' ? 'ready' : rawBarState
  const modeLabel = uiMode === 'task' ? '工作模式' : '对话模式'
  const dotClass =
    barState === 'ready'
      ? 'coco-gemini-bridge-dot coco-gemini-bridge-dot-ok'
      : barState === 'busy_or_cooldown'
        ? 'coco-gemini-bridge-dot coco-gemini-bridge-dot-sending'
        : isNonChat
          ? 'coco-gemini-bridge-dot coco-gemini-bridge-dot-warn'
          : 'coco-gemini-bridge-dot coco-gemini-bridge-dot-fail'

  const label = !consentAccepted
    ? '等待网页端桥接风险确认'
    : isNonChat
      ? `网页端停留在非对话页${health?.nonChatPageName ? `（${health.nonChatPageName}）` : ''}`
      : barState === 'ready'
        ? `已连接 · ${modeLabel}`
        : barState === 'busy_or_cooldown'
          ? `后台运行或冷却中 · ${modeLabel}`
          : '网页端连接待检查'
  const hasQuotaTrigger = Boolean(onOpenQuotaPopover && limitLabel)

  return (
    <div className="coco-gemini-footer-strip" data-testid="gemini-desktop-footer-strip">
      <span className="coco-gemini-footer-status">
        <span className={dotClass} aria-hidden="true" />
        <span>{label}</span>
      </span>
      {hasQuotaTrigger || onOpenHealthModal ? (
        <span className="coco-gemini-footer-status">
          {hasQuotaTrigger ? (
            <button
              type="button"
              className="coco-gemini-footer-link"
              data-testid="gemini-desktop-quota-trigger"
              aria-expanded={activeQuotaTab === 'quota'}
              onClick={(event) => onOpenQuotaPopover?.(event.currentTarget)}
            >
              {limitLabel}
            </button>
          ) : null}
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
        </span>
      ) : null}
    </div>
  )
}
