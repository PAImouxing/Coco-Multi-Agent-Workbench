import React, { useEffect, useRef, useState } from 'react'
import {
  clampCocoSidebarWidth,
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH
} from './coco-codex-shell-types'

export function CocoSidebarResizer(props: {
  width: number
  onPreviewWidth: (width: number) => void
  onCommitWidth: (width: number) => void
  onDraggingChange: (dragging: boolean) => void
}): React.JSX.Element {
  const { width, onPreviewWidth, onCommitWidth, onDraggingChange } = props
  const [dragging, setDragging] = useState(false)
  const dragStateRef = useRef<{ startX: number; startWidth: number; latestWidth: number } | null>(
    null
  )

  useEffect(() => {
    if (!dragging) {
      return
    }
    const handleMouseMove = (event: MouseEvent): void => {
      const current = dragStateRef.current
      if (!current) {
        return
      }
      const next = clampCocoSidebarWidth(
        current.startWidth + (event.clientX - current.startX),
        window.innerWidth
      )
      current.latestWidth = next
      onPreviewWidth(next)
    }
    const handleMouseUp = (): void => {
      const current = dragStateRef.current
      dragStateRef.current = null
      setDragging(false)
      onDraggingChange(false)
      if (current) {
        onCommitWidth(current.latestWidth)
      }
    }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [dragging, onCommitWidth, onDraggingChange, onPreviewWidth])

  const handleMouseDown = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    dragStateRef.current = { startX: event.clientX, startWidth: width, latestWidth: width }
    setDragging(true)
    onDraggingChange(true)
  }

  const handleDoubleClick = (): void => {
    onPreviewWidth(DEFAULT_SIDEBAR_WIDTH)
    onCommitWidth(DEFAULT_SIDEBAR_WIDTH)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      const next = clampCocoSidebarWidth(width - 16, window.innerWidth)
      onPreviewWidth(next)
      onCommitWidth(next)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      const next = clampCocoSidebarWidth(width + 16, window.innerWidth)
      onPreviewWidth(next)
      onCommitWidth(next)
    } else if (event.key === 'Home') {
      event.preventDefault()
      onPreviewWidth(DEFAULT_SIDEBAR_WIDTH)
      onCommitWidth(DEFAULT_SIDEBAR_WIDTH)
    }
  }

  return (
    <div className="coco-v2-sidebar-resizer">
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="拖动调整侧边栏宽度"
        aria-valuemin={MIN_SIDEBAR_WIDTH}
        aria-valuemax={MAX_SIDEBAR_WIDTH}
        aria-valuenow={width}
        title="左右拖动调整侧边栏宽度（双击恢复默认）"
        className="coco-v2-sidebar-resizer-handle"
        data-active={dragging ? 'true' : 'false'}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleKeyDown}
      />
    </div>
  )
}
