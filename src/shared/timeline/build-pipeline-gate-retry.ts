import {
  PIPELINE_MAX_GATE_RETRIES,
  type BotPipelineDefinition,
  type BotPipelineStep,
  type PipelineRunRecord,
  type PipelineRunStatus,
  type PipelineStepExecutionRecord
} from '../pipelines/pipeline-types'
import { formatTimelineClock, formatTimelineDuration } from './pack-arc-lanes'
import type { TimelineArc, TimelineNode, TimelineNodeState, TimelineTone } from './timeline-types'

export type PipelineStepDisplayResolvers = {
  resolveDisplayName: (step: BotPipelineStep) => string
  resolveAgent: (step: BotPipelineStep) => string
  resolveBody: (
    step: BotPipelineStep,
    exec: PipelineStepExecutionRecord | undefined,
    fallback: string
  ) => string
}

export function appendGateRetryNodes(params: {
  pipeline: BotPipelineDefinition
  run: PipelineRunRecord | null | undefined
  step: BotPipelineStep
  stepIndex: number
  exec: PipelineStepExecutionRecord | undefined
  attempt: number
  durText: string
  stepTime: string
  runState: PipelineRunStatus
  resolvers: PipelineStepDisplayResolvers
  nodes: TimelineNode[]
  rawArcs: TimelineArc[]
}): void {
  const { pipeline, run, step, stepIndex, exec, attempt, durText, stepTime, runState, resolvers } =
    params
  const anchorId = `bt-step-${step.id}`
  const retryTargetStep =
    (step.retryTargetStepId
      ? pipeline.steps.find((c) => c.id === step.retryTargetStepId)
      : undefined) ??
    pipeline.steps
      .slice(0, stepIndex)
      .toReversed()
      .find((c) => c.kind === 'agent')
  const retryTargetExec = retryTargetStep
    ? run?.steps.find((item) => item.stepId === retryTargetStep.id)
    : undefined
  const maxRetries = Math.max(1, step.maxRetries || PIPELINE_MAX_GATE_RETRIES)
  const retryDisplayName = retryTargetStep
    ? resolvers.resolveDisplayName(retryTargetStep)
    : 'AI 代理'
  const retryAnchorId = retryTargetStep ? `bt-step-${retryTargetStep.id}` : anchorId
  const retryDurText =
    retryTargetExec && retryTargetExec.durationMs > 0
      ? formatTimelineDuration(retryTargetExec.durationMs)
      : ''

  const failIdx = params.nodes.length
  params.nodes.push({
    id: `${step.id}-fail`,
    anchorId,
    kind: 'gate-fail',
    track: 'trunk',
    title: `${step.name} · 第 1 次`,
    subtitle: `Shell 门禁 · ${exec?.failureClass ?? 'gate_failed'}`,
    body:
      run?.retryNotice?.trim() ||
      exec?.errorMessage?.trim() ||
      '门禁未通过，已回传错误尾段触发定点修复。',
    time: stepTime,
    agent: 'shell',
    state: 'error',
    statusText: `门禁拦截 · 触发回路 (${attempt - 1}/${maxRetries})`,
    statusTone: 'err',
    isExchange: true,
    isError: true,
    jumpTargetId: anchorId,
    createdAt: exec?.startedAt ?? undefined
  })

  const retryIdx = params.nodes.length
  const retryState: TimelineNodeState =
    retryTargetExec?.status === 'running'
      ? 'running'
      : retryTargetExec?.status === 'failed'
        ? 'error'
        : retryTargetExec?.status === 'done'
          ? 'done'
          : 'waiting'
  const retryStatusText =
    retryState === 'running'
      ? `修复中 · 第 ${attempt} 次`
      : retryState === 'error'
        ? `修复失败 · 第 ${attempt} 次`
        : retryState === 'waiting'
          ? `等待修复 · 第 ${attempt} 次`
          : retryDurText
            ? `修复完成 · ${retryDurText}`
            : `修复重试 · 第 ${attempt} 次`
  params.nodes.push({
    id: `${step.id}-retry`,
    anchorId: retryAnchorId,
    kind: 'retry-fix',
    track: 'trunk',
    title: `自动回退 · ${retryTargetStep ? retryTargetStep.name : '修复重试'}`,
    subtitle: `${retryDisplayName} · 第 ${attempt} 次尝试`,
    body: '仅传入报错尾段在隔离环境内定点修补并重跑校验。',
    time:
      formatTimelineClock(retryTargetExec?.finishedAt ?? retryTargetExec?.startedAt ?? undefined) ||
      stepTime,
    agent: retryTargetStep ? resolvers.resolveAgent(retryTargetStep) : 'agent',
    state: retryState,
    statusText: retryStatusText,
    statusTone: retryState === 'error' ? 'err' : retryState === 'running' ? 'wait' : 'warn',
    isExchange: true,
    isError: retryState === 'error',
    jumpTargetId: retryAnchorId,
    jumpLabel: '定位修复步',
    durationText: retryState === 'done' && retryDurText ? retryDurText : undefined,
    createdAt: retryTargetExec?.startedAt ?? exec?.startedAt ?? undefined
  })

  params.rawArcs.push({
    id: `arc-retry-${step.id}`,
    kind: 'retry',
    fromIdx: failIdx,
    toIdx: retryIdx,
    fromNodeId: `${step.id}-fail`,
    toNodeId: `${step.id}-retry`,
    agent: retryTargetStep ? resolvers.resolveAgent(retryTargetStep) : 'shell',
    durationText: `重试 ${attempt - 1}/${maxRetries}`,
    tone: 'warn',
    lane: 0,
    progress: retryState === 'done' ? 'complete' : 'opening'
  })

  const isPassCancelled =
    exec?.failureClass === 'cancelled' ||
    (runState === 'cancelled' && exec?.status !== 'done' && exec?.status !== 'failed')
  const passState: TimelineNodeState = isPassCancelled
    ? 'cancelled'
    : exec?.status === 'failed'
      ? 'error'
      : exec?.status === 'running'
        ? 'running'
        : exec?.status === 'done'
          ? 'done'
          : 'waiting'
  const passStatusTone: TimelineTone =
    passState === 'error'
      ? 'err'
      : passState === 'cancelled'
        ? 'muted'
        : passState === 'running' || passState === 'waiting'
          ? 'wait'
          : 'ok'
  const passStatusText =
    passState === 'error'
      ? '复检失败'
      : passState === 'cancelled'
        ? '已取消'
        : passState === 'running'
          ? '校验中'
          : passState === 'waiting'
            ? '等待复检'
            : durText
              ? `通过 · ${durText}`
              : '通过'

  params.nodes.push({
    id: `${step.id}-pass`,
    anchorId,
    kind: 'gate-pass',
    track: 'trunk',
    title: `${step.name} · 第 ${attempt} 次`,
    subtitle: `Shell 门禁${typeof exec?.exitCode === 'number' ? ` · exit ${exec.exitCode}` : ''}`,
    body: resolvers.resolveBody(step, exec, '门禁复检完成。'),
    time: stepTime,
    agent: 'shell',
    state: passState,
    statusText: passStatusText,
    statusTone: passStatusTone,
    isExchange: true,
    isError: passState === 'error',
    jumpTargetId: anchorId,
    durationText: durText || undefined,
    createdAt: exec?.finishedAt ?? exec?.startedAt ?? undefined
  })
}
