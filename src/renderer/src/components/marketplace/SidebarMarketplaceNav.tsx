import { Compass } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'

export function SidebarMarketplaceNav(): React.JSX.Element {
  const activeView = useAppStore((state) => state.activeView)
  const marketplaceTab = useAppStore((state) => state.marketplaceTab)
  const openMarketplacePage = useAppStore((state) => state.openMarketplacePage)
  const closeMarketplacePage = useAppStore((state) => state.closeMarketplacePage)

  const isActive = activeView === 'marketplace'

  const handleToggle = (): void => {
    if (isActive) {
      closeMarketplacePage()
      return
    }
    openMarketplacePage(marketplaceTab)
  }

  return (
    <div className="shrink-0 px-2 pb-1.5">
      <button
        type="button"
        onClick={handleToggle}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors',
          isActive
            ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
            : 'text-worktree-sidebar-foreground/85 hover:bg-worktree-sidebar-accent/60 hover:text-worktree-sidebar-foreground'
        )}
      >
        <Compass className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">专家 · 技能 · 连接器</span>
      </button>
    </div>
  )
}
