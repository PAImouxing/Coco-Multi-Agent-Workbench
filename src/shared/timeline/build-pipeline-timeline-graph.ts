import type {
  BotPipelineDefinition,
  BotPipelineStep,
  PipelineRunRecord,
  PipelineRunStatus,
  PipelineStepExecutionRecord
} from '../pipelines/pipeline-types'
import { appendGateRetryNodes } from './build-pipeline-gate-retry'
import { formatTimelineClock, formatTimelineDuration, packArcLanes } from './pack-arc-lanes'
import type {
  TimelineArc,
  TimelineFilterDef,
  TimelineGraph,
  TimelineNode,
  TimelineNodeState,
  TimelineTone
} from './timeline-types'

export type BuildPipelineTimelineGraphOptions = {
  modelLabelsById?: Readonly<Record<string, string>>
}

const SLOW_STEP_THRESHOLD_MS = 24_000

function resolveStepDisplayName(
  step: BotPipelineStep,
  options?: BuildPipelineTimelineGraphOptions
): string {
  if (step.kind === 'shell') {
    return 'Shell 门禁'
  }
  if (step.kind === 'approval') {
    return '人工审批'
  }
  return options?.modelLabelsById?.[step.modelId]?.trim() || step.modelId.trim() || 'AI 代理'
}

function resolveStepAgent(step: BotPipelineStep): string {
  if (step.kind === 'shell') {
    return 'shell'
  }
  if (step.kind === 'approval') {
    return 'human'
  }
  return step.modelId.trim() || 'agent'
}

function resolveStepBody(
  step: BotPipelineStep,
  exec: PipelineStepExecutionRecord | undefined,
  fallback: string
): string {
  return (
    exec?.errorMessage?.trim() ||
    exec?.outputPreview?.trim() ||
    exec?.logTail?.trim() ||
    step.description?.trim() ||
    step.command?.trim() ||
    step.prompt?.trim() ||
    fallback
  )
}

function buildPipelineFilterDefs(nodes: readonly TimelineNode[]): TimelineFilterDef[] {
  return [
    { key: 'all', label: '全部', count: nodes.length },
    { key: 'exchange', label: '卡口与回路', count: nodes.filter((n) => n.isExchange).length },
    { key: 'error', label: '出错', count: nodes.filter((n) => n.isError).length }
  ]
}

export function buildPipelineTimelineGraph(
  pipeline: BotPipelineDefinition | null | undefined,
  run?: PipelineRunRecord | null,
  options?: BuildPipelineTimelineGraphOptions
): TimelineGraph {
  if (!pipeline) {
    return { dialect: 'pipeline', nodes: [], arcs: [], filterDefs: buildPipelineFilterDefs([]) }
  }

  const nodes: TimelineNode[] = []
  const rawArcs: TimelineArc[] = []
  const runState: PipelineRunStatus = run?.status ?? 'idle'
  const diffCount = run?.diffs.length ?? 0
  const resolvers = {
    resolveDisplayName: (step: BotPipelineStep) => resolveStepDisplayName(step, options),
    resolveAgent: resolveStepAgent,
    resolveBody: resolveStepBody
  }

  for (let stepIndex = 0; stepIndex < pipeline.steps.length; stepIndex += 1) {
    const step = pipeline.steps[stepIndex]
    const exec = run?.steps.find((item) => item.stepId === step.id)
    const retryCount = run?.retryCountsByGateStep?.[step.id] ?? 0
    const attempt = Math.max(1, exec?.attempt ?? (retryCount > 0 ? retryCount + 1 : 1))
    const durText = exec && exec.durationMs > 0 ? formatTimelineDuration(exec.durationMs) : ''
    const stepTime = formatTimelineClock(exec?.finishedAt ?? exec?.startedAt ?? undefined) || '—'
    const anchorId = `bt-step-${step.id}`

    if (step.kind === 'shell' && attempt > 1) {
      appendGateRetryNodes({
        pipeline,
        run,
        step,
        stepIndex,
        exec,
        attempt,
        durText,
        stepTime,
        runState,
        resolvers,
        nodes,
        rawArcs
      })
      continue
    }

    const isApproval = step.kind === 'approval'
    const isTerminalApproval =
      isApproval &&
      (runState === 'applied' || runState === 'kept_branch' || runState === 'discarded')
    const isAwaiting =
      !isTerminalApproval &&
      (exec?.status === 'awaiting' || (isApproval && runState === 'awaiting_approval'))
    const isCancelled =
      exec?.failureClass === 'cancelled' ||
      (runState === 'cancelled' && exec?.status !== 'done' && exec?.status !== 'failed')
    const isFailed = !isCancelled && exec?.status === 'failed'
    const isRunning = !isCancelled && !isFailed && exec?.status === 'running'
    const isSkipped = !isCancelled && !isFailed && exec?.status === 'skipped'
    const isSlow = Boolean(exec && exec.durationMs >= SLOW_STEP_THRESHOLD_MS)
    const state: TimelineNodeState = isFailed
      ? 'error'
      : isCancelled
        ? 'cancelled'
        : isAwaiting
          ? 'waiting'
          : isRunning
            ? 'running'
            : isSkipped
              ? 'skipped'
              : 'done'

    let statusText = '就绪'
    let statusTone: TimelineTone = 'muted'
    if (isAwaiting) {
      statusText = `卡口等待：审阅 ${diffCount} 文件 Diff 后决策`
      statusTone = 'warn'
    } else if (isApproval && runState === 'applied') {
      statusText = '已应用到主工作区'
      statusTone = 'ok'
    } else if (isApproval && runState === 'kept_branch') {
      statusText = '已保留分支（未合入主工作区）'
      statusTone = 'alt'
    } else if (isApproval && runState === 'discarded') {
      statusText = '已丢弃本次改动'
    } else if (isFailed) {
      statusText = `执行失败${exec?.failureClass ? ` · ${exec.failureClass}` : ''}`
      statusTone = 'err'
    } else if (isCancelled) {
      statusText = '已取消'
    } else if (isRunning) {
      statusText = '运行中'
      statusTone = 'wait'
    } else if (isSkipped) {
      statusText = '已跳过'
    } else if (exec?.status === 'done') {
      statusText = `已完成${durText ? ` · ${durText}` : ''}${attempt > 1 ? ` · ${attempt} 次` : ''}${isSlow ? ' · 慢步' : ''}`
      statusTone = isSlow ? 'alt' : 'ok'
    }

    const displayName = resolveStepDisplayName(step, options)
    nodes.push({
      id: step.id,
      anchorId,
      kind: isApproval ? 'approval' : 'step',
      track: 'trunk',
      title: step.name,
      subtitle:
        step.kind === 'shell' && typeof exec?.exitCode === 'number'
          ? `${displayName} · exit ${exec.exitCode}`
          : displayName,
      body: resolveStepBody(
        step,
        exec,
        isApproval ? '等待人工审阅变更并做出交付决策。' : '等待执行。'
      ),
      time: stepTime,
      agent: resolveStepAgent(step),
      state,
      statusText,
      statusTone,
      isExchange: isApproval || isSlow || attempt > 1,
      isError: isFailed,
      jumpLabel: isApproval && diffCount > 0 ? '直达 Diff 交付区' : undefined,
      jumpTargetId: anchorId,
      durationText: durText || undefined,
      createdAt: exec?.finishedAt ?? exec?.startedAt ?? undefined
    })
  }

  return {
    dialect: 'pipeline',
    nodes,
    arcs: packArcLanes(rawArcs),
    filterDefs: buildPipelineFilterDefs(nodes)
  }
}
