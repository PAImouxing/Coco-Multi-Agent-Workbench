import React, { Suspense, useCallback } from 'react'
import { CalendarClock, GitBranch, Network, SlidersHorizontal } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStore } from '@/store/index'
import {
  useCocoWorkspaceModeStore,
  type CocoCollaborationHubTab
} from '@/store/coco-workspace-mode'
import { useCocoCodexShellStore } from '@/components/coco-codex-shell/coco-codex-shell-store'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'

const CocoTeamRoomView = lazy(() =>
  import('@/components/coco-codex-shell/CocoTeamRoomView').then((m) => ({
    default: m.CocoTeamRoomView
  }))
)
const CocoBotTeamView = lazy(() =>
  import('@/components/coco-codex-shell/CocoBotTeamView').then((m) => ({
    default: m.CocoBotTeamView
  }))
)
const MultiModelTeamPage = lazy(() => import('./MultiModelTeamPage'))

export default function CocoCollaborationHubPage(): React.JSX.Element {
  const setActiveTeamArea = useCocoCodexShellStore((s) => s.setActiveTeamArea)
  const activeTab = useCocoWorkspaceModeStore((s) => s.collaborationHubTab)
  const setCollaborationHubTab = useCocoWorkspaceModeStore((s) => s.setCollaborationHubTab)

  const openAutomationsPage = useAppStore((s) => s.openAutomationsPage)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const setRightSidebarOpen = useAppStore((s) => s.setRightSidebarOpen)
  const setRightSidebarTab = useAppStore((s) => s.setRightSidebarTab)

  const handleSelectTab = useCallback(
    (tab: CocoCollaborationHubTab) => {
      setCollaborationHubTab(tab)
      if (tab === 'group' || tab === 'pipeline') {
        setActiveTeamArea(tab)
      }
    },
    [setActiveTeamArea, setCollaborationHubTab]
  )

  const handleOpenDiff = useCallback(() => {
    setActiveView('terminal')
    setRightSidebarOpen(true)
    setRightSidebarTab('source-control')
  }, [setActiveView, setRightSidebarOpen, setRightSidebarTab])

  const handleOpenTerminal = useCallback(() => {
    setActiveView('terminal')
  }, [setActiveView])

  return (
    <div
      data-coco-surface=""
      className="flex h-full min-h-0 flex-1 flex-col bg-background text-foreground"
    >
      <header className="flex shrink-0 flex-col border-b border-border bg-background px-6 pt-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-base font-semibold tracking-tight text-foreground">协作中心</h1>
            <span className="rounded-full bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground">
              多模型协同 · Bot 团队
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={openAutomationsPage}>
              <CalendarClock className="size-3.5" />
              <span>定时自动化</span>
            </Button>
          </div>
        </div>

        <nav className="mt-3 flex items-center gap-5" aria-label="协作板块切换">
          {(
            [
              { id: 'group', label: '多模型协作', icon: Network },
              { id: 'pipeline', label: 'Bot 团队', icon: GitBranch },
              { id: 'manage', label: '群组规则与成员', icon: SlidersHorizontal }
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const selected = activeTab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                aria-current={selected ? 'page' : undefined}
                className={cn(
                  'relative inline-flex items-center gap-1.5 pb-2.5 text-[13px] font-medium transition-colors',
                  selected
                    ? 'text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="size-3.5" />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              正在加载协作工作台…
            </div>
          }
        >
          {activeTab === 'manage' ? (
            <MultiModelTeamPage />
          ) : activeTab === 'pipeline' ? (
            <CocoBotTeamView />
          ) : (
            <CocoTeamRoomView onOpenDiff={handleOpenDiff} onOpenTerminal={handleOpenTerminal} />
          )}
        </Suspense>
      </div>
    </div>
  )
}
