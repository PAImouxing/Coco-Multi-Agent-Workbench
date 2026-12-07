import React from 'react'
import { X } from 'lucide-react'

export function CocoDeleteSessionDialog(props: {
  open: boolean
  title: string
  agentName: string
  hasVaultHistory: boolean
  deleting: boolean
  errorMessage?: string | null
  onCancel: () => void
  onSwitchToArchive: () => void
  onConfirmDelete: () => void
}): React.JSX.Element | null {
  const {
    open,
    title,
    agentName,
    hasVaultHistory,
    deleting,
    errorMessage,
    onCancel,
    onSwitchToArchive,
    onConfirmDelete
  } = props

  if (!open) {
    return null
  }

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
          <h2 className="coco-v2-modal-title">彻底删除对话？</h2>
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
            确认彻底删除「{title}」（{agentName} 独立会话）吗？
          </p>
          <div className="coco-v2-delete-note">
            <div>
              • <strong>彻底删除</strong>：清空该对话全部聊天记录、关闭绑定的独立 PTY 终端
              {hasVaultHistory ? '，并同步删除本机 CLI 历史记忆' : ''}，操作不可恢复。
            </div>
            <div>
              • <strong>归档会话</strong>
              ：仅从「最近」列表隐藏，完整保留记忆，随时可从「已归档」恢复。
            </div>
          </div>
          {errorMessage ? <div className="coco-v2-popover-note">{errorMessage}</div> : null}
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
          <button
            type="button"
            className="coco-v2-btn-secondary"
            disabled={deleting}
            onClick={onSwitchToArchive}
          >
            改用归档
          </button>
          <button
            type="button"
            className="coco-v2-btn-danger"
            disabled={deleting}
            onClick={onConfirmDelete}
          >
            {deleting ? '正在删除…' : '彻底删除'}
          </button>
        </div>
      </div>
    </div>
  )
}
