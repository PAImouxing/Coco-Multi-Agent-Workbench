import { describe, expect, it, vi } from 'vitest'
import {
  createTeamGroupWithStarterBots,
  type MultiModelTeamWorkspaceState
} from '../../../../shared/orchestration/multi-model-team-groups'
import {
  launchTeamGroupCollaboration,
  normalizeComparablePath,
  type LaunchTeamGroupDeps
} from '../../../../shared/orchestration/team-group-launch'

const EMPTY_WORKSPACE: MultiModelTeamWorkspaceState = {
  activeGroupId: '',
  groups: [],
  employees: []
}

function makeBaseDeps(overrides?: Partial<LaunchTeamGroupDeps>): LaunchTeamGroupDeps {
  return {
    isSynced: true,
    isDirty: false,
    detectedAgentIds: ['claude', 'codex', 'gemini'],
    activeWorktreeId: 'wt-active',
    worktrees: [
      { id: 'wt-active', repoId: 'repo-1', path: 'D:\\work\\demo', isMainWorktree: true }
    ],
    folderWorkspaces: [],
    syncGroup: vi.fn(async () => true),
    addRepoPath: vi.fn(async () => ({ id: 'repo-new' })),
    fetchWorktrees: vi.fn(async () => true),
    getWorktrees: vi.fn(() => [
      { id: 'wt-active', repoId: 'repo-1', path: 'D:\\work\\demo', isMainWorktree: true }
    ]),
    launchAgentInNewTab: vi.fn(() => ({ started: true })),
    ...overrides
  }
}

describe('teamGroupLaunchActions', () => {
  it('normalizes Windows paths ignoring slashes and casing', () => {
    expect(normalizeComparablePath('D:\\Work\\App\\')).toBe('d:/work/app')
    expect(normalizeComparablePath('d:/work/app/')).toBe('d:/work/app')
  })

  it('auto-syncs dirty or unsynced group first and aborts when sync fails', async () => {
    const { group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '核心群',
      projectDir: 'D:\\work\\demo',
      commanderAgent: 'claude',
      advisorAgent: 'gemini',
      executorAgent: 'codex'
    })
    const deps = makeBaseDeps({
      isDirty: true,
      syncGroup: vi.fn(async () => false)
    })

    const result = await launchTeamGroupCollaboration(group, deps)

    expect(deps.syncGroup).toHaveBeenCalledTimes(1)
    expect(deps.launchAgentInNewTab).not.toHaveBeenCalled()
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe('sync-failed')
    }
  })

  it('matches existing worktree across Windows path casing/slash differences without re-adding repo', async () => {
    const { group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '路径匹配群',
      projectDir: 'd:/Work/Demo/',
      commanderAgent: 'claude',
      advisorAgent: 'gemini',
      executorAgent: 'codex'
    })
    const deps = makeBaseDeps({
      isDirty: true,
      syncGroup: vi.fn(async () => true)
    })

    const result = await launchTeamGroupCollaboration(group, deps)

    expect(result.ok).toBe(true)
    expect(deps.syncGroup).toHaveBeenCalledTimes(1)
    expect(deps.addRepoPath).not.toHaveBeenCalled()
    expect(deps.launchAgentInNewTab).toHaveBeenCalledWith(
      expect.objectContaining({
        worktreeId: 'wt-active',
        agent: group.commanderAgent,
        promptDelivery: 'draft'
      })
    )
  })

  it('mounts unbound projectDir via addRepoPath and launches commander with draft prompt', async () => {
    const { group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '新项目群',
      projectDir: 'D:\\work\\new-project',
      commanderAgent: 'codex',
      advisorAgent: 'gemini',
      executorAgent: 'codex'
    })
    let mounted = false
    const deps = makeBaseDeps({
      addRepoPath: vi.fn(async () => {
        mounted = true
        return { id: 'repo-new' }
      }),
      getWorktrees: vi.fn(() =>
        mounted
          ? [
              {
                id: 'wt-new',
                repoId: 'repo-new',
                path: 'D:\\work\\new-project',
                isMainWorktree: true
              }
            ]
          : []
      )
    })

    const result = await launchTeamGroupCollaboration(group, deps)

    expect(result.ok).toBe(true)
    expect(deps.addRepoPath).toHaveBeenCalledWith('D:\\work\\new-project')
    expect(deps.launchAgentInNewTab).toHaveBeenCalledWith(
      expect.objectContaining({
        worktreeId: 'wt-new',
        agent: group.commanderAgent,
        promptDelivery: 'draft'
      })
    )
  })

  it('refuses silent fallback when commander agent is not installed', async () => {
    const { group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '缺模型群',
      projectDir: 'D:\\work\\demo',
      commanderAgent: 'claude',
      advisorAgent: 'gemini',
      executorAgent: 'codex'
    })
    const deps = makeBaseDeps({
      detectedAgentIds: ['codex', 'gemini']
    })

    const result = await launchTeamGroupCollaboration(group, deps)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe('commander-unavailable')
    }
    expect(deps.launchAgentInNewTab).not.toHaveBeenCalled()
  })
})
