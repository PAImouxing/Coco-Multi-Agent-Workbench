import React from 'react'
import { GitBranch, GitBranchPlus, Terminal as TerminalIcon } from 'lucide-react'
import type { MatchedGroupWorktrees } from './coco-team-room-helper'

export function CocoTeamWorktreesCard(props: {
  matched: MatchedGroupWorktrees
  activeWorktreeId: string | null
  onCreateWorktree: () => void
  onImportRepo: () => void
  onWorktreeAction: (worktreeId: string, action: 'chat' | 'terminal' | 'diff') => void
}): React.JSX.Element {
  const { matched, activeWorktreeId, onCreateWorktree, onImportRepo, onWorktreeAction } = props

  return (
    <section className="coco-v2-section-card">
      <div className="coco-v2-section-head">
        <div className="coco-v2-section-head-left">
          <span>真实 Git Worktree 工作区（{matched.worktrees.length}）</span>
          {matched.repo ? (
            <span className="coco-v2-tag">
              {matched.repo.displayName}
              {matched.explicitlyBound ? '' : '（当前激活仓库）'}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="coco-v2-btn-secondary coco-v2-btn-compact"
          onClick={onCreateWorktree}
        >
          <GitBranchPlus size={12} />
          <span>新建隔离 Worktree</span>
        </button>
      </div>

      <div className="coco-v2-section-body">
        {matched.worktrees.length > 0 ? (
          <div className="coco-v2-grid-2">
            {matched.worktrees.map((wt) => {
              const isCurrent = wt.id === activeWorktreeId
              return (
                <div
                  key={wt.id}
                  className="coco-v2-wt-card"
                  data-active={isCurrent ? 'true' : 'false'}
                >
                  <div className="coco-v2-card-foot">
                    <span className="coco-v2-branch-pill">
                      <GitBranch size={11} />
                      <span>{wt.branch || wt.displayName || 'detached'}</span>
                    </span>
                    <span className="coco-v2-tag">
                      {wt.isMainWorktree ? '主工作树' : '隔离 Worktree'}
                    </span>
                  </div>
                  <div className="coco-v2-wt-path" title={wt.path}>
                    {wt.path}
                  </div>
                  <div className="coco-v2-card-foot">
                    <span>{isCurrent ? '当前激活工作区' : wt.displayName || wt.id}</span>
                    <div className="coco-v2-canvas-actions">
                      <button
                        type="button"
                        className="coco-v2-btn-secondary coco-v2-btn-compact"
                        onClick={() => onWorktreeAction(wt.id, 'chat')}
                      >
                        对话
                      </button>
                      <button
                        type="button"
                        className="coco-v2-btn-secondary coco-v2-btn-compact"
                        onClick={() => onWorktreeAction(wt.id, 'terminal')}
                      >
                        <TerminalIcon size={11} />
                        <span>终端</span>
                      </button>
                      <button
                        type="button"
                        className="coco-v2-btn-secondary coco-v2-btn-compact"
                        onClick={() => onWorktreeAction(wt.id, 'diff')}
                      >
                        Diff
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="coco-v2-empty-card">
            <h3 className="coco-v2-empty-title">
              {matched.explicitlyBound
                ? '当前绑定目录尚未导入宿主仓库列表'
                : '尚未导入任何本地 Git 仓库'}
            </h3>
            <p className="coco-v2-empty-desc">
              导入项目仓库后，该仓库下的所有真实 Git Worktree
              将实时呈现在这里，支持一键切入对话、终端与 Diff 审查。
            </p>
            <div className="coco-v2-empty-actions">
              <button type="button" className="coco-v2-btn-primary" onClick={onImportRepo}>
                导入本地仓库
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
