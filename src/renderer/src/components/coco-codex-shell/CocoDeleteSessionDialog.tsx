import React, { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import {
  canDeleteVaultDiskHistory,
  isProtectedExternalIdeVaultPath,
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
  onConfirmDelete: (options?: { deleteDisk?: boolean }) => void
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

  const [deleteDiskAlso, setDeleteDiskAlso] = useState(false)
  const targetSignature = targets.map((item) => item.session.id).join('|')

  useEffect(() => {
    if (!open) {
      setDeleteDiskAlso(false)
    }
  }, [open, targetSignature])

  if (!open || targets.length === 0) {
    return null
  }

  const isBatch = targets.length > 1
  const single = targets[0]
  const externalCount = targets.filter((item) => item.session.id.startsWith('vault:')).length
  const allExternal = externalCount === targets.length
  const diskDeletableCount = targets.filter((item) =>
    canDeleteVaultDiskHistory(item.session)
  ).length
  const protectedIdeCount = targets.filter((item) =>
    isProtectedExternalIdeVaultPath(item.session.vaultFilePath, item.session.vaultAgent)
  ).length
  const willDeleteDisk = deleteDiskAlso && diskDeletableCount > 0
  const previewNames = targets
    .slice(0, 3)
    .map((item) => `「${item.session.title}」`)
    .join('、')

  const modalTitle =
    allExternal && !willDeleteDisk
      ? isBatch
        ? `从 Coco 移除 ${targets.length} 条外部历史？`
        : '从 Coco 移除外部历史？'
      : isBatch
        ? `彻底删除 ${targets.length} 条对话？`
        : '彻底删除对话？'

  const confirmText = deleting
    ? willDeleteDisk
      ? '正在删盘…'
      : '正在移除…'
    : errorMessage
      ? '重试删盘'
      : allExternal && !willDeleteDisk
        ? isBatch
          ? `移除 ${targets.length} 项`
          : '从 Coco 移除'
        : isBatch
          ? `彻底删除 ${targets.length} 项`
          : '彻底删除'

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) {
          onCancel()
        }
      }}
    >
      <div className="coco-v2-modal-card">
        <div className="coco-v2-modal-header">
          <h2 className="coco-v2-modal-title">{modalTitle}</h2>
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
            {allExternal && !willDeleteDisk
              ? isBatch
                ? `确认将 ${previewNames}${targets.length > 3 ? ` 等 ${targets.length} 条外部历史` : ` 共 ${targets.length} 条外部历史`} 从 Coco 侧栏永久移除吗？原始磁盘文件将保持不动。`
                : `确认将「${single.session.title}」（${single.agentName} 外部历史）从 Coco 侧栏永久移除吗？不会删除原始磁盘文件。`
              : isBatch
                ? `确认批量彻底删除 ${previewNames}${targets.length > 3 ? ` 等 ${targets.length} 条会话` : ` 共 ${targets.length} 条会话`} 吗？`
                : `确认彻底删除「${single.session.title}」（${single.agentName} 独立会话）吗？`}
          </p>

          {diskDeletableCount > 0 ? (
            <label className="coco-v2-delete-check">
              <input
                type="checkbox"
                checked={deleteDiskAlso}
                disabled={deleting}
                onChange={(e) => setDeleteDiskAlso(e.target.checked)}
              />
              <span>同时删除本机 CLI 磁盘历史文件（不可恢复，涉及 {diskDeletableCount} 条）</span>
            </label>
          ) : null}

          {willDeleteDisk ? (
            <div className="coco-v2-delete-warning">
              已勾选删盘：将同步删除 <strong>{diskDeletableCount} 条</strong>本机 CLI
              原始历史文件，操作不可恢复。
            </div>
          ) : protectedIdeCount > 0 ? (
            <div className="coco-v2-delete-warning">
              含 <strong>{protectedIdeCount} 条</strong>外部 IDE 对话，已自动受保护，仅从 Coco
              侧栏移除，不会删除原始磁盘文件。
            </div>
          ) : null}

          <div className="coco-v2-delete-note">
            <div>
              • <strong>安全移出 Coco</strong>：外部扫描历史默认仅从 Coco 侧栏永久移除，绝不误删
              Antigravity IDE / Codex 原始文件。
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
            onClick={() => onConfirmDelete({ deleteDisk: willDeleteDisk })}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
