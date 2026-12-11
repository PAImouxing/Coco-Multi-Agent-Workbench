import React, { useEffect } from 'react'
import { Check, Folder, FolderPlus } from 'lucide-react'
import { CocoAgentIcon } from './CocoAgentIcons'
import { CocoQuotaPopoverContent, type CocoQuotaPopoverTab } from './CocoQuotaPopoverContent'
import type { CocoAgentQuotaSnapshot } from './coco-codex-quota-helper'
import type { CocoContextDiagnosticsModel } from './use-coco-context-diagnostics'
import {
  DEFAULT_MODEL_SENTINEL,
  type CocoAgentEntry,
  type CocoThinkingLevel
} from './coco-codex-shell-store'

export type ComposerDropdownKind =
  | 'agent'
  | 'model'
  | 'thinking'
  | 'trayMore'
  | 'project'
  | 'quota'
  | null

export function useComposerMenuDismiss(
  openMenu: ComposerDropdownKind,
  menuRef: React.RefObject<HTMLDivElement | null>,
  onClose: () => void
): void {
  useEffect(() => {
    if (!openMenu) {
      return
    }
    const onDown = (event: MouseEvent): void => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        onClose()
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [openMenu, menuRef, onClose])
}

export type ComposerModelOption = {
  id: string
  label: string
}

const THINKING_LEVELS: CocoThinkingLevel[] = ['低', '中', '高']

export function CocoComposerMenus(props: {
  openMenu: ComposerDropdownKind
  menuPos: { left: number; bottom: number }
  menuRef: React.RefObject<HTMLDivElement | null>
  allWorktrees: { id: string; displayName: string; branch: string }[]
  allAgents: CocoAgentEntry[]
  currentAgent: CocoAgentEntry
  currentModelId: string
  modelOptions: readonly ComposerModelOption[]
  loadingModels: boolean
  thinkingLevel: CocoThinkingLevel
  onClose: () => void
  onSelectWorktree: (worktreeId: string) => void
  onOpenAddRepo: () => void
  onOpenCreateWorktree: () => void
  onSelectAgent: (agentId: string) => void
  onSelectModel: (agentId: string, modelId: string) => void
  onSelectThinking: (level: CocoThinkingLevel) => void
  onOpenTerminal: () => void
  onOpenDiff: () => void
  onOpenPreview: () => void
  quotaSnapshot: CocoAgentQuotaSnapshot
  quotaTab: CocoQuotaPopoverTab
  onQuotaTabChange: (tab: CocoQuotaPopoverTab) => void
  contextDiagnostics: CocoContextDiagnosticsModel
  refreshingQuota: boolean
  onRefreshQuota: () => void
  onOpenAgentSettings: () => void
}): React.JSX.Element | null {
  const {
    openMenu,
    menuPos,
    menuRef,
    allWorktrees,
    allAgents,
    currentAgent,
    currentModelId,
    modelOptions,
    loadingModels,
    thinkingLevel,
    onClose,
    onSelectWorktree,
    onOpenAddRepo,
    onOpenCreateWorktree,
    onSelectAgent,
    onSelectModel,
    onSelectThinking,
    onOpenTerminal,
    onOpenDiff,
    onOpenPreview,
    quotaSnapshot,
    quotaTab,
    onQuotaTabChange,
    contextDiagnostics,
    refreshingQuota,
    onRefreshQuota,
    onOpenAgentSettings
  } = props

  if (openMenu === 'project') {
    return (
      <div
        ref={menuRef}
        className="coco-v2-popover"
        style={{ left: menuPos.left, bottom: menuPos.bottom, minWidth: 224 }}
        role="menu"
      >
        <div className="coco-v2-popover-title">切换项目 / 分支</div>
        <div className="coco-v2-popover-scroll">
          {allWorktrees.map((wt) => (
            <button
              key={wt.id}
              type="button"
              className="coco-v2-popover-btn"
              onClick={() => {
                onSelectWorktree(wt.id)
                onClose()
              }}
            >
              <span className="coco-v2-item-main">
                <Folder size={13} />
                <span className="coco-v2-item-title">{wt.displayName}</span>
              </span>
              <span className="coco-v2-item-meta">{wt.branch}</span>
            </button>
          ))}
        </div>
        <div className="coco-v2-popover-divider" />
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            onClose()
            onOpenAddRepo()
          }}
        >
          <span className="coco-v2-item-main">
            <FolderPlus size={13} />
            <span>导入本地项目</span>
          </span>
        </button>
      </div>
    )
  }

  if (openMenu === 'agent') {
    return (
      <div
        ref={menuRef}
        className="coco-v2-popover"
        style={{ left: menuPos.left, bottom: menuPos.bottom, minWidth: 210 }}
        role="menu"
      >
        <div className="coco-v2-popover-title">切换代理</div>
        {allAgents.map((agent) => (
          <button
            key={agent.id}
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              onSelectAgent(agent.id)
              onClose()
            }}
          >
            <span className="coco-v2-item-main">
              <CocoAgentIcon agent={agent} />
              <span className="coco-v2-item-title">{agent.name}</span>
            </span>
            {agent.id === currentAgent.id ? <Check size={14} /> : null}
          </button>
        ))}
      </div>
    )
  }

  if (openMenu === 'model') {
    return (
      <div
        ref={menuRef}
        className="coco-v2-popover"
        style={{ left: menuPos.left, bottom: menuPos.bottom, minWidth: 224 }}
        role="menu"
      >
        <div className="coco-v2-popover-title">
          {currentAgent.name} 模型{loadingModels ? '（读取本机目录…）' : ''}
        </div>
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            onSelectModel(currentAgent.id, DEFAULT_MODEL_SENTINEL)
            onClose()
          }}
        >
          <span>跟随 CLI 默认</span>
          {currentModelId === DEFAULT_MODEL_SENTINEL ? <Check size={14} /> : null}
        </button>
        {modelOptions.length > 0 ? <div className="coco-v2-popover-divider" /> : null}
        {modelOptions.map((model) => (
          <button
            key={model.id}
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              onSelectModel(currentAgent.id, model.id)
              onClose()
            }}
          >
            <span className="coco-v2-item-title">{model.label}</span>
            {model.id === currentModelId ? <Check size={14} /> : null}
          </button>
        ))}
        {!loadingModels && modelOptions.length === 0 ? (
          <div className="coco-v2-popover-note">
            当前代理未返回独立模型目录，发送时将直接使用该 CLI 默认配置；进入原生对话后可继续切换。
          </div>
        ) : null}
      </div>
    )
  }

  if (openMenu === 'thinking') {
    return (
      <div
        ref={menuRef}
        className="coco-v2-popover"
        style={{ left: menuPos.left, bottom: menuPos.bottom, minWidth: 120 }}
        role="menu"
      >
        <div className="coco-v2-popover-title">思考深度</div>
        {THINKING_LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              onSelectThinking(lvl)
              onClose()
            }}
          >
            <span>{lvl}</span>
            {lvl === thinkingLevel ? <Check size={14} /> : null}
          </button>
        ))}
      </div>
    )
  }

  if (openMenu === 'trayMore') {
    return (
      <div
        ref={menuRef}
        className="coco-v2-popover"
        style={{ left: menuPos.left, bottom: menuPos.bottom, minWidth: 196 }}
        role="menu"
      >
        <div className="coco-v2-popover-title">工作区快捷工具</div>
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            onClose()
            onOpenCreateWorktree()
          }}
        >
          <span>新建隔离分支（Worktree）</span>
        </button>
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            onClose()
            onOpenTerminal()
          }}
        >
          <span>打开终端</span>
        </button>
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            onClose()
            onOpenDiff()
          }}
        >
          <span>查看 Git Diff 与变更</span>
        </button>
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            onClose()
            onOpenPreview()
          }}
        >
          <span>打开内置网页预览</span>
        </button>
      </div>
    )
  }

  if (openMenu === 'quota') {
    return (
      <div
        ref={menuRef}
        className="coco-v2-popover"
        style={{ left: menuPos.left, bottom: menuPos.bottom, width: 340 }}
        role="dialog"
        aria-label="当前代理额度与上下文诊断"
      >
        <CocoQuotaPopoverContent
          agent={currentAgent}
          usageInfo={quotaSnapshot}
          contextDiagnostics={contextDiagnostics}
          activeTab={quotaTab}
          onTabChange={onQuotaTabChange}
          refreshing={refreshingQuota}
          onRefresh={onRefreshQuota}
          onOpenAgentSettings={() => {
            onClose()
            onOpenAgentSettings()
          }}
        />
      </div>
    )
  }

  return null
}
