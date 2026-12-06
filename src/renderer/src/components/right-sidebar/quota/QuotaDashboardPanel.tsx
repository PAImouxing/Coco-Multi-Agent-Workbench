import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Gauge, RefreshCw } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { cn } from '@/lib/class-names'
import type {
  ContextDiagnosticsScope,
  ContextDiagnosticsSnapshot,
  ContextGuardrailKind
} from '../../../../../shared/agent-usage/rate-limits/context-diagnostics-types'
import {
  buildQuotaProviderCards,
  formatUpdatedAgo,
  getQuotaSummary,
  type QuotaDisplayMode
} from './quota-dashboard-model'
import { buildLocalUsageReport, type LocalUsageSessionLike } from './quota-local-usage-model'
import {
  buildActiveSessionContextOverview,
  resolveActiveConversationFromTab
} from './context-diagnostics-model'
import { normalizeMultiModelTeamWorkspace } from '../../../../../shared/orchestration/multi-model-team-groups'
import { QUOTA_TEXT_TONE_CLASS, QuotaProviderCard } from './QuotaProviderCard'
import { ContextPressureBadge, QuotaLocalUsageSection } from './QuotaLocalUsageSection'
import { QuotaComplianceNotice, QuotaResizeHandle } from './QuotaDockFooter'
import { buildTeamGroupTokenUsageRows, evaluateContextPressure } from './quota-team-group-model'
import { ContextDiagnosticsView } from './ContextDiagnosticsView'
import { QuotaDockMiniToggle } from './QuotaDockMiniToggle'
import {
  clampQuotaDockHeight,
  QUOTA_DOCK_COLLAPSED_STORAGE_KEY,
  QUOTA_DOCK_HEIGHT_STORAGE_KEY,
  readStoredCollapsed,
  readStoredDockHeight
} from './quota-dock-layout'

