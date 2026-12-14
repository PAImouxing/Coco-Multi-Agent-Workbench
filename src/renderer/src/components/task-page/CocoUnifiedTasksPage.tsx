import React, { Suspense, useCallback, useEffect, useState } from 'react'
import { ClipboardCheck, ListTodo } from 'lucide-react'
import { toast } from 'sonner'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStore } from '@/store/index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { useCocoWorkspaceModeStore } from '@/store/coco-workspace-mode'
import { useCocoCodexShellStore } from '@/components/coco-codex-shell/coco-codex-shell-store'
import type { TaskCenterSourceNavTarget } from '@/components/coco-codex-shell/CocoTaskCenterView'
import { cn } from '@/lib/class-names'

const CocoTaskCenterView = lazy(() =>
  import('@/components/coco-codex-shell/CocoTaskCenterView').then((m) => ({
    default: m.CocoTaskCenterView
  }))
)
const TaskPage = lazy(() => import('./TaskPage'))

type UnifiedTasksTab = 'center' | 'workspace'

function hasNativeTaskDeepLink(
  data:
    | {
        taskSource?: unknown
        openGitHubWorkItem?: unknown
        openGitLabWorkItem?: unknown
        openLinearIssue?: unknown
        openJiraIssue?: unknown
        selectedRepoId?: unknown
      }
    | null
    | undefined
): boolean {
  if (!data) {
    return false
  }
  return Boolean(
    data.taskSource ||
    data.openGitHubWorkItem ||
    data.openGitLabWorkItem ||
    data.openLinearIssue ||
    data.openJiraIssue ||
    data.selectedRepoId
  )
}

export default function CocoUnifiedTasksPage(): React.JSX.Element {
  const taskPageData = useAppStore((s) => s.taskPageData)
  const [tab, setTab] = useState<UnifiedTasksTab>(() =>
    hasNativeTaskDeepLink(taskPageData) ? 'workspace' : 'center'
  )

  useEffect(() => {
    if (hasNativeTaskDeepLink(taskPageData)) {
      setTab('workspace')
    }
  }, [taskPageData])

  const setActiveView = useAppStore((s) => s.setActiveView)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const setRightSidebarOpen = useAppStore((s) => s.setRightSidebarOpen)
  const setRightSidebarTab = useAppStore((s) => s.setRightSidebarTab)
  const openTeamPage = useAppStore((s) => s.openTeamPage)
  const setActiveTeamArea = useCocoCodexShellStore((s) => s.setActiveTeamArea)
  const setCollaborationHubTab = useCocoWorkspaceModeStore((s) => s.setCollaborationHubTab)

  const handleBackToChat = useCallback(() => {
    setActiveView('terminal')
  }, [setActiveView])

  const handleNavigateSource = useCallback(
    (target: TaskCenterSourceNavTarget) => {
      if (target.route === 'timeline-pipeline') {
        setActiveTeamArea('pipeline')
        setCollaborationHubTab('pipeline')
        openTeamPage()
        return
      }

      const sessions = useCocoCodexShellStore.getState().recentSessions
      const hitSession = target.sessionId
        ? sessions.find((item) => item.id === target.sessionId)
        : undefined
      const targetWorktreeId = hitSession?.worktreeId
      if (!targetWorktreeId) {
        toast.info('原会话已不在当前工作区，可在任务中心直接查看只读历史快照。')
        return
      }

      const worktreesByRepo = selectWorktreesByRepo(useAppStore.getState())
      const exists = Object.values(worktreesByRepo).some((list) =>
        list?.some((wt) => wt.id === targetWorktreeId)
      )
      if (!exists) {
        toast.info('原项目工作区已被移除，无法跳转，可在任务中心查看只读历史快照。')
        return
      }

      setActiveWorktree(targetWorktreeId)
      setActiveView('terminal')
      if (target.route === 'cross-review') {
        setRightSidebarOpen(true)
        setRightSidebarTab('source-control')
      }
    },
    [
      openTeamPage,
      setActiveTeamArea,
      setActiveView,
      setActiveWorktree,
      setCollaborationHubTab,
      setRightSidebarOpen,
      setRightSidebarTab
    ]
  )

  return (
    <div
      data-coco-surface=""
      className="flex h-full min-h-0 flex-1 flex-col bg-background text-foreground"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-background px-6 pt-3">
        <nav className="flex items-center gap-5" aria-label="任务视图切换">
          {(
            [
              { id: 'center', label: '任务中心（因果轨）', icon: ClipboardCheck },
              { id: 'workspace', label: '工作区任务清单', icon: ListTodo }
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const selected = tab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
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
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              正在加载任务视图…
            </div>
          }
        >
          {tab === 'center' ? (
            <CocoTaskCenterView
              onBackToChat={handleBackToChat}
              onNavigateSource={handleNavigateSource}
            />
          ) : (
            <TaskPage />
          )}
        </Suspense>
      </div>
    </div>
  )
}
