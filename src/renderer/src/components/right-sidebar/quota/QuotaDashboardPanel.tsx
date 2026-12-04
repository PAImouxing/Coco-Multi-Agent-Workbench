import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Gauge, RefreshCw, ShieldCheck } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'
import type { ContextDiagnosticsSnapshot } from '../../../../../shared/agent-usage/rate-limits/context-diagnostics-types'
import {
  buildQuotaProviderCards,
  formatUpdatedAgo,
  getQuotaSummary,
  type QuotaDisplayMode
} from './quota-dashboard-model'
import { buildLocalUsageReport, type LocalUsageSessionLike } from './quota-local-usage-model'
import { buildActiveSessionContextOverview } from './context-diagnostics-model'
import { QUOTA_TEXT_TONE_CLASS, QuotaProviderCard } from './QuotaProviderCard'
import { QuotaLocalUsageSection } from './QuotaLocalUsageSection'
import { ContextDiagnosticsView } from './ContextDiagnosticsView'
import {
  clampQuotaDockHeight,
  QUOTA_DOCK_COLLAPSED_STORAGE_KEY,
  QUOTA_DOCK_HEIGHT_STORAGE_KEY,
  readStoredCollapsed,
  readStoredDockHeight
} from './quota-dock-layout'

export default function QuotaDashboardPanel(): React.JSX.Element {
  const rateLimits = useAppStore((s) => s.rateLimits)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)
  const [displayMode, setDisplayMode] = useState<QuotaDisplayMode>('remaining')
  const [activeSection, setActiveSection] = useState<'quota' | 'context'>('quota')
  const [refreshing, setRefreshing] = useState(false)
  const [collapsed, setCollapsed] = useState<boolean>(readStoredCollapsed)
  const [dockHeight, setDockHeight] = useState<number>(readStoredDockHeight)
  const [resizing, setResizing] = useState(false)
  const [localSessions, setLocalSessions] = useState<LocalUsageSessionLike[]>([])
  const [localStatsLoaded, setLocalStatsLoaded] = useState(false)
  const [contextDiagnostics, setContextDiagnostics] = useState<ContextDiagnosticsSnapshot | null>(
    null
  )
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

  const loadContextDiagnostics = useCallback(async () => {
    try {
      const snap = await window.api.rateLimits.getContextDiagnostics?.()
      if (snap) {
        setContextDiagnostics(snap)
      }
    } catch {
      // Ignore optional local diagnostics errors.
    }
  }, [])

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
    () => buildActiveSessionContextOverview(localSessions, nowMs),
    [localSessions, nowMs]
  )

  return (
    <div
      className="flex w-full min-w-0 shrink-0 flex-col overflow-hidden border-b border-border bg-sidebar"
      style={collapsed ? undefined : { height: `${dockHeight}px` }}
    >
      <div className="flex min-w-0 items-center justify-between gap-1.5 border-b border-border/60 px-2.5 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1">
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
          <div className="inline-flex min-w-0 rounded-md border border-border/70 bg-muted/35 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setActiveSection('quota')
                if (collapsed) {
                  toggleCollapsed()
                }
              }}
              className={cn(
                'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors',
                activeSection === 'quota'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Gauge className="h-3 w-3 shrink-0" />
              <span className="truncate">额度看板</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSection('context')
                if (collapsed) {
                  toggleCollapsed()
                }
              }}
              className={cn(
                'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors',
                activeSection === 'context'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <span className="truncate">上下文</span>
            </button>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!collapsed && activeSection === 'quota' ? (
            <div className="inline-flex rounded-md border border-border/80 bg-muted/40 p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setDisplayMode('remaining')}
                className={cn(
                  'rounded px-1.5 py-0.5 font-medium transition-colors',
                  displayMode === 'remaining'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                剩余
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('used')}
                className={cn(
                  'rounded px-1.5 py-0.5 font-medium transition-colors',
                  displayMode === 'used'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                已用
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            aria-label="刷新看板"
            title={`刷新额度与上下文诊断（${formatUpdatedAgo(summary.latestUpdatedAt, nowMs)}）`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border/80 bg-background/70 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3 w-3', refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      {!collapsed ? (
        <>
          <div className="scrollbar-sleek min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-2.5 py-2.5">
            {activeSection === 'context' ? (
              <ContextDiagnosticsView overview={contextOverview} snapshot={contextDiagnostics} />
            ) : (
              <>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(104px,1fr))] gap-1.5">
                  <div className="min-w-0 rounded-lg border border-border/70 bg-muted/30 px-2 py-1.5">
                    <div className="truncate text-[10px] text-muted-foreground">在线代理</div>
                    <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-foreground">
                      {summary.activeCount} / {summary.totalCount}
                    </div>
                  </div>
                  <div className="min-w-0 rounded-lg border border-border/70 bg-muted/30 px-2 py-1.5">
                    <div className="truncate text-[10px] text-muted-foreground">最高占用</div>
                    <div
                      className={cn(
                        'mt-0.5 truncate text-[13px] font-semibold tabular-nums',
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
                />

                <div className="flex min-w-0 items-start gap-1.5 rounded-lg border border-border/60 bg-muted/25 px-2 py-1.5 text-[10px] leading-relaxed text-muted-foreground">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500/80" />
                  <span className="min-w-0 break-words">
                    严格遵循各厂商条款：仅通过官方 CLI、本地 RPC
                    或会话回传观测额度，绝不抓取未公开接口。
                  </span>
                </div>
              </>
            )}
          </div>

          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="拖动调整额度看板高度"
            title="上下拖动调整额度看板高度"
            onMouseDown={startHeightResize}
            className={cn(
              'group relative h-1.5 w-full shrink-0 cursor-row-resize select-none transition-colors hover:bg-primary/20',
              resizing && 'bg-primary/30'
            )}
          >
            <div
              className={cn(
                'mx-auto mt-[2px] h-0.5 w-8 rounded-full bg-border transition-colors group-hover:bg-primary/70',
                resizing && 'bg-primary'
              )}
            />
          </div>
        </>
      ) : null}
    </div>
  )
}
