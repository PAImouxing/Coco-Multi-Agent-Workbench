import React from 'react'
import { X } from 'lucide-react'
import {
  canDeleteVaultDiskHistory,
  isSyntheticVaultFilePath,
  type SidebarDeleteTargetItem
} from './coco-vault-session-actions'
import type { SidebarSelectionScope } from './coco-sidebar-selection'

export function CocoDeleteSessionDialog(props: {
  open: boolean
  targets: readonly SidebarDeleteTargetItem[]
  scope: SidebarSelectionScope
  deleting: boolean
  errorMessage?: string | null
  onCancel: () => void
  onSwitchToArchive: () => void
  onConfirmDelete: () => void
  onForceRemoveFromCoco?: () => void
}): React.JSX.Element | null {
  const {
    open,
    targets,
    scope,
    deleting,
    errorMessage,
    onCancel,
    onSwitchToArchive,
    onConfirmDelete,
    onForceRemoveFromCoco
  } = props

  if (!open || targets.length === 0) {
    return null
  }

  const isBatch = targets.length > 1
  const single = targets[0]
  const diskDeletableCount = targets.filter((item) =>
    canDeleteVaultDiskHistory(item.session)
  ).length
  const syntheticCount = targets.filter((item) =>
    isSyntheticVaultFilePath(item.session.vaultFilePath, item.session.vaultAgent)
  ).length
  const previewNames = targets
    .slice(0, 3)
    .map((item) => `「${item.session.title}」`)
    .join('、')

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="彻底删除对话确认"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) {
          onCancel()
        }
      }}
    >
      <div className="coco-v2-modal-card">
        <div className="coco-v2-modal-header">
          <h2 className="coco-v2-modal-title">
            {isBatch ? `彻底删除 ${targets.length} 条对话？` : '彻底删除对话？'}
          </h2>
          <button
            type="button"
            className="coco-v2-icon-btn"
            aria-label="关闭弹窗"
            disabled={deleting}
            onClick={onCancel}
          >
            <X size={16} />
          </button>
        </div>

        <div className="coco-v2-modal-body">
          <p className="coco-v2-popover-note">
            {isBatch
              ? `确认批量彻底删除 ${previewNames}${targets.length > 3 ? ` 等 ${targets.length} 条会话` : ` 共 ${targets.length} 条会话`} 吗？`
              : `确认彻底删除「${single.session.title}」（${single.agentName} 独立会话）吗？`}
          </p>
          {diskDeletableCount > 0 ? (
            <div className="coco-v2-delete-warning">
              {isBatch ? (
                <>
                  其中 <strong>{diskDeletableCount} 条</strong>关联本机 CLI
                  历史文件，将同步从磁盘删除，操作不可恢复
                  {syntheticCount > 0
                    ? `；另 ${syntheticCount} 条为内置索引记录，将仅从 Coco 侧栏永久移除`
                    : ''}
                  。
                </>
              ) : (
                <>该会话关联本机 CLI 历史文件，将同步从磁盘彻底删除，操作不可恢复。</>
              )}
            </div>
          ) : syntheticCount > 0 ? (
            <div className="coco-v2-delete-note">
              所选会话为内置索引记录，将从 Coco 侧栏永久移除（不会误删外部 CLI 原始文件）。
            </div>
          ) : null}
          <div className="coco-v2-delete-note">
            <div>
              • <strong>彻底删除</strong>：清空聊天记录、关闭绑定的独立 PTY 终端
              {diskDeletableCount > 0
                ? '，并同步删除本机 CLI 历史文件'
                : '，并从 Coco 侧栏永久移除'}
              ，操作不可恢复。
            </div>
            <div>
              • <strong>归档会话</strong>
              ：仅从「最近」列表隐藏，完整保留记忆，随时可从「已归档」恢复。
            </div>
          </div>
          {errorMessage ? (
            <div className="coco-v2-delete-error" role="alert">
              {errorMessage}
            </div>
          ) : null}
        </div>

        <div className="coco-v2-modal-footer">
          <button
            type="button"
            className="coco-v2-btn-secondary"
            disabled={deleting}
            onClick={onCancel}
          >
            取消
          </button>
          {errorMessage && onForceRemoveFromCoco ? (
            <button
              type="button"
              className="coco-v2-btn-secondary"
              disabled={deleting}
              onClick={onForceRemoveFromCoco}
            >
              仅从 Coco 移除
            </button>
          ) : scope !== 'archived' ? (
            <button
              type="button"
              className="coco-v2-btn-secondary"
              disabled={deleting}
              onClick={onSwitchToArchive}
            >
              {isBatch ? '改用批量归档' : '改用归档'}
            </button>
          ) : null}
          <button
            type="button"
            className="coco-v2-btn-danger"
            disabled={deleting}
            onClick={onConfirmDelete}
          >
            {deleting
              ? '正在删除…'
              : errorMessage
                ? '重试删盘'
                : isBatch
                  ? `彻底删除 ${targets.length} 项`
                  : '彻底删除'}
          </button>
        </div>
      </div>
    </div>
  )
}
