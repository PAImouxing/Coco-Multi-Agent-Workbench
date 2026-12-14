import React from 'react'
import { Layers, Sparkles } from 'lucide-react'
import { useCocoWorkspaceModeStore } from '@/store/coco-workspace-mode'
import { cn } from '@/lib/class-names'

export function CocoWorkspaceModeSwitch(): React.JSX.Element {
  const mode = useCocoWorkspaceModeStore((s) => s.mode)
  const setMode = useCocoWorkspaceModeStore((s) => s.setMode)

  return (
    <div className="border-b border-worktree-sidebar-divider px-3 py-2">
      <div
        role="radiogroup"
        aria-label="界面复杂度模式"
        className="grid grid-cols-2 gap-1 rounded-md bg-muted/60 p-0.5 text-xs"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'simple'}
          onClick={() => setMode('simple')}
          className={cn(
            'inline-flex items-center justify-center gap-1 rounded px-2 py-1 font-medium transition-colors',
            mode === 'simple'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Sparkles className="size-3" />
          <span>简洁模式</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'pro'}
          onClick={() => setMode('pro')}
          className={cn(
            'inline-flex items-center justify-center gap-1 rounded px-2 py-1 font-medium transition-colors',
            mode === 'pro'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Layers className="size-3" />
          <span>专业模式</span>
        </button>
      </div>
    </div>
  )
}
