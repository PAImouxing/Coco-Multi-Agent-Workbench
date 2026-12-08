import React from 'react'
import { X } from 'lucide-react'
import type { SidebarDeleteTargetItem } from './coco-vault-session-actions'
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
}): React.JSX.Element | null {
  const {
    open,
    targets,
    scope,
    deleting,
    errorMessage,
    onCancel,
    onSwitchToArchive,
    onConfirmDelete
  } = props

  if (!open || targets.length === 0) {
    return null
  }

  const isBatch = targets.length > 1
  const single = targets[0]
  const vaultCount = targets.filter((item) => Boolean(item.session.vaultFilePath)).length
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
          {isBatch && vaultCount > 0 ? (
            <div className="coco-v2-delete-warning">
              其中 <strong>{vaultCount} 条</strong>关联本机 CLI
              历史记忆，将同步从磁盘彻底删除，操作不可恢复。
            </div>
          ) : null}
          <div className="coco-v2-delete-note">
            <div>
              • <strong>彻底删除</strong>：清空聊天记录、关闭绑定的独立 PTY 终端
              {vaultCount > 0 ? '，并同步删除本机 CLI 历史记忆' : ''}，操作不可恢复。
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
          {scope !== 'archived' ? (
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
            {deleting ? '正在删除…' : isBatch ? `彻底删除 ${targets.length} 项` : '彻底删除'}
          </button>
        </div>
      </div>
    </div>
  )
}
