import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import type {
  CocoHealthCheckItem,
  CocoHealthFixAction,
  CocoHealthStatus
} from '../../../../shared/health-center/coco-health-types'
import { Button } from '@/components/ui/button'

type HealthCheckGroupCardProps = {
  title: string
  description: string
  items: readonly CocoHealthCheckItem[]
  busy: boolean
  onRunFix: (action: CocoHealthFixAction) => void
}

function StatusIcon({ status }: { status: CocoHealthStatus }): React.JSX.Element {
  if (status === 'pass') {
    return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
  }
  if (status === 'warn') {
    return <AlertTriangle className="mt-0.5 size-4 shrink-0 text-foreground" />
  }
  return <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
}

function StatusBadge({ status }: { status: CocoHealthStatus }): React.JSX.Element {
  const cls =
    status === 'pass'
      ? 'bg-primary/15 text-primary'
      : status === 'warn'
        ? 'bg-secondary text-secondary-foreground'
        : 'bg-destructive/15 text-destructive'
  const label = status === 'pass' ? '正常' : status === 'warn' ? '告警' : '失败'
  return <span className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium ${cls}`}>{label}</span>
}

export function HealthCheckGroupCard({
  title,
  description,
  items,
  busy,
  onRunFix
}: HealthCheckGroupCardProps): React.JSX.Element | null {
  if (items.length === 0) {
    return null
  }

  return (
    <section className="rounded-lg border border-border/60 bg-card p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <span className="text-[11px] tabular-nums text-muted-foreground">{items.length} 项</span>
      </div>

      <div className="space-y-2.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-start justify-between gap-3 rounded-md border border-border/50 bg-muted/20 px-3 py-2.5"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <StatusIcon status={item.status} />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-foreground">{item.title}</span>
                  <StatusBadge status={item.status} />
                </div>
                <p className="break-words text-xs text-muted-foreground">{item.summary}</p>
                {item.remediation ? (
                  <p className="break-words text-[11px] text-foreground/80">
                    建议：{item.remediation}
                  </p>
                ) : null}
              </div>
            </div>
            {item.fixAction ? (
              <Button
                type="button"
                variant={item.status === 'fail' ? 'default' : 'outline'}
                size="xs"
                disabled={busy}
                onClick={() => onRunFix(item.fixAction!)}
                className="shrink-0"
              >
                {item.fixAction.label}
              </Button>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  )
}
