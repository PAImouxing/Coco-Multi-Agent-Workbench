import React from 'react'
import { Archive, FolderOpen, FolderPlus, GitBranchPlus, Trash2 } from 'lucide-react'
import { CocoTextPromptDialog } from './CocoTextPromptDialog'
import { CocoDeleteSessionDialog } from './CocoDeleteSessionDialog'
import type { CocoRecentSession } from './coco-codex-shell-store'
import type {
  SidebarContextMenuState,
  SidebarDeleteTargetState
} from './coco-vault-session-actions'
import { clampContextMenuPosition, type SidebarSelectionScope } from './coco-sidebar-selection'

export function CocoSidebarPopovers(props: {
  menuRef: React.RefObject<HTMLDivElement | null>
  repoMenuOpen: boolean
  allWorktrees: { id: string; repoName: string; branch: string; displayName: string }[]
  contextMenu: SidebarContextMenuState | null
  renameTarget: CocoRecentSession | null
  deleteTarget: SidebarDeleteTargetState | null
  deleting: boolean
  deleteError: string | null
  newTeamModalOpen: boolean
  activeRepoName: string
  onSelectWorktree: (worktreeId: string) => void
  onCloseRepoMenu: () => void
  onCloseContextMenu: () => void
  onClearSelection: () => void
  onOpenAddRepo: () => void
  onOpenCreateWorktree: () => void
  onStartRename: (session: CocoRecentSession) => void
  onArchiveSessions: (sessions: readonly CocoRecentSession[]) => void
  onRestoreSessions: (sessions: readonly CocoRecentSession[]) => void
  onRequestDelete: (sessions: readonly CocoRecentSession[], scope: SidebarSelectionScope) => void
  onCancelDelete: () => void
  onConfirmDelete: (options?: { deleteDisk?: boolean }) => void
  onForceRemoveFromCoco: () => void
  onSwitchDeleteToArchive: () => void
  onCancelRename: () => void
  onConfirmRename: (sessionId: string, nextTitle: string) => void
  onCancelNewTeam: () => void
  onConfirmNewTeam: (name: string) => void
}): React.JSX.Element {
  const {
    menuRef,
    repoMenuOpen,
    allWorktrees,
    contextMenu,
    renameTarget,
    deleteTarget,
    deleting,
    deleteError,
    newTeamModalOpen,
    activeRepoName,
    onSelectWorktree,
    onCloseRepoMenu,
    onCloseContextMenu,
    onClearSelection,
    onOpenAddRepo,
    onOpenCreateWorktree,
    onStartRename,
    onArchiveSessions,
    onRestoreSessions,
    onRequestDelete,
    onCancelDelete,
    onConfirmDelete,
    onForceRemoveFromCoco,
    onSwitchDeleteToArchive,
    onCancelRename,
    onConfirmRename,
    onCancelNewTeam,
    onConfirmNewTeam
  } = props

  const contextMenuPos = contextMenu
    ? clampContextMenuPosition(
        contextMenu.x,
        contextMenu.y,
        204,
        contextMenu.sessions.length > 1 ? 156 : 190,
        typeof window !== 'undefined' ? window.innerWidth : 1280,
        typeof window !== 'undefined' ? window.innerHeight : 800
      )
    : null
  const isBatchContext = Boolean(contextMenu && contextMenu.sessions.length > 1)

  return (
    <>
      {repoMenuOpen ? (
        <div
          ref={menuRef}
          className="coco-v2-popover"
          style={{ left: 60, top: 46, width: 248 }}
          role="menu"
        >
          <div className="coco-v2-popover-title">已导入项目</div>
          {allWorktrees.length === 0 ? (
            <div className="coco-v2-popover-note">暂未导入仓库，可点击下方立即导入本地项目。</div>
          ) : (
            <div className="coco-v2-popover-scroll">
              {allWorktrees.map((wt) => (
                <button
                  key={wt.id}
                  type="button"
                  className="coco-v2-popover-btn"
                  onClick={() => onSelectWorktree(wt.id)}
                >
                  <span className="coco-v2-item-main">
                    <FolderOpen size={14} />
                    <span className="coco-v2-item-title">{wt.displayName}</span>
                  </span>
                  <span className="coco-v2-item-meta">{wt.branch}</span>
                </button>
              ))}
            </div>
          )}
          <div className="coco-v2-popover-divider" />
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              onCloseRepoMenu()
              onOpenAddRepo()
            }}
          >
            <span className="coco-v2-item-main">
              <FolderPlus size={14} />
              <span>导入本地项目 / 文件夹</span>
            </span>
          </button>
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              onCloseRepoMenu()
              onOpenCreateWorktree()
            }}
          >
            <span className="coco-v2-item-main">
              <GitBranchPlus size={14} />
              <span>新建 Worktree 分支</span>
            </span>
          </button>
        </div>
      ) : null}

      {contextMenu && contextMenuPos ? (
        <div
          ref={menuRef}
          className="coco-v2-popover"
          style={{ left: contextMenuPos.left, top: contextMenuPos.top, minWidth: 192 }}
          role="menu"
        >
          {isBatchContext ? (
            <>
              {contextMenu.scope === 'recent' ? (
                <button
                  type="button"
                  className="coco-v2-popover-btn"
                  onClick={() => {
                    onArchiveSessions(contextMenu.sessions)
                    onCloseContextMenu()
                  }}
                >
                  <span>批量归档（{contextMenu.sessions.length} 项）</span>
                  <Archive size={13} />
                </button>
              ) : (
                <button
                  type="button"
                  className="coco-v2-popover-btn"
                  onClick={() => {
                    onRestoreSessions(contextMenu.sessions)
                    onCloseContextMenu()
                  }}
                >
                  <span>批量恢复（{contextMenu.sessions.length} 项）</span>
                </button>
              )}
              <button
                type="button"
                className="coco-v2-popover-btn"
                onClick={() => {
                  onClearSelection()
                  onCloseContextMenu()
                }}
              >
                <span>取消多选</span>
              </button>
              <div className="coco-v2-popover-divider" />
              <button
                type="button"
                className="coco-v2-popover-btn coco-v2-popover-btn-danger"
                onClick={() => {
                  onRequestDelete(contextMenu.sessions, contextMenu.scope)
                  onCloseContextMenu()
                }}
              >
                <span>批量删除（{contextMenu.sessions.length} 项）…</span>
                <Trash2 size={13} />
              </button>
            </>
          ) : contextMenu.scope === 'archived' ? (
            <>
              <button
                type="button"
                className="coco-v2-popover-btn"
                onClick={() => {
                  onRestoreSessions([contextMenu.session])
                  onCloseContextMenu()
                }}
              >
                <span>恢复到最近</span>
              </button>
              <div className="coco-v2-popover-divider" />
              <button
                type="button"
                className="coco-v2-popover-btn coco-v2-popover-btn-danger"
                onClick={() => {
                  onRequestDelete([contextMenu.session], 'archived')
                  onCloseContextMenu()
                }}
              >
                <span>彻底删除</span>
                <Trash2 size={13} />
              </button>
            </>
          ) : (
            <>
              {!contextMenu.isRawVault ? (
                <button
                  type="button"
                  className="coco-v2-popover-btn"
                  onClick={() => {
                    onStartRename(contextMenu.session)
                    onCloseContextMenu()
                  }}
                >
                  <span>重命名</span>
                </button>
              ) : null}
              <button
                type="button"
                className="coco-v2-popover-btn"
                onClick={() => {
                  onCloseContextMenu()
                  onOpenCreateWorktree()
                }}
              >
                <span>分叉到新 Worktree</span>
              </button>
              <button
                type="button"
                className="coco-v2-popover-btn"
                onClick={() => {
                  onArchiveSessions([contextMenu.session])
                  onCloseContextMenu()
                }}
              >
                <span>归档会话</span>
                <Archive size={13} />
              </button>
              <div className="coco-v2-popover-divider" />
              <button
                type="button"
                className="coco-v2-popover-btn coco-v2-popover-btn-danger"
                onClick={() => {
                  onRequestDelete([contextMenu.session], 'recent')
                  onCloseContextMenu()
                }}
              >
                <span>删除对话</span>
                <Trash2 size={13} />
              </button>
            </>
          )}
        </div>
      ) : null}

      <CocoDeleteSessionDialog
        open={Boolean(deleteTarget && deleteTarget.targets.length > 0)}
        targets={deleteTarget?.targets ?? []}
        scope={deleteTarget?.scope ?? 'recent'}
        deleting={deleting}
        errorMessage={deleteError}
        onCancel={onCancelDelete}
        onSwitchToArchive={onSwitchDeleteToArchive}
        onConfirmDelete={onConfirmDelete}
        onForceRemoveFromCoco={onForceRemoveFromCoco}
      />

      <CocoTextPromptDialog
        open={Boolean(renameTarget)}
        title="重命名会话"
        placeholder="输入新的会话标题"
        initialValue={renameTarget?.title ?? ''}
        confirmLabel="保存"
        onCancel={onCancelRename}
        onConfirm={(nextTitle) => {
          if (renameTarget) {
            onConfirmRename(renameTarget.id, nextTitle)
          }
          onCancelRename()
        }}
      />

      <CocoTextPromptDialog
        open={newTeamModalOpen}
        title="新建多模型协同群组"
        description="每个项目可建立独立并行协同群组，互不干扰普通主对话页。"
        placeholder="例如：官网改版并行群"
        initialValue={`${activeRepoName} 并行群`}
        confirmLabel="创建群组"
        onCancel={onCancelNewTeam}
        onConfirm={(name) => {
          onConfirmNewTeam(name)
          onCancelNewTeam()
        }}
      />
    </>
  )
}
