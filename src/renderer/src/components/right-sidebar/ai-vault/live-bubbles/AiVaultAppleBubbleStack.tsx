import { useCallback, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'
import {
  buildAiVaultLiveBubbles,
  collectDismissibleMessageIds,
  sliceAppleBubbleStack
} from './ai-vault-live-bubbles-model'
import { AiVaultAppleBubbleCard } from './AiVaultAppleBubbleCard'

/**
 * Apple Notification Center style stacked bubble dock inside the right-sidebar Agent Session History panel.
 * Live permission requests pin to the top with one-click approve/deny (structured chats) or jump-to-focus (CLI).
 */
export function AiVaultAppleBubbleStack(): React.JSX.Element | null {
  // oxlint-disable-next-line app-store-performance/no-whole-hot-map-selector -- Live notification stack aggregates permission & reply events across all active panes.
  const agentStatusByPaneKey = useAppStore((state) => state.agentStatusByPaneKey)
  // oxlint-disable-next-line app-store-performance/no-whole-hot-map-selector -- Needed to match live agent pane events to their structured chat tabs for one-click approval.
  const unifiedTabsByWorktree = useAppStore((state) => state.unifiedTabsByWorktree)

  const [expanded, setExpanded] = useState(false)
  const [dismissedIds, setDismissedIds] = useState<ReadonlySet<string>>(() => new Set())

  const bubbles = useMemo(
    () =>
      buildAiVaultLiveBubbles({
        agentStatusByPaneKey,
        unifiedTabsByWorktree,
        dismissedIds
      }),
    [agentStatusByPaneKey, unifiedTabsByWorktree, dismissedIds]
  )

  const stack = useMemo(() => sliceAppleBubbleStack(bubbles, expanded), [bubbles, expanded])

  const handleDismiss = useCallback((id: string) => {
    setDismissedIds((prev) => {
      if (prev.has(id)) {
        return prev
      }
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }, [])

  const handleClearMessages = useCallback(() => {
    const idsToClear = collectDismissibleMessageIds(bubbles)
    if (idsToClear.length === 0) {
      return
    }
    setDismissedIds((prev) => {
      const next = new Set(prev)
      for (const id of idsToClear) {
        next.add(id)
      }
      return next
    })
  }, [bubbles])

  if (bubbles.length === 0) {
    return null
  }

  return (
    <section
      aria-label="代理实时消息气泡"
      className="shrink-0 border-b border-sidebar-border bg-sidebar-accent/25 px-2.5 pt-2 pb-2.5"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
        <button
          type="button"
          disabled={bubbles.length <= 1}
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 items-center gap-1.5 text-2xs font-medium text-muted-foreground transition-colors motion-reduce:transition-none enabled:hover:text-foreground"
        >
          {bubbles.length > 1 ? (
            expanded ? (
              <ChevronDown className="size-3 shrink-0" />
            ) : (
              <ChevronRight className="size-3 shrink-0" />
            )
          ) : (
            <span
              className={cn(
                'size-2 shrink-0 rounded-full',
                stack.permissionCount > 0
                  ? 'animate-pulse bg-agent-question motion-reduce:animate-none'
                  : 'bg-primary'
              )}
            />
          )}
          <span className="truncate">
            {stack.permissionCount > 0
              ? `${stack.permissionCount} 项待给权限${stack.messageCount > 0 ? ` · ${stack.messageCount} 条新消息` : ''}`
              : `${stack.messageCount} 条新消息`}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {stack.messageCount > 0 ? (
            <button
              type="button"
              onClick={handleClearMessages}
              className="rounded-full px-2 py-0.5 text-3xs font-medium text-muted-foreground transition-colors motion-reduce:transition-none hover:bg-accent hover:text-foreground"
            >
              清消息
            </button>
          ) : null}
          {bubbles.length > 1 ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center rounded-full border border-border bg-background/80 px-2 py-0.5 text-3xs font-medium text-foreground shadow-xs transition-colors motion-reduce:transition-none hover:bg-accent"
            >
              {expanded ? '收起' : `展开 ${stack.stackedCount} 条`}
            </button>
          ) : null}
        </div>
      </div>

      <div className={cn('flex flex-col', expanded ? 'gap-2' : 'gap-0')}>
        {stack.visibleItems.map((item, index) => (
          <AiVaultAppleBubbleCard
            key={item.id}
            item={item}
            stackIndex={index}
            collapsed={!expanded}
            onExpandStack={() => setExpanded(true)}
            onDismiss={handleDismiss}
          />
        ))}
      </div>
    </section>
  )
}