export default function QuotaDashboardPanel(): React.JSX.Element {
  const rateLimits = useAppStore((s) => s.rateLimits)
  const settings = useAppStore((s) => s.settings)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)
  const frontTab = useAppStore(selectFrontTab)
  const [displayMode, setDisplayMode] = useState<QuotaDisplayMode>('remaining')
  const [activeSection, setActiveSection] = useState<'quota' | 'context'>('quota')
  const [contextScope, setContextScope] = useState<ContextDiagnosticsScope>('current')
  const [refreshing, setRefreshing] = useState(false)
  const [collapsed, setCollapsed] = useState<boolean>(readStoredCollapsed)
  const [dockHeight, setDockHeight] = useState<number>(readStoredDockHeight)
  const [resizing, setResizing] = useState(false)
  const [localSessions, setLocalSessions] = useState<LocalUsageSessionLike[]>([])
  const [localStatsLoaded, setLocalStatsLoaded] = useState(false)
  const [contextDiagnostics, setContextDiagnostics] = useState<ContextDiagnosticsSnapshot | null>(
    null
  )
  const [togglingGuardrail, setTogglingGuardrail] = useState<ContextGuardrailKind | null>(null)
  const [guardrailError, setGuardrailError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const dragCleanupRef = useRef<(() => void) | null>(null)

  const loadLocalSessions = useCallback(async () => {
    try {
      const result = await window.api.aiVault.listSessions()
      setLocalSessions(result?.sessions ?? [])
    } catch {
      // Keep existing local snapshot on transient scan errors.
    } finally {
      setLocalStatsLoaded(true)
    }
  }, [])

  const activeConversation = useMemo(() => resolveActiveConversationFromTab(frontTab), [frontTab])

  const loadContextDiagnostics = useCallback(async () => {
    try {
      const snap = await window.api.rateLimits.getContextDiagnostics?.({
        scope: contextScope,
        sessionIds: [...activeConversation.sessionIds]
      })
      if (snap) {
        setContextDiagnostics(snap)
      }
    } catch {
      // Ignore optional local diagnostics errors.
    }
  }, [activeConversation.sessionIds, contextScope])

  const handleToggleGuardrail = useCallback(
    async (guardrail: ContextGuardrailKind, nextEnabled: boolean) => {
      if (togglingGuardrail || !window.api.rateLimits.toggleContextGuardrail) {
        return
      }
      setTogglingGuardrail(guardrail)
      setGuardrailError(null)
      try {
        const result = await window.api.rateLimits.toggleContextGuardrail({
          guardrail,
          enabled: nextEnabled,
          scope: contextScope,
          sessionId: activeConversation.sessionIds[0] ?? null
        })
        if (!result.ok) {
          setGuardrailError(result.error ?? '护栏切换失败。')
        }
        await loadContextDiagnostics()
      } catch (err) {
        setGuardrailError(err instanceof Error ? err.message : '护栏切换失败。')
      } finally {
        setTogglingGuardrail(null)
      }
    },
    [activeConversation.sessionIds, contextScope, loadContextDiagnostics, togglingGuardrail]
  )

  useEffect(() => {
    void fetchRateLimits()
    void loadLocalSessions()
    void loadContextDiagnostics()
  }, [fetchRateLimits, loadContextDiagnostics, loadLocalSessions])

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (collapsed) {
      return
    }
    const refreshLiveStats = (): void => {
      if (document.visibilityState !== 'visible') {
        return
      }
      void loadLocalSessions()
      void loadContextDiagnostics()
    }
    const pollTimer = window.setInterval(refreshLiveStats, 45_000)
    window.addEventListener('focus', refreshLiveStats)
    document.addEventListener('visibilitychange', refreshLiveStats)
    return () => {
      window.clearInterval(pollTimer)
      window.removeEventListener('focus', refreshLiveStats)
      document.removeEventListener('visibilitychange', refreshLiveStats)
    }
  }, [collapsed, loadContextDiagnostics, loadLocalSessions])

  useEffect(() => {
    const onResize = (): void => {
      setDockHeight((prev) => clampQuotaDockHeight(prev, window.innerHeight || 800))
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      dragCleanupRef.current?.()
    }
  }, [])

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(QUOTA_DOCK_COLLAPSED_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // Ignore storage failures.
      }
      return next
    })
  }, [])

  const startHeightResize = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault()
      const startY = event.clientY
      const startHeight = dockHeight
      let latestHeight = startHeight
      setResizing(true)

      const onMouseMove = (moveEvent: MouseEvent): void => {
        latestHeight = clampQuotaDockHeight(
          startHeight + (moveEvent.clientY - startY),
          window.innerHeight || 800
        )
        setDockHeight(latestHeight)
      }

      const cleanup = (): void => {
        window.removeEventListener('mousemove', onMouseMove)
        window.removeEventListener('mouseup', onMouseUp)
        dragCleanupRef.current = null
        setResizing(false)
      }

      const onMouseUp = (): void => {
        cleanup()
        try {
          window.localStorage.setItem(QUOTA_DOCK_HEIGHT_STORAGE_KEY, String(latestHeight))
        } catch {
          // Ignore storage failures.
        }
      }

      dragCleanupRef.current = cleanup
      window.addEventListener('mousemove', onMouseMove)
      window.addEventListener('mouseup', onMouseUp)
    },
    [dockHeight]
  )

  const handleRefresh = useCallback(async () => {
    if (refreshing) {
      return
    }
    setRefreshing(true)
    try {
      await Promise.all([
        refreshRateLimits(['codex']),
        loadLocalSessions(),
        loadContextDiagnostics()
      ])
      setNowMs(Date.now())
    } finally {
      setRefreshing(false)
    }
  }, [loadContextDiagnostics, loadLocalSessions, refreshRateLimits, refreshing])

  const cards = useMemo(
    () => buildQuotaProviderCards(rateLimits, displayMode, nowMs),
    [rateLimits, displayMode, nowMs]
  )
  const summary = useMemo(() => getQuotaSummary(cards), [cards])
  const localUsage = useMemo(
    () => buildLocalUsageReport(localSessions, nowMs),
    [localSessions, nowMs]
  )
  const contextOverview = useMemo(
    () =>
      buildActiveSessionContextOverview(localSessions, nowMs, {
        scope: contextScope,
        activeConversation
      }),
    [activeConversation, contextScope, localSessions, nowMs]
  )
  const teamGroupUsage = useMemo(() => {
    const ws = normalizeMultiModelTeamWorkspace(
      settings?.multiModelTeamWorkspace,
      settings?.multiModelTeamPreset
    )
    return buildTeamGroupTokenUsageRows(localSessions, ws.groups)
  }, [localSessions, settings?.multiModelTeamPreset, settings?.multiModelTeamWorkspace])
  const contextPressure = useMemo(
    () =>
      evaluateContextPressure(
        contextOverview.hasSession && contextOverview.tokensReported
          ? contextOverview.usagePercent / 100
          : null
      ),
    [contextOverview.hasSession, contextOverview.tokensReported, contextOverview.usagePercent]
  )

  return (
    <div
      className="flex w-full min-w-0 shrink-0 flex-col overflow-hidden border-b border-border bg-sidebar"
      style={collapsed ? undefined : { height: `${dockHeight}px` }}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1.5 gap-y-1.5 border-b border-border/60 px-2.5 py-1.5">
        <div className="flex min-w-0 max-w-full items-center gap-1">
          <button
            type="button"
            onClick={toggleCollapsed}
            className="inline-flex shrink-0 items-center justify-center rounded p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-expanded={!collapsed}
            title={collapsed ? '展开顶部看板' : '折叠顶部看板'}
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
          <div className="coco-ios-segmented inline-flex min-w-0 max-w-full overflow-hidden p-0.5 text-[11px]">
            <button
              type="button"
              data-active={activeSection === 'quota' ? 'true' : 'false'}
              onClick={() => {
                setActiveSection('quota')
                if (collapsed) {
                  toggleCollapsed()
                }
              }}
              className={cn(
                'coco-ios-segmented-item inline-flex min-w-0 items-center gap-1 px-2 py-0.5 font-medium whitespace-nowrap',
                activeSection === 'quota'
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Gauge className="h-3 w-3 shrink-0" />
              <span className="truncate">额度看板</span>
            </button>
            <button
              type="button"
              data-active={activeSection === 'context' ? 'true' : 'false'}
              onClick={() => {
                setActiveSection('context')
                if (collapsed) {
                  toggleCollapsed()
                }
              }}
              className={cn(
                'coco-ios-segmented-item inline-flex min-w-0 items-center gap-1 px-2 py-0.5 font-medium whitespace-nowrap',
                activeSection === 'context'
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <span className="truncate">上下文</span>
            </button>
          </div>
          <ContextPressureBadge
            pressure={contextPressure}
            onOpenContext={() => {
              setActiveSection('context')
              if (collapsed) {
                toggleCollapsed()
              }
            }}
          />
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          {!collapsed && activeSection === 'quota' ? (
            <QuotaDockMiniToggle
              value={displayMode}
              onChange={setDisplayMode}
              options={[
                { value: 'remaining', label: '剩余' },
                { value: 'used', label: '已用' }
              ]}
            />
          ) : null}
          {!collapsed && activeSection === 'context' ? (
            <QuotaDockMiniToggle
              value={contextScope}
              onChange={setContextScope}
              options={[
                { value: 'current', label: '当前', title: '仅查看当前激活对话' },
                { value: 'global', label: '全局', title: '查看本机全局累计与后台安检' }
              ]}
            />
          ) : null}

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            aria-label="刷新看板"
            title={`刷新额度与上下文诊断（${formatUpdatedAgo(summary.latestUpdatedAt, nowMs)}）`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border/80 bg-background/70 text-muted-foreground transition-all hover:bg-accent hover:text-foreground active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3 w-3', refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      {!collapsed ? (
        <>
          <div className="scrollbar-sleek coco-progressive-scroll min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-2.5 py-2.5">
            {activeSection === 'context' ? (
              <ContextDiagnosticsView
                scope={contextScope}
                overview={contextOverview}
                snapshot={contextDiagnostics}
                togglingGuardrail={togglingGuardrail}
                guardrailError={guardrailError}
                onToggleGuardrail={(guardrail, nextEnabled) => {
                  void handleToggleGuardrail(guardrail, nextEnabled)
                }}
              />
            ) : (
              <>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(104px,1fr))] gap-1.5">
                  <div className="coco-quota-stat-tile min-w-0 rounded-2xl px-3 py-2">
                    <div className="truncate text-[10px] font-medium tracking-wide text-muted-foreground">
                      在线代理
                    </div>
                    <div className="mt-0.5 truncate text-[14px] font-semibold tabular-nums text-foreground">
                      {summary.activeCount} / {summary.totalCount}
                    </div>
                  </div>
                  <div className="coco-quota-stat-tile min-w-0 rounded-2xl px-3 py-2">
                    <div className="truncate text-[10px] font-medium tracking-wide text-muted-foreground">
                      最高占用
                    </div>
                    <div
                      className={cn(
                        'mt-0.5 truncate text-[14px] font-semibold tabular-nums',
                        summary.peakUsedPercent === null
                          ? 'text-muted-foreground'
                          : QUOTA_TEXT_TONE_CLASS[summary.peakTone]
                      )}
                    >
                      {summary.peakUsedPercent === null ? '—' : `${summary.peakUsedPercent}%`}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2">
                  {cards.map((card) => (
                    <QuotaProviderCard key={card.id} card={card} displayMode={displayMode} />
                  ))}
                </div>

                <QuotaLocalUsageSection
                  localUsage={localUsage}
                  localStatsLoaded={localStatsLoaded}
                  teamGroupUsage={teamGroupUsage}
                />

                <QuotaComplianceNotice />
              </>
            )}
          </div>

          <QuotaResizeHandle resizing={resizing} onMouseDown={startHeightResize} />
        </>
      ) : null}
    </div>
  )
}
