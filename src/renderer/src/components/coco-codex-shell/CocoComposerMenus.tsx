import React, { useEffect } from 'react'
import { Check, Folder, FolderPlus, RefreshCw, Zap } from 'lucide-react'
import type { AgentSessionUnavailable } from '../../../../shared/agent-session/failures/agent-session-availability'
import { CocoAgentIcon } from './CocoAgentIcons'
import { CocoQuotaPopoverContent, type CocoQuotaPopoverTab } from './CocoQuotaPopoverContent'
import { formatEmptyModelCatalogNote } from './coco-send-model-guard'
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

export type ComposerEffortOption = {
  value: CocoThinkingLevel
  label: string
}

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
  isStructuredAgent?: boolean
  catalogUnavailable?: AgentSessionUnavailable | null
  onRefreshModels?: () => void
  effortOptions: readonly ComposerEffortOption[]
  effectiveEffort: CocoThinkingLevel | null
  effortSettable?: boolean
  effortDisabledReason?: string
  fastModeSupported?: boolean
  fastModeSettable?: boolean
  fastModeDisabledReason?: string
  fastModeEnabled?: boolean
  onToggleFastMode?: () => void | Promise<void>
  onClose: () => void
  onSelectWorktree: (worktreeId: string) => void
  onOpenAddRepo: () => void
  onOpenCreateWorktree: () => void
  onSelectAgent: (agentId: string) => void
  onSelectModel: (agentId: string, modelId: string) => void | Promise<void>
  onSelectThinking: (level: CocoThinkingLevel) => void | Promise<void>
  onOpenTerminal: () => void
  onOpenDiff: () => void
  onOpenPreview: () => void
  quotaSnapshot: CocoAgentQuotaSnapshot
  quotaTab: CocoQuotaPopoverTab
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
    isStructuredAgent = true,
    catalogUnavailable = null,
    onRefreshModels,
    effortOptions,
    effectiveEffort,
    effortSettable = true,
    effortDisabledReason,
    fastModeSupported = false,
    fastModeSettable = true,
    fastModeDisabledReason,
    fastModeEnabled = false,
    onToggleFastMode,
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
    contextDiagnostics,
    refreshingQuota,
    onRefreshQuota,
    onOpenAgentSettings
  } = props

  const popoverStyle = (minWidth: number) => ({
    left: menuPos.left,
    bottom: menuPos.bottom,
    minWidth
  })

  if (openMenu === 'project') {
    return (
      <div ref={menuRef} className="coco-v2-popover" style={popoverStyle(224)} role="menu">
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
      <div ref={menuRef} className="coco-v2-popover" style={popoverStyle(210)} role="menu">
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
    const isApiAgent = currentAgent.kind === 'api'
    const canRefreshCatalog = (isStructuredAgent || isApiAgent) && Boolean(onRefreshModels)
    return (
      <div ref={menuRef} className="coco-v2-popover" style={popoverStyle(236)} role="menu">
        <div
          className={
            canRefreshCatalog
              ? 'coco-v2-popover-title coco-v2-popover-title-row'
              : 'coco-v2-popover-title'
          }
        >
          <span>
            {currentAgent.name} 模型{loadingModels ? '（检测中…）' : ''}
          </span>
          {canRefreshCatalog && onRefreshModels ? (
            <button
              type="button"
              className="coco-v2-popover-action-btn"
              title={isApiAgent ? '重新从 API 端点拉取模型列表' : '重新检测本机可用模型'}
              aria-label="刷新模型目录"
              disabled={loadingModels}
              onClick={onRefreshModels}
            >
              <RefreshCw size={11} className={loadingModels ? 'coco-v2-spin' : undefined} />
            </button>
          ) : null}
        </div>
        {!isApiAgent ? (
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              void onSelectModel(currentAgent.id, DEFAULT_MODEL_SENTINEL)
              onClose()
            }}
          >
            <span>跟随 CLI 默认</span>
            {currentModelId === DEFAULT_MODEL_SENTINEL ? <Check size={14} /> : null}
          </button>
        ) : null}
        {!isApiAgent && modelOptions.length > 0 ? (
          <div className="coco-v2-popover-divider" />
        ) : null}
        {modelOptions.length > 0 ? (
          <div className="coco-v2-popover-scroll">
            {modelOptions.map((model) => (
              <button
                key={model.id}
                type="button"
                className="coco-v2-popover-btn"
                onClick={() => {
                  void onSelectModel(currentAgent.id, model.id)
                  onClose()
                }}
              >
                <span className="coco-v2-item-title">{model.label}</span>
                {model.id === currentModelId ? <Check size={14} /> : null}
              </button>
            ))}
          </div>
        ) : null}
        {!loadingModels && modelOptions.length === 0 ? (
          <div className="coco-v2-popover-note">
            {formatEmptyModelCatalogNote(isStructuredAgent, catalogUnavailable, isApiAgent)}
          </div>
        ) : null}
      </div>
    )
  }

  if (openMenu === 'thinking') {
    if (effortOptions.length === 0 && !fastModeSupported) {
      return null
    }
    return (
      <div ref={menuRef} className="coco-v2-popover" style={popoverStyle(124)} role="menu">
        <div
          className={
            fastModeSupported
              ? 'coco-v2-popover-title coco-v2-popover-title-row'
              : 'coco-v2-popover-title'
          }
        >
          <span>思考深度</span>
          {fastModeSupported ? (
            <button
              type="button"
              className="coco-v2-fast-toggle"
              aria-pressed={fastModeEnabled}
              aria-label="极速模式"
              disabled={!fastModeSettable}
              data-active={fastModeEnabled ? 'true' : 'false'}
              title={
                fastModeSettable
                  ? '官方优先极速通道，回复更快但额度消耗更高'
                  : fastModeDisabledReason || '当前会话暂不可切换极速模式'
              }
              onClick={() => void onToggleFastMode?.()}
            >
              <Zap size={12} />
            </button>
          ) : null}
        </div>
        {effortOptions.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className="coco-v2-popover-btn"
            disabled={!effortSettable}
            title={
              !effortSettable ? effortDisabledReason || '当前会话暂不可调整思考深度' : undefined
            }
            onClick={() => {
              void onSelectThinking(opt.value)
              onClose()
            }}
          >
            <span>{opt.label}</span>
            {opt.value === effectiveEffort ? <Check size={14} /> : null}
          </button>
        ))}
      </div>
    )
  }

  if (openMenu === 'trayMore') {
    const trayActions = [
      { label: '新建隔离分支（Worktree）', run: onOpenCreateWorktree },
      { label: '打开终端', run: onOpenTerminal },
      { label: '查看 Git Diff 与变更', run: onOpenDiff },
      { label: '打开内置网页预览', run: onOpenPreview }
    ]
    return (
      <div ref={menuRef} className="coco-v2-popover" style={popoverStyle(196)} role="menu">
        <div className="coco-v2-popover-title">工作区快捷工具</div>
        {trayActions.map((action) => (
          <button
            key={action.label}
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              onClose()
              action.run()
            }}
          >
            <span>{action.label}</span>
          </button>
        ))}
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
        aria-label={quotaTab === 'context' ? '当前对话上下文诊断' : '当前代理额度'}
      >
        <CocoQuotaPopoverContent
          agent={currentAgent}
          usageInfo={quotaSnapshot}
          contextDiagnostics={contextDiagnostics}
          activeTab={quotaTab}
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
