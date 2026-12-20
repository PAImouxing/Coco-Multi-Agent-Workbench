import {
  PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC,
  PIPELINE_DEFAULT_SHELL_TIMEOUT_SEC,
  type BotPipelineDefinition,
  type BotPipelineStep,
  type PipelineIsolationKind,
  type PipelineModelOption,
  type PipelineRunStatus
} from '../../../../shared/pipelines/pipeline-types'
import { pickModelForSlot } from '../../../../shared/pipelines/pipeline-templates'
import type { PipelineCustomAgentHint } from '../../../../preload/api/pipelines/pipelines-api'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export function toPipelineCustomAgentHints(
  customAgents: readonly CocoAgentEntry[]
): PipelineCustomAgentHint[] {
  const out: PipelineCustomAgentHint[] = []
  for (const item of customAgents) {
    if (item.kind === 'api' || item.kind === 'desktop') {
      continue
    }
    out.push({
      id: item.id,
      name: item.name,
      kind: item.kind,
      commandOrUrl: item.commandOrUrl
    })
  }
  return out
}

export function formatPipelineDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return ''
  }
  if (durationMs < 1000) {
    return `${Math.round(durationMs)}ms`
  }
  return `${(durationMs / 1000).toFixed(1)}s`
}

export function describePipelineRunStatus(status: PipelineRunStatus | null | undefined): string {
  switch (status) {
    case 'running':
      return '运行中（单步无状态隔离）'
    case 'awaiting_approval':
      return '待你审阅 Diff 后应用'
    case 'applied':
      return '已应用变更并清理隔离区'
    case 'kept_branch':
      return '已保留隔离分支待手动合并'
    case 'discarded':
      return '已丢弃变更并清理隔离区'
    case 'failed':
      return '执行失败（可断点续跑）'
    case 'cancelled':
      return '已手动停止（子进程树已清理）'
    default:
      return '就绪 · 手动触发'
  }
}

export function describeIsolationKind(kind: PipelineIsolationKind): string {
  if (kind === 'git-worktree') {
    return '强制隔离 Git Worktree'
  }
  if (kind === 'snapshot-sandbox') {
    return '非 Git 目录 · 快照沙箱隔离'
  }
  return '纯只读 · 零文件写入'
}

export function createAppendedPipelineStep(params: {
  preset: 'read' | 'write' | 'shell' | 'approval'
  existingSteps: readonly BotPipelineStep[]
  models: readonly PipelineModelOption[]
  recommendedGateCommand?: string | null
}): BotPipelineStep {
  const seq = params.existingSteps.length + 1
  const id = `step-${Date.now().toString(36)}-${seq}`
  const used = new Set(params.existingSteps.map((item) => item.modelId).filter(Boolean))
  const prevArtifact = params.existingSteps.at(-1)?.outputArtifact

  if (params.preset === 'read') {
    return {
      id,
      kind: 'agent',
      permission: 'read-only',
      slotRole: 'reviewer',
      name: `只读分析步 #${seq}`,
      description: '上下文清零，仅只读核查并落盘评审契约。',
      modelId: pickModelForSlot('reviewer', params.models, used),
      prompt: '请只读审查上一步契约与目标目录，指出风险、边界漏洞并输出结构化结论，禁止修改文件。',
      inputArtifacts: prevArtifact ? [prevArtifact] : [],
      outputArtifact: `0${seq}-review.md`,
      timeoutSec: PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC
    }
  }

  if (params.preset === 'write') {
    return {
      id,
      kind: 'agent',
      permission: 'workspace-write',
      slotRole: 'coder',
      name: `隔离写码步 #${seq}`,
      description: '强制在隔离 Worktree / 快照沙箱内改代码，不触碰原工作目录。',
      modelId: pickModelForSlot('coder', params.models, used),
      prompt: '请严格依据上一步契约在当前隔离工作区内实施代码改动并总结修改点。',
      inputArtifacts: prevArtifact ? [prevArtifact] : [],
      outputArtifact: `0${seq}-impl.md`,
      timeoutSec: PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC
    }
  }

  if (params.preset === 'shell') {
    const lastWriteStep = params.existingSteps
      .toReversed()
      .find((item) => item.permission === 'workspace-write')
    return {
      id,
      kind: 'shell',
      permission: 'shell-gate',
      slotRole: 'gate',
      name: `Shell 质检门禁 #${seq}`,
      description: '零 Token 机械质检；失败时自动截断报错回退上一写码步修复（硬上限 2 次）。',
      modelId: '',
      prompt: '',
      command: params.recommendedGateCommand?.trim() || '',
      retryTargetStepId: lastWriteStep?.id,
      maxRetries: 2,
      inputArtifacts: [],
      outputArtifact: `0${seq}-gate.log`,
      timeoutSec: PIPELINE_DEFAULT_SHELL_TIMEOUT_SEC
    }
  }

  return {
    id,
    kind: 'approval',
    permission: 'human',
    slotRole: 'human',
    name: `人工审阅 Diff #${seq}`,
    description: '暂停流水线等待你审阅隔离 Diff 与产物契约，再决定应用或打回。',
    modelId: '',
    prompt: '',
    inputArtifacts: prevArtifact ? [prevArtifact] : [],
    outputArtifact: `0${seq}-signoff.json`,
    timeoutSec: 0
  }
}

export function buildPipelinePreflightSignature(pipeline: BotPipelineDefinition | null): string {
  if (!pipeline) {
    return ''
  }
  const stepsSig = pipeline.steps
    .map((step) =>
      [step.id, step.kind, step.permission, step.modelId, step.command ?? ''].join('\u001f')
    )
    .join('\u001e')
  return `${pipeline.id}\u001d${pipeline.projectDir}\u001d${stepsSig}`
}

export function splitPipelineModelGroups(models: readonly PipelineModelOption[]): {
  cliModels: PipelineModelOption[]
  apiModels: PipelineModelOption[]
  webModels: PipelineModelOption[]
} {
  const cliModels: PipelineModelOption[] = []
  const apiModels: PipelineModelOption[] = []
  const webModels: PipelineModelOption[] = []
  for (const item of models) {
    if (item.channel === 'web') {
      webModels.push(item)
    } else if (item.channel === 'api-token') {
      apiModels.push(item)
    } else {
      cliModels.push(item)
    }
  }
  return { cliModels, apiModels, webModels }
}
