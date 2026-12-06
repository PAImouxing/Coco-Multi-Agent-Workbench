import { Blocks, Bot, Sparkles } from 'lucide-react'
import type { MarketplaceTab } from '../../../../shared/marketplace/coco-marketplace-catalog'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'

const MARKETPLACE_NAV_ITEMS: readonly {
  tab: MarketplaceTab
  label: string
  icon: typeof Bot
}[] = [
  { tab: 'experts', label: '专家', icon: Bot },
  { tab: 'skills', label: '技能', icon: Sparkles },
  { tab: 'plugins', label: '连接器', icon: Blocks }
]

export function SidebarMarketplaceNav(): React.JSX.Element {
  const activeView = useAppStore((state) => state.activeView)
  const marketplaceTab = useAppStore((state) => state.marketplaceTab)
  const openMarketplacePage = useAppStore((state) => state.openMarketplacePage)
  const closeMarketplacePage = useAppStore((state) => state.closeMarketplacePage)

  const handleSelect = (tab: MarketplaceTab): void => {
    if (activeView === 'marketplace' && marketplaceTab === tab) {
      closeMarketplacePage()
      return
    }
    openMarketplacePage(tab)
  }

  return (
    <div className="shrink-0 space-y-0.5 px-2 pb-1.5">
      {MARKETPLACE_NAV_ITEMS.map((item) => {
        const Icon = item.icon
        const isActive = activeView === 'marketplace' && marketplaceTab === item.tab
        return (
          <button
            key={item.tab}
            type="button"
            onClick={() => handleSelect(item.tab)}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors',
              isActive
                ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
                : 'text-worktree-sidebar-foreground/85 hover:bg-worktree-sidebar-accent/60 hover:text-worktree-sidebar-foreground'
            )}
          >
            <Icon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
