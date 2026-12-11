import React, { useEffect } from 'react'

export function CocoAutomationDeleteDialog(props: {
  name: string
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}): React.JSX.Element {
  const { name, busy, onCancel, onConfirm } = props

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !busy) {
        onCancel()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onCancel])

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="删除定时任务确认"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel()
        }
      }}
    >
      <div className="coco-v2-modal-card">
        <h2 className="coco-v2-modal-title">删除定时任务「{name}」？</h2>
        <p className="coco-v2-modal-desc">
          删除后该定时任务将立即从本机调度器移除且无法恢复。若只是暂时不需要运行，建议改用状态开关暂停。
        </p>
        <div className="coco-v2-modal-actions">
          <button
            type="button"
            className="coco-v2-btn-secondary"
            disabled={busy}
            onClick={onCancel}
          >
            取消
          </button>
          <button type="button" className="coco-v2-btn-danger" disabled={busy} onClick={onConfirm}>
            {busy ? '正在删除…' : '确认删除'}
          </button>
        </div>
      </div>
    </div>
  )
}
