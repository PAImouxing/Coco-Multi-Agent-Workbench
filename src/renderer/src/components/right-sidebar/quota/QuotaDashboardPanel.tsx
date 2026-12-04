import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Gauge, RefreshCw, ShieldCheck } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'
import {
  buildQuotaProviderCards,
  formatUpdatedAgo,
  getQuotaSummary,
  type QuotaDisplayMode
} from './quota-dashboard-model'
import { buildLocalUsageReport, type LocalUsageSessionLike } from './quota-local-usage-model'
import { QUOTA_TEXT_TONE_CLASS, QuotaProviderCard } from './QuotaProviderCard'
import { QuotaLocalUsageSection } from './QuotaLocalUsageSection'
import {
  clampQuotaDockHeight,
  DEFAULT_QUOTA_DOCK_HEIGHT,
  QUOTA_DOCK_COLLAPSED_STORAGE_KEY,
  QUOTA_DOCK_HEIGHT_STORAGE_KEY
} from './quota-dock-layout'

function readStoredDockHeight(): number {
  try {
    const raw = window.localStorage.getItem(QUOTA_DOCK_HEIGHT_STORAGE_KEY)
    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN
    if (Number.isFinite(parsed)) {
      return clampQuotaDockHeight(parsed, window.innerHeight || 800)
    }
  } catch {
    // Ignore storage failures in restricted contexts.
  }
  return DEFAULT_QUOTA_DOCK_HEIGHT
}

function readStoredCollapsed(): boolean {
  try {
    return window.localStorage.getItem(QUOTA_DOCK_COLLAPSED_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export default function QuotaDashboardPanel(): React.JSX.Element {
  const rateLimits = useAppStore((s) => s.rateLimits)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)
  const [displayMode, setDisplayMode] = useState<QuotaDisplayMode>('remaining')
  const [refreshing, setRefreshing] = useState(false)
  const [collapsed, setCollapsed] = useState<boolean>(readStoredCollapsed)
  const [dockHeight, setDockHeight] = useState<number>(readStoredDockHeight)
  const [resizing, setResizing] = useState(false)
  const [localSessions, setLocalSessions] = useState<LocalUsageSessionLike[]>([])
  const [localStatsLoaded, setLocalStatsLoaded] = useState(false)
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

  useEffect(() => {
    void fetchRateLimits()
    void loadLocalSessions()
  }, [fetchRateLimits, loadLocalSessions])

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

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
      // Strictly refresh only official CLI/RPC-backed providers (pass 'codex' without 'claude'; Antigravity refreshes via agy CLI).
      await Promise.all([refreshRateLimits(['codex']), loadLocalSessions()])
      setNowMs(Date.now())
    } finally {
      setRefreshing(false)
    }
  }, [loadLocalSessions, refreshRateLimits, refreshing])

  const cards = useMemo(
    () => buildQuotaProviderCards(rateLimits, displayMode, nowMs),
    [rateLimits, displayMode, nowMs]
  )
  const summary = useMemo(() => getQuotaSummary(cards), [cards])
  const localUsage = useMemo(
    () => buildLocalUsageReport(localSessions, nowMs),
    [localSessions, nowMs]
  )

  return (
    <div
      className="flex w-full min-w-0 shrink-0 flex-col overflow-hidden border-b border-border bg-sidebar"
      style={collapsed ? undefined : { height: `${dockHeight}px` }}
    >
      <div className="flex min-w-0 items-center justify-between gap-1.5 border-b border-border/60 px-2.5 py-1.5">
        <button
          type="button"
          onClick={toggleCollapsed}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left transition-colors hover:text-foreground"
          aria-expanded={!collapsed}
          title={collapsed ? '展开额度看板' : '折叠额度看板'}
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <Gauge className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate text-[12px] font-semibold text-foreground">额度看板</span>
          <span className="hidden truncate text-[10px] text-muted-foreground sm:inline">
            {summary.peakUsedPercent === null
              ? `${summary.activeCount}/${summary.totalCount}`
              : `峰值 ${summary.peakUsedPercent}%`}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {!collapsed ? (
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
            aria-label="刷新额度"
            title={`通过官方 CLI / RPC 刷新（${formatUpdatedAgo(summary.latestUpdatedAt, nowMs)}）`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border/80 bg-background/70 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3 w-3', refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      {!collapsed ? (
        <>
          <div className="scrollbar-sleek min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-2.5 py-2.5">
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

            <QuotaLocalUsageSection localUsage={localUsage} localStatsLoaded={localStatsLoaded} />

            <div className="flex min-w-0 items-start gap-1.5 rounded-lg border border-border/60 bg-muted/25 px-2 py-1.5 text-[10px] leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500/80" />
              <span className="min-w-0 break-words">
                严格遵循各厂商条款：仅通过官方 CLI、本地 RPC
                或会话回传观测额度，绝不抓取未公开接口。
              </span>
            </div>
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
