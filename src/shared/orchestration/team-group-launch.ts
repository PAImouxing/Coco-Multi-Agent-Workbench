import type { TuiAgent } from '../agent-launch/catalog/tui-agent'
import { buildGroupLaunchPrompt, type MultiModelTeamGroup } from './multi-model-team-groups'

export type LaunchWorktreeRef = {
  id: string
  repoId: string
  path: string
  isMainWorktree?: boolean
  isArchived?: boolean
}

export type LaunchTeamGroupDeps = {
  isSynced: boolean
  isDirty: boolean
  detectedAgentIds: readonly string[] | null | undefined
  activeWorktreeId: string | null
  memoryDir?: string
  worktrees: readonly LaunchWorktreeRef[]
  folderWorkspaces: readonly LaunchWorktreeRef[]
  syncGroup: () => Promise<boolean>
  addRepoPath: (path: string) => Promise<{ id: string } | null>
  fetchWorktrees: (repoId: string) => Promise<unknown>
  getWorktrees: () => readonly LaunchWorktreeRef[]
  launchAgentInNewTab: (args: {
    worktreeId: string
    agent: TuiAgent
    prompt: string
    promptDelivery: 'draft'
  }) => { started: boolean }
}

export type LaunchTeamGroupResult =
  | { ok: true; worktreeId: string; agent: TuiAgent }
  | {
      ok: false
      reason: 'sync-failed' | 'commander-unavailable' | 'no-workspace' | 'launch-failed'
      message: string
    }

/** 归一化本地路径（统一斜杠、去尾部斜杠、Windows 盘符路径忽略大小写）。 */
export function normalizeComparablePath(input: string): string {
  const normalized = input.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  return /^[a-zA-Z]:/.test(normalized) ? normalized.toLowerCase() : normalized
}

function findMatchingWorktree(
  list: readonly LaunchWorktreeRef[],
  targetPath: string
): LaunchWorktreeRef | null {
  const targetKey = normalizeComparablePath(targetPath)
  const candidates = list.filter((entry) => !entry.isArchived)
  return (
    candidates.find((entry) => normalizeComparablePath(entry.path) === targetKey) ??
    candidates.find(
      (entry) => entry.isMainWorktree && normalizeComparablePath(entry.path) === targetKey
    ) ??
    null
  )
}

export async function launchTeamGroupCollaboration(
  group: MultiModelTeamGroup,
  deps: LaunchTeamGroupDeps
): Promise<LaunchTeamGroupResult> {
  if (!deps.isSynced || deps.isDirty) {
    const synced = await deps.syncGroup()
    if (!synced) {
      return {
        ok: false,
        reason: 'sync-failed',
        message: '本群技能同步失败，已中止发起协作，请先检查同步错误。'
      }
    }
  }

  const commander = group.commanderAgent
  const detected = deps.detectedAgentIds ?? []
  if (detected.length > 0 && !detected.includes(commander)) {
    return {
      ok: false,
      reason: 'commander-unavailable',
      message: `本群总指挥模型「${commander}」未在本机检测到，请先在环境体检中心检查 CLI 安装或更换总指挥模型。`
    }
  }

  let worktreeId: string | null = null
  const boundDir = group.projectDir?.trim()
  if (boundDir) {
    const existing =
      findMatchingWorktree(deps.worktrees, boundDir) ??
      findMatchingWorktree(deps.folderWorkspaces, boundDir)
    if (existing) {
      worktreeId = existing.id
    } else {
      const repo = await deps.addRepoPath(boundDir)
      if (repo) {
        await deps.fetchWorktrees(repo.id).catch(() => false)
        const refreshed = deps.getWorktrees()
        const matched =
          findMatchingWorktree(refreshed, boundDir) ??
          refreshed.find((w) => w.repoId === repo.id && w.isMainWorktree && !w.isArchived) ??
          refreshed.find((w) => w.repoId === repo.id && !w.isArchived) ??
          null
        worktreeId = matched?.id ?? null
      }
    }
  } else {
    worktreeId = deps.activeWorktreeId
  }

  if (!worktreeId) {
    return {
      ok: false,
      reason: 'no-workspace',
      message: boundDir
        ? `未能打开绑定目录「${boundDir}」的工作区，请检查目录是否存在。`
        : '当前群未绑定项目目录且没有已打开的工作区，请先绑定项目目录或打开一个项目。'
    }
  }

  const dir = deps.memoryDir ?? `~/.coco/team-groups/${group.id}/memory`
  const prompt = buildGroupLaunchPrompt(group, dir)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: commanderAgent comes from selectable TuiAgent options and is verified against detectedAgentIds above.
  const commanderAgent = commander as TuiAgent
  const outcome = deps.launchAgentInNewTab({
    worktreeId,
    agent: commanderAgent,
    prompt,
    promptDelivery: 'draft'
  })
  if (!outcome.started) {
    return {
      ok: false,
      reason: 'launch-failed',
      message: `未能启动总指挥「${commanderAgent}」对话，请前往环境体检中心排查。`
    }
  }
  return { ok: true, worktreeId, agent: commanderAgent }
}
