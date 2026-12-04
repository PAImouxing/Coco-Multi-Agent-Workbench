import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, ExternalLink, Gauge, RefreshCw, ShieldCheck } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import {
  buildQuotaProviderCards,
  formatUpdatedAgo,
  getQuotaSummary,
  type QuotaCardStatus,
  type QuotaDisplayMode,
  type QuotaProviderCardModel,
  type QuotaTone
} from './quota-dashboard-model'
import {
  buildLocalUsageReport,
  formatCompactTokens,
  type LocalUsageSessionLike
} from './quota-local-usage-model'

const BAR_TONE_CLASS: Record<QuotaTone, string> = {
  healthy: 'bg-emerald-500/85',
  warning: 'bg-amber-500/90',
  critical: 'bg-rose-500/90'
}

const TEXT_TONE_CLASS: Record<QuotaTone, string> = {
  healthy: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  critical: 'text-rose-600 dark:text-rose-400'
}

const STATUS_BADGE_CLASS: Record<QuotaCardStatus, string> = {
  ok: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  fetching: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
  passive: 'bg-muted text-muted-foreground border-border/80',
  unavailable: 'bg-muted text-muted-foreground border-border/80',
  error: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25'
}

function QuotaProviderCard({
  card,
  displayMode
}: {
  card: QuotaProviderCardModel
  displayMode: QuotaDisplayMode
}): React.JSX.Element {
  return (
    <section className="rounded-lg border border-border/80 bg-card/60 p-3 transition-colors hover:border-border">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-foreground">{card.name}</span>
            {card.planType ? (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                {card.planType}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 text-[10px] text-muted-foreground">{card.sourceBadge}</div>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium',
            STATUS_BADGE_CLASS[card.status]
          )}
        >
          {card.statusLabel}
        </span>
      </div>

      {card.meters.length > 0 ? (
        <div className="mt-3 space-y-2.5">
          {card.meters.map((meter) => (
            <div key={meter.id} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-medium text-foreground/90" title={meter.label}>
                  {meter.label}
                </span>
                <span
                  className={cn('shrink-0 font-semibold tabular-nums', TEXT_TONE_CLASS[meter.tone])}
                >
                  {displayMode === 'used'
                    ? `已用 ${meter.displayPercent}%`
                    : `剩余 ${meter.displayPercent}%`}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/80">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-300',
                    BAR_TONE_CLASS[meter.tone]
                  )}
                  style={{ width: `${meter.displayPercent}%` }}
                />
              </div>
              {meter.resetLabel ? (
                <div className="text-right text-[10px] text-muted-foreground">
                  {meter.resetLabel}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : card.hintText ? (
        <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">{card.hintText}</p>
      ) : null}

      {card.extraUsageLabel ? (
        <div className="mt-2.5 rounded-md bg-muted/50 px-2 py-1.5 text-[11px] text-muted-foreground">
          {card.extraUsageLabel}
        </div>
      ) : null}

      {card.officialUsageUrl && card.officialUsageLabel ? (
        <div className="mt-2.5 border-t border-border/60 pt-2">
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary/90 transition-colors hover:text-primary hover:underline"
            onClick={() => {
              if (card.officialUsageUrl) {
                void openAppHttpLink(card.officialUsageUrl)
              }
            }}
          >
            <span>{card.officialUsageLabel}</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>
      ) : null}
    </section>
  )
}

export default function QuotaDashboardPanel(): React.JSX.Element {
  const rateLimits = useAppStore((s) => s.rateLimits)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)
  const [displayMode, setDisplayMode] = useState<QuotaDisplayMode>('remaining')
  const [refreshing, setRefreshing] = useState(false)
  const [localSessions, setLocalSessions] = useState<LocalUsageSessionLike[]>([])
  const [localStatsLoaded, setLocalStatsLoaded] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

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
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-transparent">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Gauge className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <h2 className="truncate text-[13px] font-semibold text-foreground">额度看板</h2>
          </div>
          <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
            {formatUpdatedAgo(summary.latestUpdatedAt, nowMs)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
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

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            aria-label="刷新额度"
            title="通过本机官方 CLI / RPC 刷新额度"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border/80 bg-background/70 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3 w-3', refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      <div className="scrollbar-sleek flex-1 space-y-3 overflow-y-auto px-3 py-3">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2">
            <div className="text-[10px] text-muted-foreground">在线代理</div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
              {summary.activeCount} / {summary.totalCount}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2">
            <div className="text-[10px] text-muted-foreground">最高占用</div>
            <div
              className={cn(
                'mt-0.5 text-sm font-semibold tabular-nums',
                summary.peakUsedPercent === null
                  ? 'text-muted-foreground'
                  : TEXT_TONE_CLASS[summary.peakTone]
              )}
            >
              {summary.peakUsedPercent === null ? '—' : `${summary.peakUsedPercent}%`}
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {cards.map((card) => (
            <QuotaProviderCard key={card.id} card={card} displayMode={displayMode} />
          ))}
        </div>

        <section className="rounded-lg border border-border/80 bg-card/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-[12px] font-semibold text-foreground">本机消耗趋势</span>
            </div>
            <span className="text-[10px] text-muted-foreground">离线日志 · 近 7 天</span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <div className="rounded-md bg-muted/40 px-2 py-1.5">
              <div className="text-[10px] text-muted-foreground">今日 Token</div>
              <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-foreground">
                {formatCompactTokens(localUsage.todayTokens)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {localUsage.todaySessions} 个会话
              </div>
            </div>
            <div className="rounded-md bg-muted/40 px-2 py-1.5">
              <div className="text-[10px] text-muted-foreground">7 日累计</div>
              <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-foreground">
                {formatCompactTokens(localUsage.sevenDayTokens)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {localUsage.sevenDaySessions} 个会话
              </div>
            </div>
          </div>

          <div className="mt-3">
            <div className="flex h-16 items-end gap-1.5 px-0.5">
              {localUsage.dailyBars.map((bar) => (
                <div
                  key={bar.dateKey}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  title={`${bar.dateKey}：${formatCompactTokens(bar.tokens)} tokens · ${bar.sessions} 会话`}
                >
                  <div className="flex w-full flex-1 items-end">
                    <div
                      className={cn(
                        'w-full rounded-t-sm transition-[height] duration-300',
                        bar.heightPercent === 0
                          ? 'h-0.5 bg-muted/70'
                          : bar.isToday
                            ? 'bg-primary/85'
                            : 'bg-primary/40 hover:bg-primary/65'
                      )}
                      style={
                        bar.heightPercent > 0 ? { height: `${bar.heightPercent}%` } : undefined
                      }
                    />
                  </div>
                  <span
                    className={cn(
                      'text-[9px] tabular-nums',
                      bar.isToday ? 'font-semibold text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {bar.shortLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {localUsage.topModels.length > 0 ? (
            <div className="mt-3 space-y-1.5 border-t border-border/60 pt-2.5">
              <div className="text-[10px] font-medium text-muted-foreground">
                按模型分布（Top 5）
              </div>
              {localUsage.topModels.map((row) => (
                <div key={row.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className="truncate text-foreground/90"
                      title={`${row.agent} · ${row.label}`}
                    >
                      {row.label}
                    </span>
                    <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                      {row.tokens > 0 ? formatCompactTokens(row.tokens) : `${row.sessions} 会话`}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-muted/80">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{ width: `${row.sharePercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : localStatsLoaded ? (
            <p className="mt-2.5 text-[11px] text-muted-foreground">暂无本机会话消耗记录。</p>
          ) : null}
        </section>

        <div className="flex items-start gap-1.5 rounded-lg border border-border/60 bg-muted/25 px-2.5 py-2 text-[10px] leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500/80" />
          <span>
            严格遵循各厂商条款：仅通过官方 CLI、本地 RPC
            或会话回传观测额度，绝不伪造客户端身份抓取未公开接口。
          </span>
        </div>
      </div>
    </div>
  )
}
