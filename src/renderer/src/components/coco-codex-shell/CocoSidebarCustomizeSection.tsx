import React from 'react'
import { Blocks, ChevronRight, Sparkles } from 'lucide-react'
import { useCocoCodexShellStore, type CocoCustomizeTabId } from './coco-codex-shell-store'

const CUSTOMIZE_NAV_ITEMS: readonly {
  id: CocoCustomizeTabId
  label: string
  icon: React.JSX.Element
}[] = [
  {
    id: 'skills',
    label: '技能（Skills）',
    icon: <Sparkles size={14} strokeWidth={1.75} />
  },
  {
    id: 'plugins',
    label: '插件与主题',
    icon: <Blocks size={14} strokeWidth={1.75} />
  }
]

export function CocoSidebarCustomizeSection(): React.JSX.Element {
  const activeTab = useCocoCodexShellStore((s) => s.activeCustomizeTab)
  const setActiveTab = useCocoCodexShellStore((s) => s.setActiveCustomizeTab)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)

  return (
    <div className="coco-v2-customize-nav" data-coco-customize-nav="v2">
      <div className="coco-v2-section-label">
        <span>扩展分类</span>
        <span>{CUSTOMIZE_NAV_ITEMS.length}</span>
      </div>

      {CUSTOMIZE_NAV_ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className="coco-v2-list-item"
          data-active={activeTab === item.id ? 'true' : 'false'}
          data-coco-customize-tab={item.id}
          onClick={() => setActiveTab(item.id)}
        >
          <span className="coco-v2-item-main">
            {item.icon}
            <span className="coco-v2-item-title">{item.label}</span>
          </span>
        </button>
      ))}

      <button
        type="button"
        className="coco-v2-customize-footer-note"
        onClick={() => setActiveSection('team')}
      >
        <span className="coco-v2-customize-footer-head">
          <span>工作伙伴（Bots）已归口</span>
          <ChevronRight size={13} strokeWidth={1.8} />
        </span>
        <span className="coco-v2-customize-footer-desc">
          Bot 创建、岗位红线与成员统一在「多 Bot 协同」管理。
        </span>
      </button>
    </div>
  )
}
