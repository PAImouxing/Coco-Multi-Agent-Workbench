import React from 'react'
import { GitCompare } from 'lucide-react'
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
    activeDrawer,
    rightSidebarOpen,
    onReturnToNativeChat,
    onToggleDiff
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

  const showCanvasActions = activeSection === 'team'
  const showReturnToChat =
    activeSection === 'chat' && (activeDrawer === 'preview' || activeDrawer === 'terminal')

  return (
    <header className="coco-v2-canvas-topbar">
      <div className="coco-v2-canvas-title-group">
        {!isWelcomeEmpty ? <span className="coco-v2-canvas-title">{sectionTitle}</span> : null}
      </div>

      {showReturnToChat ? (
        <div className="coco-v2-canvas-actions">
          <button type="button" className="coco-v2-pill-btn" onClick={onReturnToNativeChat}>
            <span>返回对话</span>
          </button>
        </div>
      ) : showCanvasActions ? (
        <div className="coco-v2-canvas-actions">
          <button
            type="button"
            className="coco-v2-pill-btn"
            data-active={activeDrawer === 'diff' && rightSidebarOpen ? 'true' : 'false'}
            onClick={onToggleDiff}
          >
            <GitCompare size={13} />
            <span>Diff</span>
          </button>
        </div>
      ) : null}
    </header>
  )
}
