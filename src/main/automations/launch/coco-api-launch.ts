import {
  getRepoExecutionHostId,
  parseExecutionHostId
} from '../../../shared/execution-host/execution-host'
import type { Store } from '../../persistence/loading-store/store'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { admitScheduledRun, scheduledGuard } from '../coco-scheduled-api'
import { runPipelineApiTokenStep } from '../../pipelines/pipeline-api-executor'
import {
  createAutomationOutputSnapshotBuffer,
  type AutomationLauncher,
  type AutomationLaunch
} from './automation-launch'
import { resolveLocalExistingWorkspace } from './automation-existing-workspace'
import { buildAutomationWorktreeCreateArgs } from './automation-workspace-create'

export function createScheduledApiLauncher(
  runtime: OrcaRuntimeService,
  store: Store
): AutomationLauncher {
  return async ({ automation, run, target, gate }) => {
    const admit = () =>
      admitScheduledRun(automation, store.listAutomationRuns(automation.id), run.id)
    if (parseExecutionHostId(getRepoExecutionHostId(target.repo))?.kind !== 'local') {
      throw new Error('仅支持本机项目的官方 API 定时执行')
    }
    await admit()
    gate.check()
    const open = async () => {
      if (automation.workspaceMode === 'existing') {
        return (await resolveLocalExistingWorkspace(runtime, automation, target)).managedWorktree
      }
      const args = buildAutomationWorktreeCreateArgs({ automation, run, repo: target.repo })
      // 只创建隔离目录，不启动任何默认代理、登录会话或终端指令。
      return (
        await runtime.createManagedWorktree({
          repoSelector: args.repoSelector,
          name: args.name,
          baseBranch: args.baseBranch,
          setupDecision: 'skip',
          activate: false,
          automationProvenance: args.automationProvenance,
          signal: gate.signal
        })
      ).worktree
    }
    const workspace = await open()
    if (!workspace?.path) {
      throw new Error('无法确认定时任务工作区')
    }
    const token = await admit()
    gate.check()
    const output = createAutomationOutputSnapshotBuffer()
    const launch: AutomationLaunch = {
      workspaceId: workspace.id,
      workspaceDisplayName: workspace.displayName,
      terminalSessionId: null,
      completion: runPipelineApiTokenStep({
        token,
        permission: 'read-only',
        prompt: automation.prompt,
        workDir: workspace.path,
        timeoutSec: 180,
        maxToolRounds: scheduledGuard(automation.cocoGuard).maxTurns,
        signal: gate.signal
      }).then(
        (result) => {
          if (!result.ok) {
            return {
              status: 'dispatch_failed' as const,
              error: '官方 API 执行失败，请检查密钥、模型和网络'
            }
          }
          output.append(result.outputText)
          return { status: 'completed' as const, outputSnapshot: output.snapshot() }
        },
        () => ({ status: 'dispatch_failed' as const, error: '官方 API 请求失败' })
      )
    }
    gate.accept(launch)
    const { automationRunSetupSkip } = await import('./automation-run-setup-skip')
    return {
      ...launch,
      ...(await automationRunSetupSkip(runtime, automation, target.repo, workspace.id))
    }
  }
}
