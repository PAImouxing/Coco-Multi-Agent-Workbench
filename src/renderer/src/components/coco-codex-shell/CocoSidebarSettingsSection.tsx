import React from 'react'
import { Blocks, Globe, Info, KeyRound, SlidersHorizontal } from 'lucide-react'
import { filterCocoSettingsTabs, type CocoSettingsTabId } from './coco-settings-helper'

function renderSettingsTabIcon(id: CocoSettingsTabId): React.JSX.Element {
  switch (id) {
    case 'network':
      return <Globe size={14} strokeWidth={1.75} />
    case 'agents':
      return <KeyRound size={14} strokeWidth={1.75} />
    case 'mcp':
      return <Blocks size={14} strokeWidth={1.75} />
    case 'general':
      return <SlidersHorizontal size={14} strokeWidth={1.75} />
    case 'about':
      return <Info size={14} strokeWidth={1.75} />
  }
}

export function CocoSidebarSettingsSection(props: {
  activeTab: CocoSettingsTabId
  onSelectTab: (tab: CocoSettingsTabId) => void
}): React.JSX.Element {
  const { activeTab, onSelectTab } = props
  const items = filterCocoSettingsTabs('')

  return (
    <div className="coco-v2-settings-nav" data-coco-settings-nav="v2">
      <div className="coco-v2-section-label">
        <span>核心设置</span>
        <span>{items.length}</span>
      </div>

      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="coco-v2-list-item"
          data-active={activeTab === item.id ? 'true' : 'false'}
          data-coco-settings-tab={item.id}
          onClick={() => onSelectTab(item.id)}
        >
          <span className="coco-v2-item-main">
            {renderSettingsTabIcon(item.id)}
            <span className="coco-v2-item-title">{item.name}</span>
          </span>
        </button>
      ))}
    </div>
  )
}
