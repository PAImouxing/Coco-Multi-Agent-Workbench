import type { MultiModelTeamGroup } from '../../../../shared/orchestration/multi-model-team-groups'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'

export type MatchedGroupWorktrees = {
  repo: Pick<Repo, 'id' | 'displayName' | 'path'> | null
  worktrees: Worktree[]
  explicitlyBound: boolean
}

export function normalizeFsPathForMatch(rawPath: string | null | undefined): string {
  if (!rawPath) {
    return ''
  }
  const unified = rawPath.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  return unified.toLowerCase()
}

export function sortWorktreesMainFirst(worktrees: readonly Worktree[]): Worktree[] {
  return [...worktrees].sort((a, b) => {
    if (a.isMainWorktree !== b.isMainWorktree) {
      return a.isMainWorktree ? -1 : 1
    }
    return (a.displayName || a.branch || a.id).localeCompare(b.displayName || b.branch || b.id)
  })
}

/**
 * 将宿主多模型协同群组绑定的 `projectDir` 映射到真实仓库与真实 Git Worktree 列表。
 * 若群组尚未显式绑定目录，则回落到当前激活工作区所属仓库，并用 `explicitlyBound: false` 如实标注。
 */
export function matchGroupRepoAndWorktrees(params: {
  group: Pick<MultiModelTeamGroup, 'projectDir'>
  repos: readonly Repo[]
  worktreesByRepo: Readonly<Record<string, readonly Worktree[] | undefined>>
  activeWorktreeId: string | null
}): MatchedGroupWorktrees {
  const { group, repos, worktreesByRepo, activeWorktreeId } = params
  const boundNorm = normalizeFsPathForMatch(group.projectDir)

  if (boundNorm) {
    for (const repo of repos) {
      const repoWorktrees = worktreesByRepo[repo.id] ?? []
      if (
        normalizeFsPathForMatch(repo.path) === boundNorm ||
        repoWorktrees.some((wt) => normalizeFsPathForMatch(wt.path) === boundNorm)
      ) {
        return {
          repo,
          worktrees: sortWorktreesMainFirst(repoWorktrees),
          explicitlyBound: true
        }
      }
    }
    return {
      repo: null,
      worktrees: [],
      explicitlyBound: true
    }
  }

  if (activeWorktreeId) {
    for (const repo of repos) {
      const repoWorktrees = worktreesByRepo[repo.id] ?? []
      if (repoWorktrees.some((wt) => wt.id === activeWorktreeId)) {
        return {
          repo,
          worktrees: sortWorktreesMainFirst(repoWorktrees),
          explicitlyBound: false
        }
      }
    }
  }

  const fallbackRepo = repos[0] ?? null
  return {
    repo: fallbackRepo,
    worktrees: fallbackRepo ? sortWorktreesMainFirst(worktreesByRepo[fallbackRepo.id] ?? []) : [],
    explicitlyBound: false
  }
}

export function formatTeamRoleMeta(params: {
  modelId?: string | null
  effort?: string | null
}): string {
  const modelText = params.modelId?.trim() || '遵循本机默认模型'
  const effortText = params.effort?.trim()
  return effortText ? `${modelText} · 思考:${effortText}` : modelText
}

export function extractBaselineAnchor(raw: string): string | null {
  for (const line of raw.split(/\r?\n/)) {
    const clean = line.replace(/^[-*#>\s]+/, '').trim()
    if (clean && !clean.startsWith('<!--') && !clean.startsWith('项目：')) {
      return clean.length > 72 ? `${clean.slice(0, 71)}…` : clean
    }
  }
  return null
}
