import { Blocks, Sparkles } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'

export function SidebarMarketplaceNav(): React.JSX.Element {
  const activeView = useAppStore((state) => state.activeView)
  const marketplaceTab = useAppStore((state) => state.marketplaceTab)
  const openMarketplacePage = useAppStore((state) => state.openMarketplacePage)
  const closeMarketplacePage = useAppStore((state) => state.closeMarketplacePage)

  const handleClick = (tab: 'plugins' | 'skills'): void => {
    if (activeView === 'marketplace' && marketplaceTab === tab) {
      closeMarketplacePage()
      return
    }
    openMarketplacePage(tab)
  }

  const pluginActive = activeView === 'marketplace' && marketplaceTab === 'plugins'
  const skillActive = activeView === 'marketplace' && marketplaceTab === 'skills'

  return (
    <div className="shrink-0 space-y-0.5 px-2 pb-1.5">
      <button
        type="button"
        onClick={() => handleClick('plugins')}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors',
          pluginActive
            ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
            : 'text-worktree-sidebar-foreground/85 hover:bg-worktree-sidebar-accent/60 hover:text-worktree-sidebar-foreground'
        )}
      >
        <Blocks className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">插件市场</span>
      </button>
      <button
        type="button"
        onClick={() => handleClick('skills')}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors',
          skillActive
            ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
            : 'text-worktree-sidebar-foreground/85 hover:bg-worktree-sidebar-accent/60 hover:text-worktree-sidebar-foreground'
        )}
      >
        <Sparkles className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">Skill 市场</span>
      </button>
    </div>
  )
}
