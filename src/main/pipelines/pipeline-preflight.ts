import { pathExists } from '../storage/coco-async-file-io'
import {
  pipelineHasWriteStep,
  type BotPipelineDefinition,
  type PipelineCatalogSnapshot,
  type PipelinePreflightIssue,
  type PipelinePreflightReport
} from '../../shared/pipelines/pipeline-types'
import { inspectGitWorkspaceState } from './pipeline-isolation'
import { detectProjectGateRecommendation } from './pipeline-model-catalog'

export async function runPipelinePreflight(
  definition: BotPipelineDefinition,
  catalog: PipelineCatalogSnapshot
): Promise<PipelinePreflightReport> {
  const usableMap = new Map(
    catalog.models.filter((m) => m.available && m.channel !== 'web').map((m) => [m.id, m])
  )
  const issues: PipelinePreflightIssue[] = []
  const hasWriteStep = pipelineHasWriteStep(definition.steps)

  if (usableMap.size === 0) {
    issues.push({
      level: 'error',
      code: 'no_models',
      message:
        '当前电脑尚未配置可用模型。请添加任意自定义 API 令牌（零 CLI 也可运行）或安装本机官方 CLI。'
    })
  }

  const projectDir = definition.projectDir.trim()
  const projectDirExists = Boolean(projectDir && (await pathExists(projectDir)))
  if (!projectDirExists) {
    issues.push({
      level: 'error',
      code: 'missing_project_dir',
      message: '请先选择有效的目标工作目录。'
    })
  }

  const gitState = projectDirExists
    ? await inspectGitWorkspaceState(projectDir)
    : { isGitRepo: false, hasHeadCommit: false }

  const isolationKind = !hasWriteStep
    ? 'read-only'
    : gitState.isGitRepo && gitState.hasHeadCommit
      ? 'git-worktree'
      : 'snapshot-sandbox'

  if (hasWriteStep && isolationKind === 'snapshot-sandbox' && projectDirExists) {
    issues.push({
      level: 'warning',
      code: 'non_git_fallback',
      message:
        '目标目录不是已提交的 Git 仓库，将自动改用「快照沙箱隔离」运行，结束后仍由你审阅文件级 Diff 再应用。'
    })
  }

  const agentSteps = definition.steps.filter((step) => step.kind === 'agent')
  let readyAgentSteps = 0
  for (const step of agentSteps) {
    if (step.modelId && usableMap.has(step.modelId)) {
      readyAgentSteps += 1
    } else {
      issues.push({
        level: 'error',
        stepId: step.id,
        code: 'step_model_unavailable',
        message: `步骤「${step.name}」所选模型在当前电脑不可用，请在下拉菜单中切换至已就绪的 CLI 或自定义 API 令牌。`
      })
    }
  }

  const gateRec = await detectProjectGateRecommendation(projectDir)
  return {
    ready: issues.every((item) => item.level !== 'error'),
    hasWriteStep,
    isGitRepo: gitState.isGitRepo,
    hasHeadCommit: gitState.hasHeadCommit,
    isolationKind,
    recommendedGateCommand: gateRec.command,
    detectedStackLabel: gateRec.stackLabel,
    readyAgentSteps,
    totalAgentSteps: agentSteps.length,
    issues
  }
}
