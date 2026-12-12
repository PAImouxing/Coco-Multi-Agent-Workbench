import React, { useEffect, useState } from 'react'
import { ChevronDown, Clock, Database, Gauge, RefreshCw, Settings } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { runWithFinally } from './coco-async-finally'
import { CocoAgentIcon } from './CocoAgentIcons'
import { useCocoCodexShellStore, type CocoAgentEntry } from './coco-codex-shell-store'
import type { CocoAgentQuotaSnapshot } from './coco-codex-quota-helper'
import type { CocoComposerContextChip } from './coco-codex-context-helper'
import { CocoContextPopoverTab } from './CocoContextPopoverTab'
import type { CocoContextDiagnosticsModel } from './use-coco-context-diagnostics'

export type CocoQuotaPopoverTab = 'quota' | 'context'

export function useCocoQuotaActions(agentId: string): {
  refreshing: boolean
  refreshQuota: () => Promise<void>
  openAgentSettings: () => void
} {
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)
  const claudeSummary = useAppStore((s) => s.claudeUsageSummary)
  const codexSummary = useAppStore((s) => s.codexUsageSummary)
  const fetchClaudeUsage = useAppStore((s) => s.fetchClaudeUsage)
  const fetchCodexUsage = useAppStore((s) => s.fetchCodexUsage)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveSettingsTab = useCocoCodexShellStore((s) => s.setActiveSettingsTab)
  const [refreshing, setRefreshing] = useState(false)

  // 按需读取本机离线历史汇总（零网络请求、不轮询），避免缓存命中率永远为空
  useEffect(() => {
    if (agentId === 'claude' && !claudeSummary) {
      void fetchClaudeUsage()
    } else if (agentId === 'codex' && !codexSummary) {
      void fetchCodexUsage()
    }
  }, [agentId, claudeSummary, codexSummary, fetchClaudeUsage, fetchCodexUsage])

  const refreshQuota = async (): Promise<void> => {
    if (refreshing) {
      return
    }
    setRefreshing(true)
    await runWithFinally(
      async () => {
        await (agentId === 'claude' || agentId === 'codex'
          ? refreshRateLimits([agentId])
          : refreshRateLimits())
      },
      () => setRefreshing(false)
    )
  }

  const openAgentSettings = (): void => {
    const appState = useAppStore.getState()
    if (appState.activeView === 'health') {
      appState.closeHealthPage()
    }
    setActiveSettingsTab('agents')
    setActiveSection('settings')
  }

  return { refreshing, refreshQuota, openAgentSettings }
}

function resolveQuotaTone(remainPercent: number | null): 'ok' | 'warn' | 'danger' {
  if (remainPercent === null) {
    return 'ok'
  }
  if (remainPercent <= 10) {
    return 'danger'
  }
  if (remainPercent <= 25) {
    return 'warn'
  }
  return 'ok'
}

function QuotaMeterRow(props: {
  label: string
  valueText: string
  remainPercent: number | null
  resetText: string
}): React.JSX.Element {
  const { label, valueText, remainPercent, resetText } = props
  const tone = resolveQuotaTone(remainPercent)
  return (
    <div className="coco-v2-quota-item">
      <div className="coco-v2-quota-item-head">
        <span className="coco-v2-item-title" title={label}>
          {label}
        </span>
        <span className="coco-v2-quota-val" data-tone={tone}>
          {valueText}
        </span>
      </div>
      {remainPercent !== null ? (
        <div className="coco-v2-quota-bar-track" aria-hidden="true">
          <div
            className="coco-v2-quota-bar-fill"
            data-tone={tone}
            style={{ width: `${Math.max(0, Math.min(100, remainPercent))}%` }}
          />
        </div>
      ) : null}
      {resetText ? <div className="coco-v2-quota-reset">{resetText}</div> : null}
    </div>
  )
}

export function CocoComposerMetricsStrip(props: {
  tokenLabel: string | null
  contextChip: CocoComposerContextChip
  limitLabel: string
  activeOpenTab: CocoQuotaPopoverTab | null
  onToggleTab: (tab: CocoQuotaPopoverTab, target: HTMLElement) => void
}): React.JSX.Element {
  const { tokenLabel, contextChip, limitLabel, activeOpenTab, onToggleTab } = props
  return (
    <div className="coco-v2-metrics-strip" aria-label="当前代理真实指标">
      {tokenLabel ? (
        <button
          type="button"
          className="coco-v2-metric-chip coco-v2-metric-chip-btn coco-v2-metric-chip-token"
          data-open={activeOpenTab === 'context' ? 'true' : 'false'}
          title="本机累计 Token 与缓存命中率（点击查看上下文与消耗统计）"
          aria-label="查看本机累计 Token 与上下文统计"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => onToggleTab('context', e.currentTarget)}
        >
          <Database size={12} strokeWidth={1.7} />
          <span className="coco-v2-metric-chip-text">{tokenLabel}</span>
        </button>
      ) : null}

      <button
        type="button"
        className="coco-v2-metric-chip coco-v2-metric-chip-btn"
        data-open={activeOpenTab === 'context' ? 'true' : 'false'}
        data-tone={contextChip.tone}
        title={contextChip.tooltip}
        aria-label="查看上下文诊断与本机统计"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => onToggleTab('context', e.currentTarget)}
      >
        <Gauge size={12} strokeWidth={1.7} />
        <span>{contextChip.label}</span>
        <ChevronDown size={10} />
      </button>

      <button
        type="button"
        className="coco-v2-metric-chip coco-v2-metric-chip-btn"
        data-open={activeOpenTab === 'quota' ? 'true' : 'false'}
        title="点击查看当前代理额度与各模型池详情"
        aria-label="查看当前代理额度详情"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => onToggleTab('quota', e.currentTarget)}
      >
        <Clock size={12} strokeWidth={1.7} />
        <span>{limitLabel}</span>
        <ChevronDown size={10} />
      </button>
    </div>
  )
}

