import React from 'react'
import { Check, Folder, FolderPlus } from 'lucide-react'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { CocoAgentEntry, CocoThinkingLevel } from './coco-codex-shell-store'

export type ComposerDropdownKind = 'agent' | 'model' | 'thinking' | 'trayMore' | 'project' | null

const THINKING_LEVELS: CocoThinkingLevel[] = ['低', '中', '高']

export function CocoComposerMenus(props: {
  openMenu: ComposerDropdownKind
  menuPos: { left: number; bottom: number }
  menuRef: React.RefObject<HTMLDivElement | null>
  allWorktrees: { id: string; displayName: string; branch: string }[]
  allAgents: CocoAgentEntry[]
  currentAgent: CocoAgentEntry
  currentModel: string
  thinkingLevel: CocoThinkingLevel
  onClose: () => void
  onSelectWorktree: (worktreeId: string) => void
  onOpenAddRepo: () => void
  onOpenCreateWorktree: () => void
  onSelectAgent: (agentId: string) => void
  onSelectModel: (agentId: string, model: string) => void
  onSelectThinking: (level: CocoThinkingLevel) => void
  onOpenTerminal: () => void
  onOpenDiff: () => void
}): React.JSX.Element | null {
  const {
    openMenu,
    menuPos,
    menuRef,
    allWorktrees,
    allAgents,
    currentAgent,
    currentModel,
    thinkingLevel,
    onClose,
    onSelectWorktree,
    onOpenAddRepo,
    onOpenCreateWorktree,
    onSelectAgent,
    onSelectModel,
    onSelectThinking,
    onOpenTerminal,
    onOpenDiff
  } = props

  if (openMenu === 'project') {
    return (
      <div
        ref={menuRef}
        className="coco-v2-popover"
        style={{ left: menuPos.left, bottom: menuPos.bottom, minWidth: 224 }}
        role="menu"
      >
        <div className="coco-v2-popover-title">切换项目 / Worktree</div>
        {allWorktrees.slice(0, 10).map((wt) => (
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
        style={{ left: menuPos.left, bottom: menuPos.bottom, minWidth: 210 }}
        role="menu"
      >
        <div className="coco-v2-popover-title">{currentAgent.name} 模型</div>
        {currentAgent.models.map((model) => (
          <button
            key={model}
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              onSelectModel(currentAgent.id, model)
              onClose()
            }}
          >
            <span>{model}</span>
            {model === currentModel ? <Check size={14} /> : null}
          </button>
        ))}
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
        <div className="coco-v2-popover-title">原生工作区能力</div>
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            onClose()
            onOpenCreateWorktree()
          }}
        >
          <span>新建 Worktree 分支</span>
        </button>
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            onClose()
            onOpenTerminal()
          }}
        >
          <span>打开真 PTY 官方 CLI 终端</span>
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
      </div>
    )
  }

  return null
}
