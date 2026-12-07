import React, { useEffect, useState } from 'react'

export function CocoTextPromptDialog(props: {
  open: boolean
  title: string
  description?: string
  placeholder?: string
  initialValue?: string
  confirmLabel?: string
  onCancel: () => void
  onConfirm: (value: string) => void
}): React.JSX.Element | null {
  const {
    open,
    title,
    description,
    placeholder,
    initialValue = '',
    confirmLabel = '确定',
    onCancel,
    onConfirm
  } = props
  const [value, setValue] = useState(initialValue)

  useEffect(() => {
    if (open) {
      setValue(initialValue)
    }
  }, [open, initialValue])

  if (!open) {
    return null
  }

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel()
        }
      }}
    >
      <form
        className="coco-v2-modal"
        onSubmit={(event) => {
          event.preventDefault()
          const trimmed = value.trim()
          if (!trimmed) {
            return
          }
          onConfirm(trimmed)
        }}
      >
        <h2 className="coco-v2-modal-title">{title}</h2>
        {description ? <p className="coco-v2-modal-desc">{description}</p> : null}
        <div className="coco-v2-field">
          <input
            className="coco-v2-input"
            placeholder={placeholder}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            required
          />
        </div>
        <div className="coco-v2-modal-footer">
          <button type="button" className="coco-v2-btn-secondary" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="coco-v2-btn-primary" disabled={!value.trim()}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
