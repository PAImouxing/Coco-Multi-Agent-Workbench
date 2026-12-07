import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Blocks,
  CalendarClock,
  Clock,
  Ellipsis,
  Globe,
  Home,
  Network,
  RefreshCw,
  Settings,
  Sparkles
} from 'lucide-react'
import { useAppStore } from '@/store/index'
import {
  getAllCocoAgents,
  useCocoCodexShellStore,
  type CocoShellSection
} from './coco-codex-shell-store'
import { resolveCocoAgentQuota } from './coco-codex-quota-helper'
import { CocoAgentIcon } from './CocoAgentIcons'

type RailPopoverKind = 'more' | 'usage' | 'account' | null

export function CocoCodexRail(): React.JSX.Element {
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveSettingsTab = useCocoCodexShellStore((s) => s.setActiveSettingsTab)
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)

  const rateLimits = useAppStore((s) => s.rateLimits)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)

  const [openPopover, setOpenPopover] = useState<RailPopoverKind>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [appVersion, setAppVersion] = useState('')
  const popoverRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let cancelled = false
    void window.api.updater
      ?.getVersion?.()
      .then((ver) => {
        if (!cancelled && typeof ver === 'string' && ver.trim()) {
          setAppVersion(ver.trim())
        }
      })
      .catch(() => {
        // 浏览器预览环境无 updater 时静默忽略
      })
    return () => {
      cancelled = true
    }
  }, [])

  const allAgents = useMemo(() => getAllCocoAgents(customAgents), [customAgents])
  const currentAgent = useMemo(
    () => allAgents.find((a) => a.id === activeAgentId) ?? allAgents[0],
    [allAgents, activeAgentId]
  )

  const usageInfo = useMemo(
    () => resolveCocoAgentQuota(currentAgent, rateLimits),
    [currentAgent, rateLimits]
  )

  // 收起/展开侧栏时同步关闭已打开的浮层
  useEffect(() => {
    setOpenPopover(null)
  }, [sidebarCollapsed])

  useEffect(() => {
    if (!openPopover) {
      return
    }
    const handlePointerDown = (event: MouseEvent): void => {
      if (
        popoverRef.current &&
        event.target instanceof Node &&
        !popoverRef.current.contains(event.target)
      ) {
        setOpenPopover(null)
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpenPopover(null)
      }
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [openPopover])

  const handleSelectSection = (section: CocoShellSection): void => {
    setActiveSection(section)
    setOpenPopover(null)
  }

  const handleToggleUsage = (): void => {
    const next = openPopover === 'usage' ? null : 'usage'
    setOpenPopover(next)
    if (next === 'usage') {
      void fetchRateLimits()
    }
  }

  const handleManualRefreshUsage = async (): Promise<void> => {
    if (refreshing) {
      return
    }
    setRefreshing(true)
    try {
      await (currentAgent.id === 'claude' || currentAgent.id === 'codex'
        ? refreshRateLimits([currentAgent.id])
        : refreshRateLimits())
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <aside className="coco-v2-rail" aria-label="主导航">
      <div className="coco-v2-rail-group">
        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'chat' ? 'true' : 'false'}
          data-tooltip="工作台与对话"
          aria-label="工作台与对话"
          onClick={() => handleSelectSection('chat')}
        >
          <Home size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'team' ? 'true' : 'false'}
          data-tooltip="多模型协同"
          aria-label="多模型协同"
          onClick={() => handleSelectSection('team')}
        >
          <Network size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'automations' ? 'true' : 'false'}
          data-tooltip="定时任务"
          aria-label="定时任务"
          onClick={() => handleSelectSection('automations')}
        >
          <CalendarClock size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'customize' ? 'true' : 'false'}
          data-tooltip="自定义（插件 / 技能 / 工作伙伴）"
          aria-label="自定义"
          onClick={() => handleSelectSection('customize')}
        >
          <Blocks size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={openPopover === 'more' ? 'true' : 'false'}
          data-tooltip="更多"
          aria-label="更多"
          onClick={() => setOpenPopover(openPopover === 'more' ? null : 'more')}
        >
          <Ellipsis size={18} strokeWidth={1.75} />
        </button>
      </div>

      <div className="coco-v2-rail-group">
        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={openPopover === 'usage' ? 'true' : 'false'}
          data-tooltip={`${currentAgent.name} 用量与额度`}
          aria-label="当前代理用量"
          onClick={handleToggleUsage}
        >
          <Clock size={17} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-avatar"
          data-tooltip="账户与设置"
          aria-label="账户与设置"
          onClick={() => setOpenPopover(openPopover === 'account' ? null : 'account')}
        >
          C
        </button>
      </div>

      {openPopover === 'more' ? (
        <div
          ref={popoverRef}
          className="coco-v2-popover"
          style={{ left: 56, top: 170 }}
          role="menu"
        >
          <div className="coco-v2-popover-title">更多工具</div>
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => handleSelectSection('customize')}
          >
            <span>插件、技能与工作伙伴</span>
            <Sparkles size={14} />
          </button>
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              setActiveSettingsTab('network')
              handleSelectSection('settings')
            }}
          >
            <span>设置（Ctrl+,）</span>
            <Settings size={14} />
          </button>
        </div>
      ) : null}

      {openPopover === 'usage' ? (
        <div
          ref={popoverRef}
          className="coco-v2-popover"
          style={{ left: 56, bottom: 54, width: 292 }}
          role="dialog"
          aria-label="当前代理额度"
        >
          <div className="coco-v2-popover-row">
            <span className="coco-v2-item-main">
              <CocoAgentIcon agent={currentAgent} />
              <span className="coco-v2-item-title">{currentAgent.name}</span>
            </span>
            {usageInfo.canRefresh ? (
              <button
                type="button"
                className="coco-v2-icon-btn"
                title="按需刷新本机额度"
                aria-label="按需刷新本机额度"
                onClick={() => void handleManualRefreshUsage()}
              >
                <RefreshCw size={13} />
              </button>
            ) : null}
          </div>
          <div className="coco-v2-popover-title">{usageInfo.sourceLabel}</div>
          <div className="coco-v2-popover-row">
            <span className="coco-v2-item-title">{usageInfo.primaryLabel}</span>
            <span className="coco-v2-item-meta">{usageInfo.primaryValue}</span>
          </div>
          <div className="coco-v2-popover-row">
            <span>{usageInfo.secondaryLabel}</span>
            <span className="coco-v2-item-meta">{usageInfo.secondaryValue}</span>
          </div>
          {usageInfo.buckets.length > 0 ? (
            <>
              <div className="coco-v2-popover-divider" />
              {usageInfo.buckets.map((bucket) => (
                <div key={bucket.name} className="coco-v2-popover-row">
                  <span className="coco-v2-item-title" title={bucket.name}>
                    {bucket.name}
                  </span>
                  <span className="coco-v2-item-meta">{bucket.remainText}</span>
                </div>
              ))}
            </>
          ) : null}
          <div className="coco-v2-popover-divider" />
          <div className="coco-v2-popover-note">{usageInfo.complianceNote}</div>
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              setActiveSettingsTab('agents')
              handleSelectSection('settings')
            }}
          >
            <span>管理代理与 API Key</span>
            <Settings size={14} />
          </button>
        </div>
      ) : null}

      {openPopover === 'account' ? (
        <div
          ref={popoverRef}
          className="coco-v2-popover"
          style={{ left: 56, bottom: 14, width: 236 }}
          role="menu"
        >
          <div className="coco-v2-popover-title">
            {appVersion ? `Coco 工作台 · v${appVersion}` : 'Coco 工作台'}
          </div>
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              setActiveSettingsTab('network')
              handleSelectSection('settings')
            }}
          >
            <span>设置（Ctrl+,）</span>
            <Settings size={14} />
          </button>
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              setActiveSettingsTab('network')
              handleSelectSection('settings')
            }}
          >
            <span>客户端网络</span>
            <Globe size={14} />
          </button>
          <div className="coco-v2-popover-divider" />
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              setActiveSettingsTab('about')
              handleSelectSection('settings')
            }}
          >
            <span>关于与更新</span>
            <RefreshCw size={14} />
          </button>
        </div>
      ) : null}
    </aside>
  )
}
