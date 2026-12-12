import React from 'react'
import { ArrowUpRight, FolderPlus, GitBranchPlus } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { useTranslate } from '@/i18n/use-translate'
import type { Worktree } from '../../../../../shared/worktree/types'

type RecentWorkspaceItem = {
  id: string
  label: string
  hostId?: Worktree['hostId']
}

function findLatestWorkspace(
  worktreesByRepo: Record<string, readonly Worktree[] | undefined>
): RecentWorkspaceItem | null {
  for (const items of Object.values(worktreesByRepo)) {
    if (!items) {
      continue
    }
    for (const wt of items) {
      if (wt?.id) {
        return {
          id: wt.id,
          label: wt.displayName || wt.id,
          hostId: wt.hostId
        }
      }
    }
  }
  return null
}

export function CocoLandingCommandHub({
  createActionLabel,
  preflightSlot
}: {
  createActionLabel: string
  preflightSlot?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const openModal = useAppStore((s) => s.openModal)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const latestWorkspace = findLatestWorkspace(worktreesByRepo)

  return (
    <div className="flex flex-col items-center gap-3">
      {preflightSlot}

      {/* Apple Clear Liquid Glass floating Dock: keeps 90%+ of live wallpaper completely unobstructed */}
      <div className="coco-landing-dock inline-flex items-center gap-1.5 px-2 py-1.5">
        <button
          type="button"
          className="coco-landing-primary-btn inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium"
          onClick={() => openModal('new-workspace-composer', { telemetrySource: 'unknown' })}
        >
          <GitBranchPlus className="size-3.5" />
          {createActionLabel}
        </button>

        <button
          type="button"
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-foreground/8 active:scale-[0.97]"
          onClick={() => openModal('add-repo')}
        >
          <FolderPlus className="size-3.5" />
          {t('auto.components.Landing.f9eaa9e12d', 'Add project')}
        </button>

        {latestWorkspace ? (
          <>
            <span className="h-4 w-px bg-foreground/15" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setActiveWorktree(latestWorkspace.id, latestWorkspace.hostId)}
              title={`进入工作区：${latestWorkspace.label}`}
              className="group inline-flex h-8 max-w-[160px] cursor-pointer items-center gap-1 rounded-full px-3 text-[12px] font-medium text-foreground/90 transition-colors hover:bg-foreground/8 hover:text-foreground active:scale-[0.97]"
            >
              <span className="truncate">{latestWorkspace.label}</span>
              <ArrowUpRight className="size-3 shrink-0 text-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}
