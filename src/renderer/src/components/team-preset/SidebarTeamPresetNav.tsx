import { Users } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'

export function SidebarTeamPresetNav(): React.JSX.Element {
  const activeView = useAppStore((state) => state.activeView)
  const openTeamPage = useAppStore((state) => state.openTeamPage)
  const closeTeamPage = useAppStore((state) => state.closeTeamPage)

  const active = activeView === 'team'

  return (
    <div className="shrink-0 border-t border-worktree-sidebar-border/40 px-2 py-1.5">
      <button
        type="button"
        onClick={() => (active ? closeTeamPage() : openTeamPage())}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors',
          active
            ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
            : 'text-worktree-sidebar-foreground/85 hover:bg-worktree-sidebar-accent/60 hover:text-worktree-sidebar-foreground'
        )}
      >
        <Users className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">多模型协同</span>
      </button>
    </div>
  )
}
