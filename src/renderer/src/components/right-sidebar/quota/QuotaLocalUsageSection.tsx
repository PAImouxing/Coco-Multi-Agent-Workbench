import React from 'react'
import { BarChart3 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/class-names'
import { formatCompactTokens, type LocalUsageReport } from './quota-local-usage-model'
import type { ContextPressureEvaluation, TeamGroupTokenUsageRow } from './quota-team-group-model'

export function ContextPressureBadge({
  pressure,
  onOpenContext
}: {
  pressure: ContextPressureEvaluation
  onOpenContext: () => void
}): React.JSX.Element | null {
  if (pressure.level === 'normal') {
    return null
  }
  const cls =
    pressure.level === 'critical'
      ? 'bg-destructive/15 text-destructive hover:bg-destructive/25'
      : 'bg-primary/15 text-primary hover:bg-primary/25'
  return (
    <button
      type="button"
      title={`${pressure.hint}（点击复制 /compact 并查看详情）`}
      onClick={(e) => {
        e.stopPropagation()
        void navigator.clipboard.writeText('/compact')
        toast.info(`已复制 /compact（${pressure.hint}）`)
        onOpenContext()
      }}
      className={`ml-0.5 rounded px-1 py-0.25 text-[9.5px] font-semibold tabular-nums transition-colors ${cls}`}
    >
      {pressure.label}
    </button>
  )
}

const EMPTY_TEAM_GROUP_USAGE: readonly TeamGroupTokenUsageRow[] = []

export function QuotaLocalUsageSection({
  localUsage,
  localStatsLoaded,
  teamGroupUsage = EMPTY_TEAM_GROUP_USAGE
}: {
  localUsage: LocalUsageReport
  localStatsLoaded: boolean
  teamGroupUsage?: readonly TeamGroupTokenUsageRow[]
}): React.JSX.Element {
  return (
    <section className="min-w-0 rounded-lg border border-border/80 bg-card/60 p-2.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <BarChart3 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate text-[11.5px] font-semibold text-foreground">本机消耗趋势</span>
        </div>
        <span className="shrink-0 text-[9.5px] text-muted-foreground">离线日志 · 近 7 天</span>
      </div>

      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(100px,1fr))] gap-1.5">
        <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
          <div className="truncate text-[10px] text-muted-foreground">今日 Token</div>
          <div className="mt-0.5 truncate text-[12.5px] font-semibold tabular-nums text-foreground">
            {formatCompactTokens(localUsage.todayTokens)}
          </div>
          <div className="truncate text-[9.5px] text-muted-foreground">
            {localUsage.todaySessions} 个会话
          </div>
        </div>
        <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
          <div className="truncate text-[10px] text-muted-foreground">7 日累计</div>
          <div className="mt-0.5 truncate text-[12.5px] font-semibold tabular-nums text-foreground">
            {formatCompactTokens(localUsage.sevenDayTokens)}
          </div>
          <div className="truncate text-[9.5px] text-muted-foreground">
            {localUsage.sevenDaySessions} 个会话
          </div>
        </div>
      </div>

      <div className="mt-2.5">
        <div className="flex h-12 w-full min-w-0 items-end gap-1 px-0.5">
          {localUsage.dailyBars.map((bar) => (
            <div
              key={bar.dateKey}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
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
                  style={bar.heightPercent > 0 ? { height: `${bar.heightPercent}%` } : undefined}
                />
              </div>
              <span
                className={cn(
                  'max-w-full truncate text-[9px] tabular-nums',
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
        <div className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2">
          <div className="truncate text-[10px] font-medium text-muted-foreground">
            按模型分布（Top 5）
          </div>
          {localUsage.topModels.map((row) => (
            <div key={row.id} className="min-w-0 space-y-1">
              <div className="flex min-w-0 items-center justify-between gap-2 text-[10.5px]">
                <span
                  className="min-w-0 flex-1 truncate text-foreground/90"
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
        <p className="mt-2 text-[10.5px] text-muted-foreground">暂无本机会话消耗记录。</p>
      ) : null}

      {teamGroupUsage.length > 0 ? (
        <div className="mt-3 space-y-1.5 border-t border-border/50 pt-2.5">
          <div className="truncate text-[10px] font-medium text-muted-foreground">
            按协同群组 / 项目分布
          </div>
          {teamGroupUsage.slice(0, 5).map((row) => (
            <div key={row.groupId} className="min-w-0 space-y-1">
              <div className="flex min-w-0 items-center justify-between gap-2 text-[10.5px]">
                <span className="min-w-0 flex-1 truncate text-foreground/90" title={row.groupName}>
                  {row.groupName}
                </span>
                <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                  {row.tokens > 0 ? formatCompactTokens(row.tokens) : `${row.sessions} 会话`}
                  {row.topAgents[0] ? ` · ${row.topAgents[0].agent}` : ''}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-muted/80">
                <div
                  className="h-full rounded-full bg-primary/60"
                  style={{ width: `${row.sharePercent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  )
}
