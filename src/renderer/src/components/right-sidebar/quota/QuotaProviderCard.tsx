import React from 'react'
import { ExternalLink } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import type {
  QuotaCardStatus,
  QuotaDisplayMode,
  QuotaProviderCardModel,
  QuotaTone
} from './quota-dashboard-model'

export const QUOTA_BAR_TONE_CLASS: Record<QuotaTone, string> = {
  healthy: 'bg-emerald-500/85',
  warning: 'bg-amber-500/90',
  critical: 'bg-rose-500/90'
}

export const QUOTA_TEXT_TONE_CLASS: Record<QuotaTone, string> = {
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

export function QuotaProviderCard({
  card,
  displayMode
}: {
  card: QuotaProviderCardModel
  displayMode: QuotaDisplayMode
}): React.JSX.Element {
  return (
    <section className="min-w-0 rounded-lg border border-border/80 bg-card/60 p-2.5 transition-colors hover:border-border">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="truncate text-[12px] font-semibold text-foreground">{card.name}</span>
            {card.planType ? (
              <span className="max-w-full truncate rounded bg-muted px-1 py-0.5 text-[9px] font-medium uppercase text-muted-foreground">
                {card.planType}
              </span>
            ) : null}
          </div>
          <div
            className="mt-0.5 truncate text-[10px] text-muted-foreground"
            title={card.sourceBadge}
          >
            {card.sourceBadge}
          </div>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-medium',
            STATUS_BADGE_CLASS[card.status]
          )}
        >
          {card.statusLabel}
        </span>
      </div>

      {card.meters.length > 0 ? (
        <div className="mt-2 space-y-2">
          {card.meters.map((meter) => (
            <div key={meter.id} className="min-w-0 space-y-1">
              <div className="flex min-w-0 items-center justify-between gap-1.5 text-[11px]">
                <span
                  className="min-w-0 truncate font-medium text-foreground/90"
                  title={meter.label}
                >
                  {meter.label}
                </span>
                <span
                  className={cn(
                    'shrink-0 font-semibold tabular-nums',
                    QUOTA_TEXT_TONE_CLASS[meter.tone]
                  )}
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
                    QUOTA_BAR_TONE_CLASS[meter.tone]
                  )}
                  style={{ width: `${meter.displayPercent}%` }}
                />
              </div>
              {meter.resetLabel ? (
                <div className="truncate text-right text-[10px] text-muted-foreground">
                  {meter.resetLabel}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : card.hintText ? (
        <p className="mt-2 break-words text-[10.5px] leading-relaxed text-muted-foreground">
          {card.hintText}
        </p>
      ) : null}

      {card.extraUsageLabel ? (
        <div className="mt-2 break-words rounded-md bg-muted/50 px-2 py-1 text-[10.5px] text-muted-foreground">
          {card.extraUsageLabel}
        </div>
      ) : null}

      {card.officialUsageUrl && card.officialUsageLabel ? (
        <div className="mt-2 border-t border-border/60 pt-1.5">
          <button
            type="button"
            className="inline-flex max-w-full items-center gap-1 text-[10.5px] font-medium text-primary/90 transition-colors hover:text-primary hover:underline"
            onClick={() => {
              if (card.officialUsageUrl) {
                void openAppHttpLink(card.officialUsageUrl)
              }
            }}
          >
            <span className="truncate">{card.officialUsageLabel}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </button>
        </div>
      ) : null}
    </section>
  )
}
