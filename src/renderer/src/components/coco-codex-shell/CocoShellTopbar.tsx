import React from 'react'
import {
  ArrowLeft,
  GitCompare,
  Globe,
  MessageSquareText,
  PanelLeftOpen,
  Terminal as TerminalIcon
} from 'lucide-react'
import type { CocoDrawerKind, CocoShellSection } from './coco-codex-shell-store'
import { getCocoSettingsTabMeta, type CocoSettingsTabId } from './coco-settings-helper'

export function CocoShellTopbar(props: {
  activeSection: CocoShellSection
  activeSettingsTab: CocoSettingsTabId
  sidebarCollapsed: boolean
  title: string
  branchName: string
  hasActiveSession: boolean
  hasBoundNativeTab: boolean
  activeDrawer: CocoDrawerKind
  rightSidebarOpen: boolean
  onBackToChat: () => void
  onExpandSidebar: () => void
  onReturnToNativeChat: () => void
  onToggleDiff: () => void
  onToggleTerminal: () => void
  onTogglePreview: () => void
}): React.JSX.Element {
  const {
    activeSection,
    activeSettingsTab,
    sidebarCollapsed,
    title,
    branchName,
    hasActiveSession,
    hasBoundNativeTab,
    activeDrawer,
    rightSidebarOpen,
    onBackToChat,
    onExpandSidebar,
    onReturnToNativeChat,
    onToggleDiff,
    onToggleTerminal,
    onTogglePreview
  } = props

  const sectionTitle =
    activeSection === 'chat'
      ? title
      : activeSection === 'team'
        ? '多模型协同'
        : activeSection === 'automations'
          ? '定时任务'
          : activeSection === 'customize'
            ? '自定义（插件 / 技能 / 工作伙伴）'
            : `设置 / ${getCocoSettingsTabMeta(activeSettingsTab).name}`

  return (
    <header className="coco-v2-canvas-topbar">
      <div className="coco-v2-canvas-title-group">
        {activeSection === 'settings' ? (
          <button type="button" className="coco-v2-pill-btn" onClick={onBackToChat}>
            <ArrowLeft size={13} />
            <span>返回工作台</span>
          </button>
        ) : sidebarCollapsed ? (
          <button
            type="button"
            className="coco-v2-icon-btn"
            title="展开侧栏"
            aria-label="展开侧栏"
            onClick={onExpandSidebar}
          >
            <PanelLeftOpen size={16} strokeWidth={1.75} />
          </button>
        ) : null}

        <span className="coco-v2-canvas-title">{sectionTitle}</span>

        {activeSection === 'chat' ? (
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

      {activeSection === 'chat' || activeSection === 'team' ? (
        <div className="coco-v2-canvas-actions">
          {activeSection === 'chat' && activeDrawer !== 'native-chat' && hasBoundNativeTab ? (
            <button type="button" className="coco-v2-pill-btn" onClick={onReturnToNativeChat}>
              <MessageSquareText size={13} />
              <span>原生对话</span>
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