export function CocoQuotaPopoverContent(props: {
  agent: CocoAgentEntry
  usageInfo: CocoAgentQuotaSnapshot
  contextDiagnostics?: CocoContextDiagnosticsModel
  activeTab?: CocoQuotaPopoverTab
  onTabChange?: (tab: CocoQuotaPopoverTab) => void
  refreshing: boolean
  onRefresh: () => void
  onOpenAgentSettings: () => void
}): React.JSX.Element {
  const {
    agent,
    usageInfo,
    contextDiagnostics,
    activeTab: controlledTab,
    onTabChange,
    refreshing,
    onRefresh,
    onOpenAgentSettings
  } = props
  const [innerTab, setInnerTab] = useState<CocoQuotaPopoverTab>(controlledTab ?? 'quota')
  const currentTab: CocoQuotaPopoverTab = contextDiagnostics ? (controlledTab ?? innerTab) : 'quota'

  const handleSelectTab = (next: CocoQuotaPopoverTab): void => {
    setInnerTab(next)
    onTabChange?.(next)
  }

  const isContextTab = currentTab === 'context' && Boolean(contextDiagnostics)
  const canShowRefresh = isContextTab ? true : usageInfo.canRefresh
  const isSpinning = isContextTab ? Boolean(contextDiagnostics?.refreshing) : refreshing

  const handleRefresh = (): void => {
    if (isContextTab) {
      void contextDiagnostics?.refreshContext()
      return
    }
    onRefresh()
  }

  return (
    <>
      <div className="coco-v2-popover-row">
        <span className="coco-v2-item-main">
          <CocoAgentIcon agent={agent} />
          <span className="coco-v2-item-title">{agent.name}</span>
        </span>
        {canShowRefresh ? (
          <button
            type="button"
            className="coco-v2-icon-btn"
            title={isContextTab ? '刷新本机上下文与离线统计' : '按需刷新本机额度'}
            aria-label={isContextTab ? '刷新本机上下文与离线统计' : '按需刷新本机额度'}
            disabled={isSpinning}
            onClick={handleRefresh}
          >
            <RefreshCw size={13} className={isSpinning ? 'coco-v2-quota-spin' : undefined} />
          </button>
        ) : null}
      </div>

      {contextDiagnostics ? (
        <div className="coco-v2-popover-tabs" role="tablist" aria-label="额度与上下文切换">
          <button
            type="button"
            role="tab"
            aria-selected={currentTab === 'quota'}
            className="coco-v2-popover-tab"
            data-active={currentTab === 'quota' ? 'true' : 'false'}
            onClick={() => handleSelectTab('quota')}
          >
            额度
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currentTab === 'context'}
            className="coco-v2-popover-tab"
            data-active={currentTab === 'context' ? 'true' : 'false'}
            onClick={() => handleSelectTab('context')}
          >
            上下文与统计
          </button>
        </div>
      ) : null}

      <div className="coco-v2-popover-scroll-body">
        {isContextTab && contextDiagnostics ? (
          <CocoContextPopoverTab agentName={agent.name} model={contextDiagnostics} />
        ) : (
          <>
            <div className="coco-v2-popover-title">{usageInfo.sourceLabel}</div>

            <div className="coco-v2-quota-summary">
              <QuotaMeterRow
                label={usageInfo.primaryLabel}
                valueText={usageInfo.primaryValue}
                remainPercent={usageInfo.primaryRemainPercent}
                resetText={usageInfo.primaryResetText}
              />
              <QuotaMeterRow
                label={usageInfo.secondaryLabel}
                valueText={usageInfo.secondaryValue}
                remainPercent={usageInfo.secondaryRemainPercent}
                resetText={usageInfo.secondaryResetText}
              />
            </div>

            {usageInfo.buckets.length > 0 ? (
              <>
                <div className="coco-v2-popover-divider" />
                <div className="coco-v2-popover-title">
                  模型池明细（{usageInfo.buckets.length}）
                </div>
                <div className="coco-v2-quota-bucket-list">
                  {usageInfo.buckets.map((bucket) => (
                    <QuotaMeterRow
                      key={bucket.name}
                      label={bucket.name}
                      valueText={bucket.remainText}
                      remainPercent={bucket.remainPercent}
                      resetText={bucket.resetText}
                    />
                  ))}
                </div>
              </>
            ) : null}
          </>
        )}
      </div>

      <div className="coco-v2-popover-divider" />
      <div className="coco-v2-popover-note">
        {isContextTab
          ? '纯本机离线只读统计，零网络探测、不自动发请求加热缓存。'
          : usageInfo.complianceNote}
      </div>
      <button type="button" className="coco-v2-popover-btn" onClick={onOpenAgentSettings}>
        <span>管理代理与 API Key</span>
        <Settings size={14} />
      </button>
    </>
  )
}
