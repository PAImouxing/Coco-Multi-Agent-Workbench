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
    <div className="coco-ios-segmented inline-flex p-0.5 text-[10px]">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          title={opt.title}
          data-active={value === opt.value ? 'true' : 'false'}
          onClick={() => onChange(opt.value)}
          className={cn(
            'coco-ios-segmented-item px-2 py-0.5 font-medium whitespace-nowrap',
            value === opt.value ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}
