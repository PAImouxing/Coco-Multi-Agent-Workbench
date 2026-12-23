import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Blocks, Clock, Globe, Home, Network, Settings, Workflow } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useCocoVisibleAgents } from './coco-agent-capability-routing'
import { openCocoAgentSettings, openCocoGeneralSettings } from './coco-api-tokens-client'
import { useCocoCodexShellStore, type CocoShellSection } from './coco-codex-shell-store'
import { resolveCocoAgentQuota } from './coco-codex-quota-helper'
import { isGeminiDesktopAgentId } from './coco-agent-catalog'
import {
  openGeminiOfficialUsagePopover,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-client'
import { CocoQuotaPopoverContent, useCocoQuotaActions } from './CocoQuotaPopoverContent'

type RailPopoverKind = 'usage' | 'account' | null

export function CocoCodexRail(): React.JSX.Element {
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const activeTeamArea = useCocoCodexShellStore((s) => s.activeTeamArea)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveTeamArea = useCocoCodexShellStore((s) => s.setActiveTeamArea)
  const sidebarCollapsed = useCocoCodexShellStore((s) => s.sidebarCollapsed)
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const setOnboardingDetectModalOpen = useCocoCodexShellStore((s) => s.setOnboardingDetectModalOpen)

  const rateLimits = useAppStore((s) => s.rateLimits)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const geminiOfficialUsage = useCocoGeminiDesktopBridgeStore((s) => s.officialUsage)

  const [openPopover, setOpenPopover] = useState<RailPopoverKind>(null)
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

  const allAgents = useCocoVisibleAgents()
  const currentAgent = useMemo(
    () => allAgents.find((a) => a.id === activeAgentId) ?? allAgents[0] ?? null,
    [allAgents, activeAgentId]
  )

  const usageInfo = useMemo(
    () =>
      currentAgent
        ? resolveCocoAgentQuota(
            currentAgent,
            rateLimits,
            undefined,
            isGeminiDesktopAgentId(currentAgent.id) ? { geminiOfficialUsage } : undefined
          )
        : null,
    [currentAgent, rateLimits, geminiOfficialUsage]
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
    const appState = useAppStore.getState()
    if (appState.activeView === 'health') {
      appState.closeHealthPage()
    }
    setActiveSection(section)
    setOpenPopover(null)
  }

  const handleOpenHealthCenter = (): void => {
    setOpenPopover(null)
    useAppStore.getState().openHealthPage()
  }

  const { refreshing, refreshQuota, openAgentSettings } = useCocoQuotaActions(
    currentAgent?.id ?? ''
  )

  const handleToggleUsage = (): void => {
    const next = openPopover === 'usage' ? null : 'usage'
    setOpenPopover(next)
    if (next === 'usage' && currentAgent) {
      if (isGeminiDesktopAgentId(currentAgent.id)) {
        void openGeminiOfficialUsagePopover()
      } else if (currentAgent.kind === 'cli') {
        void fetchRateLimits()
      }
    }
  }

  return (
    <aside className="coco-v2-rail" aria-label="主导航">
      <div className="coco-v2-rail-group">
        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'chat' ? 'true' : 'false'}
          data-tooltip="主页"
          aria-label="主页"
          onClick={() => handleSelectSection('chat')}
        >
          <Home size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'team' && activeTeamArea === 'group' ? 'true' : 'false'}
          data-tooltip="多模型协作"
          aria-label="多模型协作"
          onClick={() => {
            setActiveTeamArea('group')
            handleSelectSection('team')
          }}
        >
          <Network size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'team' && activeTeamArea === 'pipeline' ? 'true' : 'false'}
          data-tooltip="Bot 团队"
          aria-label="Bot 团队"
          onClick={() => {
            setActiveTeamArea('pipeline')
            handleSelectSection('team')
          }}
        >
          <Workflow size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'automations' ? 'true' : 'false'}
          data-tooltip="定时任务"
          aria-label="定时任务"
          onClick={() => handleSelectSection('automations')}
        >
          <Clock size={18} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={activeSection === 'customize' ? 'true' : 'false'}
          data-tooltip="技能与插件"
          aria-label="技能与插件"
          onClick={() => handleSelectSection('customize')}
        >
          <Blocks size={18} strokeWidth={1.75} />
        </button>
      </div>

      <div className="coco-v2-rail-group">
        <button
          type="button"
          className="coco-v2-rail-btn"
          data-active={openPopover === 'usage' ? 'true' : 'false'}
          data-tooltip={
            openPopover === 'usage'
              ? undefined
              : currentAgent
                ? `${currentAgent.name} 额度`
                : '代理额度（尚未添加代理）'
          }
          aria-label="当前代理额度"
          aria-expanded={openPopover === 'usage'}
          onClick={handleToggleUsage}
        >
          <Clock size={17} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          className="coco-v2-rail-avatar"
          data-tooltip={openPopover === 'account' ? undefined : '账户与设置'}
          aria-label="账户与设置"
          aria-expanded={openPopover === 'account'}
          onClick={() => setOpenPopover(openPopover === 'account' ? null : 'account')}
        >
          C
        </button>
      </div>

      {openPopover === 'usage' ? (
        <div
          ref={popoverRef}
          className="coco-v2-popover"
          style={{ left: 56, bottom: 54, width: 340 }}
          role="dialog"
          aria-label="当前代理额度"
        >
          {currentAgent && usageInfo ? (
            <CocoQuotaPopoverContent
              agent={currentAgent}
              usageInfo={usageInfo}
              activeTab="quota"
              refreshing={refreshing}
              onRefresh={() => void refreshQuota()}
            />
          ) : (
            <>
              <div className="coco-v2-popover-title">尚未添加代理</div>
              <div className="coco-v2-popover-note">
                请先检测并添加本机代理，或前往设置配置官方 / 中转站 API 令牌。
              </div>
              <button
                type="button"
                className="coco-v2-popover-btn"
                onClick={() => {
                  setOpenPopover(null)
                  setOnboardingDetectModalOpen(true)
                }}
              >
                <span>检测本机代理</span>
              </button>
              <button
                type="button"
                className="coco-v2-popover-btn"
                onClick={() => {
                  setOpenPopover(null)
                  openAgentSettings()
                }}
              >
                <span>管理代理与 API Key</span>
                <Settings size={14} />
              </button>
            </>
          )}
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
              setOpenPopover(null)
              openCocoGeneralSettings()
            }}
          >
            <span>常规设置（Ctrl+,）</span>
            <Settings size={14} />
          </button>
          <button
            type="button"
            className="coco-v2-popover-btn"
            onClick={() => {
              setOpenPopover(null)
              openCocoAgentSettings()
            }}
          >
            <span>代理与 API 令牌</span>
            <Globe size={14} />
          </button>
          <button type="button" className="coco-v2-popover-btn" onClick={handleOpenHealthCenter}>
            <span>环境体检与自愈</span>
            <Activity size={14} />
          </button>
        </div>
      ) : null}
    </aside>
  )
}
