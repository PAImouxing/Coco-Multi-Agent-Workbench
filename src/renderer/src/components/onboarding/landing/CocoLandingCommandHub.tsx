import React, { useMemo } from 'react'
import {
  ArrowUpRight,
  FolderKanban,
  FolderPlus,
  GitBranchPlus,
  Palette,
  Sparkles,
  Users
} from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import type { Worktree } from '../../../../../shared/worktree/types'
import { LandingBrand, LandingShortcutList, type LandingShortcutItem } from './landing-layout'

type RecentWorkspaceItem = {
  id: string
  label: string
  repoName: string
  hostId?: Worktree['hostId']
}

export function CocoLandingCommandHub({
  hasProjects,
  createActionLabel,
  shortcuts,
  preflightSlot
}: {
  hasProjects: boolean
  createActionLabel: string
  shortcuts: readonly LandingShortcutItem[]
  preflightSlot?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const openModal = useAppStore((s) => s.openModal)
  const openMarketplacePage = useAppStore((s) => s.openMarketplacePage)
  const openSettingsTarget = useAppStore((s) => s.openSettingsTarget)
  const openSettingsPage = useAppStore((s) => s.openSettingsPage)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)

  const recentWorkspaces = useMemo<RecentWorkspaceItem[]>(() => {
    const repoNameById = new Map(repos.map((r) => [r.id, r.displayName]))
    const list: RecentWorkspaceItem[] = []
    for (const [repoId, items] of Object.entries(worktreesByRepo)) {
      if (!items) {
        continue
      }
      for (const wt of items) {
        if (!wt?.id) {
          continue
        }
        list.push({
          id: wt.id,
          label: wt.displayName || wt.id,
          repoName: repoNameById.get(repoId) ?? repoId,
          hostId: wt.hostId
        })
        if (list.length >= 3) {
          return list
        }
      }
    }
    return list
  }, [repos, worktreesByRepo])

  return (
    <div className="coco-landing-hub w-full max-w-[540px] rounded-[24px] px-5 py-4.5">
      <div className="flex flex-col items-center gap-3.5">
        <div className="flex items-center gap-3">
          <LandingBrand />
          <div className="text-left">
            <h1 className="text-[15px] font-semibold tracking-tight text-foreground">
              Coco 多智能体工作台
            </h1>
            <p className="text-xs text-muted-foreground">
              {hasProjects
                ? t(
                    'auto.components.Landing.9c00bd4adf',
                    'Select a workspace from the sidebar to begin.'
                  )
                : t('auto.components.Landing.cd21242762', 'Add a project to get started.')}
            </p>
          </div>
        </div>

        {preflightSlot}

        <div className="flex w-full flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            className="coco-landing-primary-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4.5 py-2 text-[13px] font-medium"
            onClick={() => openModal('new-workspace-composer', { telemetrySource: 'unknown' })}
          >
            <GitBranchPlus className="size-3.5" />
            {createActionLabel}
          </button>

          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-background/55 px-4.5 py-2 text-[13px] font-medium text-foreground transition-all hover:border-border hover:bg-accent/70 active:scale-[0.97]"
            onClick={() => openModal('add-repo')}
          >
            <FolderPlus className="size-3.5" />
            {t('auto.components.Landing.f9eaa9e12d', 'Add project')}
          </button>
        </div>

        <div className="flex w-full flex-wrap items-center justify-center gap-1.5 border-t border-border/50 pt-3">
          <button
            type="button"
            onClick={() => openMarketplacePage('skills')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-background/45 px-3 py-1 text-[11.5px] font-medium text-foreground/90 transition-colors hover:border-primary/40 hover:bg-accent/60 hover:text-foreground"
          >
            <Sparkles className="size-3 text-primary" />
            技能与 DESIGN.md 规范库
          </button>
          <button
            type="button"
            onClick={() => openMarketplacePage('experts')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-background/45 px-3 py-1 text-[11.5px] font-medium text-foreground/90 transition-colors hover:border-primary/40 hover:bg-accent/60 hover:text-foreground"
          >
            <Users className="size-3 text-primary" />
            专家市场
          </button>
          <button
            type="button"
            onClick={() => {
              openSettingsTarget({ pane: 'appearance', repoId: null })
              openSettingsPage()
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-background/45 px-3 py-1 text-[11.5px] font-medium text-foreground/90 transition-colors hover:border-primary/40 hover:bg-accent/60 hover:text-foreground"
          >
            <Palette className="size-3 text-primary" />
            主题与壁纸
          </button>
        </div>

        {recentWorkspaces.length > 0 ? (
          <div className="w-full space-y-1.5 border-t border-border/50 pt-2.5">
            <div className="flex items-center justify-between px-0.5 text-[11px] font-medium text-muted-foreground">
              <span>快速进入工作区</span>
              <span className="tabular-nums">{recentWorkspaces.length} 项可用</span>
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-1.5">
              {recentWorkspaces.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveWorktree(item.id, item.hostId)}
                  className="group flex min-w-0 cursor-pointer items-center justify-between gap-1.5 rounded-xl border border-border/70 bg-background/45 px-2.5 py-1.5 text-left transition-all hover:border-primary/40 hover:bg-accent/60 active:scale-[0.975]"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <FolderKanban className="size-3.5 shrink-0 text-primary/80" />
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-medium text-foreground">
                        {item.label}
                      </div>
                      <div className="truncate text-[10px] text-muted-foreground">
                        {item.repoName}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="size-3 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <LandingShortcutList shortcuts={shortcuts} />
      </div>
    </div>
  )
}
