import React from 'react'
import { cn } from '@/lib/class-names'

export function QuotaDockMiniToggle<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: readonly { value: T; label: string; title?: string }[]
  onChange: (next: T) => void
}): React.JSX.Element {
  return (
    <div className="inline-flex rounded-md border border-border/80 bg-muted/40 p-0.5 text-[10px]">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          title={opt.title}
          onClick={() => onChange(opt.value)}
          className={cn(
            'rounded px-1.5 py-0.5 font-medium whitespace-nowrap transition-colors',
            value === opt.value
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}
