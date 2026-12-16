import React, { useEffect, useState } from 'react'
import {
  Blocks,
  Clock,
  HelpCircle,
  MessageSquare,
  Search,
  Settings,
  Users,
  Workflow
} from 'lucide-react'
import type { CocoShellSection, CocoTeamArea } from './coco-codex-shell-store'
import type { CocoSettingsTabId } from './coco-settings-helper'

export function CocoSidebarOrcaNav(props: {
  activeSection: CocoShellSection
  activeTeamArea: CocoTeamArea
  onOpenSearch: () => void
  onSelectSection: (section: CocoShellSection, teamArea?: CocoTeamArea) => void
}): React.JSX.Element {
  const { activeSection, activeTeamArea, onOpenSearch, onSelectSection } = props

  return (
    <nav className="coco-orca-nav-block" aria-label="主导航">
      <button
        type="button"
        className="coco-orca-search-trigger"
        title="全局搜索（Ctrl+K）"
        aria-label="全局搜索"
        onClick={onOpenSearch}
      >
        <Search size={14} strokeWidth={1.8} />
        <span>搜索</span>
        <kbd className="coco-orca-search-kbd">Ctrl+K</kbd>
      </button>

      <button
        type="button"
        className="coco-orca-nav-item"
        data-active={activeSection === 'chat' ? 'true' : 'false'}
        onClick={() => onSelectSection('chat')}
      >
        <MessageSquare size={15} strokeWidth={1.75} />
        <span>主页对话</span>
      </button>

      <button
        type="button"
        className="coco-orca-nav-item"
        data-active={activeSection === 'team' && activeTeamArea === 'group' ? 'true' : 'false'}
        onClick={() => onSelectSection('team', 'group')}
      >
        <Users size={15} strokeWidth={1.75} />
        <span>多模型协作</span>
      </button>

      <button
        type="button"
        className="coco-orca-nav-item"
        data-active={activeSection === 'team' && activeTeamArea === 'pipeline' ? 'true' : 'false'}
        onClick={() => onSelectSection('team', 'pipeline')}
      >
        <Workflow size={15} strokeWidth={1.75} />
        <span>Bot 团队</span>
      </button>

      <button
        type="button"
        className="coco-orca-nav-item"
        data-active={activeSection === 'automations' ? 'true' : 'false'}
        onClick={() => onSelectSection('automations')}
      >
        <Clock size={15} strokeWidth={1.75} />
        <span>定时任务</span>
      </button>

      <button
        type="button"
        className="coco-orca-nav-item"
        data-active={activeSection === 'customize' ? 'true' : 'false'}
        onClick={() => onSelectSection('customize')}
      >
        <Blocks size={15} strokeWidth={1.75} />
        <span>技能与插件</span>
      </button>
    </nav>
  )
}

export function CocoSidebarOrcaFooter(props: {
  activeSection: CocoShellSection
  onOpenSettings: (tab?: CocoSettingsTabId) => void
}): React.JSX.Element {
  const { activeSection, onOpenSettings } = props
  const [appVersion, setAppVersion] = useState('')

  useEffect(() => {
    let cancelled = false
    void window.api?.updater
      ?.getVersion?.()
      .then((ver) => {
        if (!cancelled && typeof ver === 'string' && ver.trim()) {
          setAppVersion(ver.trim())
        }
      })
      .catch(() => {
        // 浏览器预览环境无 updater 时静默回退
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="coco-orca-sidebar-footer">
      <div className="coco-orca-footer-actions">
        <button
          type="button"
          className="coco-orca-footer-icon-btn"
          data-active={activeSection === 'settings' ? 'true' : 'false'}
          title="设置（Ctrl+,）"
          aria-label="设置"
          onClick={() => onOpenSettings()}
        >
          <Settings size={14} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className="coco-orca-footer-icon-btn"
          title="使用引导与环境设置"
          aria-label="使用引导"
          onClick={() => onOpenSettings('about')}
        >
          <HelpCircle size={14} strokeWidth={1.75} />
        </button>
      </div>
      <span className="coco-orca-version">{appVersion ? `Coco v${appVersion}` : 'Coco'}</span>
    </div>
  )
}
