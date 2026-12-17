import React, { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  MoreHorizontal,
  PanelLeft,
  Settings,
  SquarePen
} from 'lucide-react'

export const COCO_LOGO_PATH =
  'M 48 69 C 56 54 60 36 51 31 C 40 25 22 44 17 68 C 12 91 25 103 42 92 C 56 83 68 64 75 51 C 80 42 74 34 67 39 C 60 44 63 54 73 59 C 82 63 86 73 96 71 C 106 69 114 54 119 41'

export function CocoWindowTitlebar(props: {
  sidebarCollapsed: boolean
  sidebarWidth: number
  canGoBack: boolean
  canGoForward: boolean
  onToggleSidebar: () => void
  onGoBack: () => void
  onGoForward: () => void
  onNewChat: () => void
  onOpenSettings: () => void
  onOpenHealthCenter: () => void
}): React.JSX.Element {
  const {
    sidebarCollapsed,
    sidebarWidth,
    canGoBack,
    canGoForward,
    onToggleSidebar,
    onGoBack,
    onGoForward,
    onNewChat,
    onOpenSettings,
    onOpenHealthCenter
  } = props

  const [menuOpen, setMenuOpen] = useState(false)
  const menuWrapRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) {
      return
    }
    const onPointerDown = (event: MouseEvent): void => {
      if (
        menuWrapRef.current &&
        event.target instanceof Node &&
        !menuWrapRef.current.contains(event.target)
      ) {
        setMenuOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const leftStyle = sidebarCollapsed
    ? undefined
    : { width: `${Math.max(180, sidebarWidth - 10)}px` }

  return (
    <header className="coco-v2-titlebar" aria-label="窗口顶栏">
      <div
        className="coco-v2-titlebar-left"
        data-sidebar-collapsed={sidebarCollapsed ? 'true' : 'false'}
        style={leftStyle}
      >
        <button
          type="button"
          className="coco-orca-brand-btn"
          title="Coco · 新建对话"
          aria-label="Coco 新建对话"
          onClick={onNewChat}
        >
          <svg
            className="coco-orca-brand-logo"
            viewBox="0 0 128 128"
            width={15}
            height={15}
            fill="none"
            aria-hidden="true"
          >
            <path
              d={COCO_LOGO_PATH}
              stroke="currentColor"
              strokeWidth={9.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <div ref={menuWrapRef} className="coco-orca-titlebar-menu-wrap">
          <button
            type="button"
            className="coco-v2-titlebar-btn"
            data-active={menuOpen ? 'true' : 'false'}
            title="更多操作"
            aria-label="更多操作"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <MoreHorizontal size={15} strokeWidth={1.75} />
          </button>

          {menuOpen ? (
            <div className="coco-orca-titlebar-menu" role="menu" aria-label="更多菜单">
              <button
                type="button"
                className="coco-orca-titlebar-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onNewChat()
                }}
              >
                <SquarePen size={14} strokeWidth={1.75} />
                <span>新建对话</span>
              </button>
              <button
                type="button"
                className="coco-orca-titlebar-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenSettings()
                }}
              >
                <Settings size={14} strokeWidth={1.75} />
                <span>打开设置</span>
              </button>
              <button
                type="button"
                className="coco-orca-titlebar-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenHealthCenter()
                }}
              >
                <Activity size={14} strokeWidth={1.75} />
                <span>健康中心</span>
              </button>
            </div>
          ) : null}
        </div>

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

        <div className="coco-orca-tb-nav-group" role="group" aria-label="视图历史导航">
          <button
            type="button"
            className="coco-orca-tb-nav-btn"
            title="后退"
            aria-label="后退"
            disabled={!canGoBack}
            onClick={onGoBack}
          >
            <ArrowLeft size={14} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="coco-orca-tb-nav-btn"
            title="前进"
            aria-label="前进"
            disabled={!canGoForward}
            onClick={onGoForward}
          >
            <ArrowRight size={14} strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </header>
  )
}
