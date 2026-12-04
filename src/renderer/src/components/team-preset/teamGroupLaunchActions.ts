import { toast } from 'sonner'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { MultiModelTeamGroup } from '../../../../shared/orchestration/multi-model-team-groups'
import {
  launchTeamGroupCollaboration,
  type LaunchWorktreeRef
} from '../../../../shared/orchestration/team-group-launch'
import { folderWorkspaceToWorktree } from '../../../../shared/folder-workspaces/folder-workspace-worktree'
import { useAppStore } from '@/store/index'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { captureAgentTabLaunchContext } from '@/lib/agent-session/launch/pane/agent-tab-launch-context'
import { activateAndRevealWorktreeWithOutcome } from '@/lib/workspace/activation/worktree-activation'
import { reportAgentWorkspaceActivation } from '@/lib/workspace/activation/worktree-activation-outcome'

export async function launchTeamGroupFromApp(params: {
  group: MultiModelTeamGroup
  isSynced: boolean
  isDirty: boolean
  detectedAgentIds: readonly string[] | null | undefined
  memoryDir?: string
  syncGroup: () => Promise<boolean>
  onOpenHealthCenter: () => void
}): Promise<boolean> {
  const collectWorktrees = (): LaunchWorktreeRef[] => {
    const state = useAppStore.getState()
    const gitWorktrees = (state.allWorktrees?.() ?? []).map((w) => ({
      id: w.id,
      repoId: w.repoId,
      path: w.path,
      isMainWorktree: w.isMainWorktree,
      isArchived: w.isArchived
    }))
    const folderWorktrees = (selectFolderWorkspaces(state) ?? [])
      .map(folderWorkspaceToWorktree)
      .map((w) => ({
        id: w.id,
        repoId: w.repoId,
        path: w.path,
        isMainWorktree: true,
        isArchived: false
      }))
    return [...gitWorktrees, ...folderWorktrees]
  }

  const state = useAppStore.getState()
  const result = await launchTeamGroupCollaboration(params.group, {
    isSynced: params.isSynced,
    isDirty: params.isDirty,
    detectedAgentIds: params.detectedAgentIds,
    activeWorktreeId: state.activeWorktreeId,
    memoryDir: params.memoryDir,
    worktrees: (state.allWorktrees?.() ?? []).map((w) => ({
      id: w.id,
      repoId: w.repoId,
      path: w.path,
      isMainWorktree: w.isMainWorktree,
      isArchived: w.isArchived
    })),
    folderWorkspaces: (selectFolderWorkspaces(state) ?? [])
      .map(folderWorkspaceToWorktree)
      .map((w) => ({
        id: w.id,
        repoId: w.repoId,
        path: w.path,
        isMainWorktree: true,
        isArchived: false
      })),
    syncGroup: params.syncGroup,
    addRepoPath: async (dir) => {
      const addedGit = await useAppStore
        .getState()
        .addRepoPath(dir, 'git')
        .catch(() => null)
      if (addedGit) {
        return { id: addedGit.id }
      }
      const addedFolder = await useAppStore
        .getState()
        .addRepoPath(dir, 'folder')
        .catch(() => null)
      return addedFolder ? { id: addedFolder.id } : null
    },
    fetchWorktrees: (repoId) => useAppStore.getState().fetchWorktrees(repoId),
    getWorktrees: collectWorktrees,
    launchAgentInNewTab: ({ worktreeId, agent, prompt, promptDelivery }) => {
      const outcome = launchAgentInNewTabWithOutcome({
        requestId: createNonSecureContextUuid(),
        ...captureAgentTabLaunchContext(worktreeId),
        agent,
        worktreeId,
        prompt,
        promptDelivery,
        launchSource: 'unknown',
        beforeSurfaceOpen: () =>
          reportAgentWorkspaceActivation(
            activateAndRevealWorktreeWithOutcome(worktreeId, {
              agent,
              providesInitialSurface: true,
              sidebarRevealBehavior: 'auto'
            }),
            agent
          )
      })
      return { started: Boolean(outcome) }
    }
  })

  if (!result.ok) {
    if (result.reason === 'commander-unavailable' || result.reason === 'launch-failed') {
      toast.error(result.message, {
        action: {
          label: '打开环境体检',
          onClick: params.onOpenHealthCenter
        }
      })
    } else {
      toast.error(result.message)
    }
    return false
  }

  useAppStore.getState().setActiveView('terminal')
  toast.success(`已用总指挥「${result.agent}」打开本群协作，启动口令已预填至输入框`)
  return true
}
