import React from 'react'
import { PanelLeft, SquarePen } from 'lucide-react'

export function CocoWindowTitlebar(props: {
  sidebarCollapsed: boolean
  onToggleSidebar: () => void
  onNewChat: () => void
}): React.JSX.Element {
  const { sidebarCollapsed, onToggleSidebar, onNewChat } = props

  return (
    <header className="coco-v2-titlebar" aria-label="窗口顶栏">
      <div className="coco-v2-titlebar-left">
        <button
          type="button"
          className="coco-v2-titlebar-btn"
          data-active={sidebarCollapsed ? 'true' : 'false'}
          title={sidebarCollapsed ? '展开侧栏' : '收起侧栏'}
          aria-label={sidebarCollapsed ? '展开侧栏' : '收起侧栏'}
          onClick={onToggleSidebar}
        >
          <PanelLeft size={15} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className="coco-v2-titlebar-btn"
          title="新建对话"
          aria-label="新建对话"
          onClick={onNewChat}
        >
          <SquarePen size={15} strokeWidth={1.75} />
        </button>
      </div>
    </header>
  )
}
