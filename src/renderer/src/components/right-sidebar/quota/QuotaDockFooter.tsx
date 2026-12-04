import React from 'react'
import { ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/class-names'

export function QuotaComplianceNotice(): React.JSX.Element {
  return (
    <div className="flex min-w-0 items-start gap-1.5 rounded-lg border border-border/60 bg-muted/25 px-2 py-1.5 text-[10px] leading-relaxed text-muted-foreground">
      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/80" />
      <span className="min-w-0 break-words">
        严格遵循各厂商条款：仅通过官方 CLI、本地 RPC 或会话回传观测额度，绝不抓取未公开接口。
      </span>
    </div>
  )
}

export function QuotaResizeHandle({
  resizing,
  onMouseDown
}: {
  resizing: boolean
  onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void
}): React.JSX.Element {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="拖动调整额度看板高度"
      title="上下拖动调整额度看板高度"
      onMouseDown={onMouseDown}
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
  )
}
