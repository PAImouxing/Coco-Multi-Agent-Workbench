import React from 'react'
import { FolderOpen } from 'lucide-react'

export type SidebarWorktreeRow = {
  id: string
  repoName: string
  branch: string
  displayName: string
}

export function CocoSidebarWorktreeList(props: {
  worktrees: readonly SidebarWorktreeRow[]
  activeSessionId: string | null
  activeWorktreeId: string | null
  onSelectWorktree: (worktreeId: string) => void
}): React.JSX.Element | null {
  const { worktrees, activeSessionId, activeWorktreeId, onSelectWorktree } = props
  if (worktrees.length === 0) {
    return null
  }
  return (
    <>
      <div className="coco-v2-section-label">
        <span>项目工作区</span>
        <span>{worktrees.length}</span>
      </div>
      {worktrees.slice(0, 8).map((wt) => {
        const isSelected = activeSessionId === null && activeWorktreeId === wt.id
        return (
          <button
            key={wt.id}
            type="button"
            className="coco-v2-list-item"
            data-active={isSelected ? 'true' : 'false'}
            onClick={() => onSelectWorktree(wt.id)}
          >
            <span className="coco-v2-item-main">
              <FolderOpen size={14} strokeWidth={1.75} />
              <span className="coco-v2-item-title">{wt.displayName}</span>
            </span>
            <span className="coco-v2-item-meta">{wt.branch}</span>
          </button>
        )
      })}
    </>
  )
}
