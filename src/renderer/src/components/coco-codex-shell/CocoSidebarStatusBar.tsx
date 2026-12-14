import React from 'react'

export function CocoSidebarStatusBar(props: {
  enabledAutomations: number
  totalAutomations: number
  employeeCount: number
  onClick: () => void
}): React.JSX.Element {
  const { enabledAutomations, totalAutomations, employeeCount, onClick } = props
  return (
    <button
      type="button"
      className="coco-v5-status-bar"
      onClick={onClick}
      title="查看定时任务与助手概览（定时任务仅用官方 API Key）"
    >
      <span className="coco-v5-sb-group">
        <span className="coco-v5-sb-dot" data-active={enabledAutomations > 0 ? 'true' : 'false'} />
        <span>
          定时 {enabledAutomations}/{totalAutomations}
        </span>
        <span>·</span>
        <span>助手 {employeeCount} 位</span>
      </span>
      <span>概览 ▴</span>
    </button>
  )
}
