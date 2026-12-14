import React from 'react'
import {
  ArrowLeft,
  GitCompare,
  Globe,
  MessageSquareText,
  ShieldCheck,
  Terminal as TerminalIcon
} from 'lucide-react'
import {
  useCocoCodexShellStore,
  type CocoCustomizeTabId,
  type CocoDrawerKind,
  type CocoShellSection
} from './coco-codex-shell-store'
import { getCocoSettingsTabMeta, type CocoSettingsTabId } from './coco-settings-helper'
import type { CocoReviewChipSummary } from './use-coco-cross-model-review'

export function CocoShellTopbar(props: {
  activeSection: CocoShellSection
  activeCustomizeTab: CocoCustomizeTabId
  activeSettingsTab: CocoSettingsTabId
  isWelcomeEmpty: boolean
  title: string
  branchName: string
  hasActiveSession: boolean
  hasBoundNativeTab: boolean
  activeDrawer: CocoDrawerKind
  rightSidebarOpen: boolean
  reviewChipSummary?: CocoReviewChipSummary
  onBackToChat: () => void
  onReturnToNativeChat: () => void
  onToggleReview?: () => void
  onToggleDiff: () => void
  onToggleTerminal: () => void
  onTogglePreview: () => void
}): React.JSX.Element {
  const {
    activeSection,
    activeCustomizeTab,
    activeSettingsTab,
    isWelcomeEmpty,
    title,
    branchName,
    hasActiveSession,
    hasBoundNativeTab,
    activeDrawer,
    rightSidebarOpen,
    reviewChipSummary,
    onBackToChat,
    onReturnToNativeChat,
    onToggleReview,
    onToggleDiff,
    onToggleTerminal,
    onTogglePreview
  } = props

  const activeTeamArea = useCocoCodexShellStore((s) => s.activeTeamArea)

  const sectionTitle =
    activeSection === 'chat'
      ? title
      : activeSection === 'team'
        ? activeTeamArea === 'pipeline'
          ? 'Bot 团队'
          : '多模型协作'
        : activeSection === 'tasks'
          ? '任务中心'
          : activeSection === 'automations'
            ? '定时任务'
            : activeSection === 'customize'
              ? activeCustomizeTab === 'skills'
                ? '自定义 / 技能'
                : '自定义 / 插件与主题'
              : `设置 / ${getCocoSettingsTabMeta(activeSettingsTab).name}`

  // 空白欢迎页且未开启抽屉时隐藏右上角工程按钮，保持首屏纯净；进入对话或手动唤出抽屉后展示
  const showCanvasActions =
    activeSection === 'team' ||
    (activeSection === 'chat' && (!isWelcomeEmpty || Boolean(activeDrawer)))

  return (
    <header className="coco-v2-canvas-topbar">
      <div className="coco-v2-canvas-title-group">
        {activeSection === 'settings' ? (
          <button type="button" className="coco-v2-pill-btn" onClick={onBackToChat}>
            <ArrowLeft size={13} />
            <span>返回工作台</span>
          </button>
        ) : null}

        {!isWelcomeEmpty ? <span className="coco-v2-canvas-title">{sectionTitle}</span> : null}

        {activeSection === 'chat' && !isWelcomeEmpty ? (
          <>
            <span className="coco-v2-branch-pill">{branchName}</span>
            {hasActiveSession ? (
              <span
                className="coco-v2-branch-pill"
                title="当前对话绑定专属原生对话或 PTY 进程，与其他对话互不影响"
              >
                独立会话
              </span>
            ) : null}
          </>
        ) : null}
      </div>

      {showCanvasActions ? (
        <div className="coco-v2-canvas-actions">
          {activeSection === 'chat' &&
          (activeDrawer === 'terminal' || activeDrawer === 'preview') &&
          hasBoundNativeTab ? (
            <button type="button" className="coco-v2-pill-btn" onClick={onReturnToNativeChat}>
              <MessageSquareText size={13} />
              <span>返回对话</span>
            </button>
          ) : null}
          {activeSection === 'chat' && onToggleReview ? (
            <button
              type="button"
              className="coco-v2-pill-btn coco-v2-review-chip"
              data-active={activeDrawer === 'review' ? 'true' : 'false'}
              data-tone={reviewChipSummary?.tone ?? 'idle'}
              onClick={onToggleReview}
            >
              <ShieldCheck size={13} />
              <span>{reviewChipSummary?.label ?? '评审'}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="coco-v2-pill-btn"
            data-active={activeDrawer === 'diff' && rightSidebarOpen ? 'true' : 'false'}
            onClick={onToggleDiff}
          >
            <GitCompare size={13} />
            <span>Diff</span>
          </button>
          {activeSection === 'chat' ? (
            <>
              <button
                type="button"
                className="coco-v2-pill-btn"
                data-active={activeDrawer === 'terminal' ? 'true' : 'false'}
                onClick={onToggleTerminal}
              >
                <TerminalIcon size={13} />
                <span>终端</span>
              </button>
              <button
                type="button"
                className="coco-v2-pill-btn"
                data-active={activeDrawer === 'preview' ? 'true' : 'false'}
                onClick={onTogglePreview}
              >
                <Globe size={13} />
                <span>预览</span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </header>
  )
}
