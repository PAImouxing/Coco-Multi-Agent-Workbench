import {
  PIPELINE_MAX_STEPS,
  PIPELINE_MAX_TOTAL_STEP_EXECUTIONS,
  clampPipelineRetries,
  type BotPipelineDefinition,
  type PipelineFailureClass,
  type PipelineIsolationReceipt,
  type PipelineRunRecord,
  type PipelineStepExecutionRecord
} from './pipeline-types'

export type StepOutcomeInput =
  | {
      ok: true
      skipped?: boolean
      exitCode?: number | null
      durationMs: number
      outputArtifactPath?: string | null
      outputPreview?: string
      logTail?: string
    }
  | {
      ok: false
      failureClass: PipelineFailureClass
      errorMessage: string
      exitCode?: number | null
      durationMs: number
      outputArtifactPath?: string | null
      logTail?: string
    }

export type PipelineTransitionResult =
  | { action: 'run-step'; stepIndex: number; run: PipelineRunRecord }
  | { action: 'await-approval'; stepIndex: number; run: PipelineRunRecord }
  | { action: 'finish'; run: PipelineRunRecord }

export function validatePipelineDefinition(definition: BotPipelineDefinition): string[] {
  const errors: string[] = []
  if (!definition.name.trim()) {
    errors.push('流水线名称不能为空。')
  }
  if (!Array.isArray(definition.steps) || definition.steps.length === 0) {
    errors.push('流水线至少需要包含 1 个步骤。')
  }
  if (definition.steps.length > PIPELINE_MAX_STEPS) {
    errors.push(
      `单条流水线最多允许 ${PIPELINE_MAX_STEPS} 个步骤（当前 ${definition.steps.length} 个）。`
    )
  }
  const seenIds = new Set<string>()
  for (const step of definition.steps) {
    if (!step.id.trim() || seenIds.has(step.id)) {
      errors.push(`存在重复或无效的步骤 ID：${step.id || '(空)'}`)
    }
    seenIds.add(step.id)
  }
  return errors
}

export function createInitialPipelineRun(params: {
  runId: string
  definition: BotPipelineDefinition
  artifactsDir: string
  isolation: PipelineIsolationReceipt | null
  now?: number
}): PipelineRunRecord {
  const now = params.now ?? Date.now()
  const steps: PipelineStepExecutionRecord[] = params.definition.steps.map((step) => ({
    stepId: step.id,
    name: step.name,
    kind: step.kind,
    permission: step.permission,
    modelId: step.modelId,
    status: 'idle',
    attempt: 0,
    startedAt: null,
    finishedAt: null,
    durationMs: 0,
    exitCode: null,
    outputArtifactPath: null,
    outputPreview: '',
    logTail: '',
    failureClass: null,
    errorMessage: null
  }))
  return {
    id: params.runId,
    pipelineId: params.definition.id,
    pipelineName: params.definition.name,
    goal: params.definition.goal,
    status: 'running',
    createdAt: now,
    updatedAt: now,
    finishedAt: null,
    totalExecutions: 0,
    activeStepIndex: 0,
    retryCountsByGateStep: {},
    retryNotice: null,
    rejectionFeedback: null,
    artifactsDir: params.artifactsDir,
    isolation: params.isolation,
    steps,
    diffs: [],
    failureClass: null,
    errorMessage: null
  }
}

export function markStepRunning(
  run: PipelineRunRecord,
  stepIndex: number,
  now: number = Date.now()
): PipelineRunRecord {
  return {
    ...run,
    status: 'running',
    activeStepIndex: stepIndex,
    totalExecutions: run.totalExecutions + 1,
    updatedAt: now,
    failureClass: null,
    errorMessage: null,
    steps: run.steps.map((step, idx) =>
      idx === stepIndex
        ? {
            ...step,
            status: 'running' as const,
            attempt: step.attempt + 1,
            startedAt: now,
            finishedAt: null,
            failureClass: null,
            errorMessage: null
          }
        : step
    )
  }
}

export function advancePipelineAfterStep(params: {
  run: PipelineRunRecord
  definition: BotPipelineDefinition
  stepIndex: number
  outcome: StepOutcomeInput
  now?: number
}): PipelineTransitionResult {
  const { run, definition, stepIndex, outcome } = params
  const now = params.now ?? Date.now()
  const stepDef = definition.steps[stepIndex]
  if (!stepDef) {
    return { action: 'finish', run: { ...run, status: 'applied', finishedAt: now, updatedAt: now } }
  }

  if (outcome.ok) {
    const nextSteps = run.steps.map((item, idx) =>
      idx === stepIndex
        ? {
            ...item,
            status: outcome.skipped ? ('skipped' as const) : ('done' as const),
            finishedAt: now,
            durationMs: outcome.durationMs,
            exitCode: outcome.exitCode ?? 0,
            outputArtifactPath: outcome.outputArtifactPath ?? item.outputArtifactPath,
            outputPreview: outcome.outputPreview ?? item.outputPreview,
            logTail: outcome.logTail ?? item.logTail,
            failureClass: null,
            errorMessage: null
          }
        : item
    )
    const nextIndex = stepIndex + 1
    if (nextIndex >= definition.steps.length) {
      const hasDiffs = run.diffs.length > 0 || run.isolation?.kind !== 'read-only'
      const finalStatus = hasDiffs ? 'awaiting_approval' : 'applied'
      return {
        action: finalStatus === 'awaiting_approval' ? 'await-approval' : 'finish',
        stepIndex,
        run: {
          ...run,
          status: finalStatus,
          activeStepIndex: stepIndex,
          updatedAt: now,
          finishedAt: finalStatus === 'applied' ? now : null,
          steps: nextSteps
        }
      }
    }
    if (definition.steps[nextIndex].kind === 'approval') {
      return {
        action: 'await-approval',
        stepIndex: nextIndex,
        run: {
          ...run,
          status: 'awaiting_approval',
          activeStepIndex: nextIndex,
          updatedAt: now,
          steps: nextSteps.map((item, idx) =>
            idx === nextIndex ? { ...item, status: 'awaiting' as const, startedAt: now } : item
          )
        }
      }
    }
    return {
      action: 'run-step',
      stepIndex: nextIndex,
      run: {
        ...run,
        status: 'running',
        activeStepIndex: nextIndex,
        updatedAt: now,
        steps: nextSteps
      }
    }
  }

  const failedSteps = run.steps.map((item, idx) =>
    idx === stepIndex
      ? {
          ...item,
          status: 'failed' as const,
          finishedAt: now,
          durationMs: outcome.durationMs,
          exitCode: outcome.exitCode ?? null,
          outputArtifactPath: outcome.outputArtifactPath ?? item.outputArtifactPath,
          logTail: outcome.logTail ?? item.logTail,
          failureClass: outcome.failureClass,
          errorMessage: outcome.errorMessage
        }
      : item
  )

  if (
    stepDef.kind === 'shell' &&
    outcome.failureClass === 'gate_failed' &&
    stepDef.retryTargetStepId &&
    run.totalExecutions < PIPELINE_MAX_TOTAL_STEP_EXECUTIONS
  ) {
    const maxRetries = clampPipelineRetries(stepDef.maxRetries)
    const usedRetries = run.retryCountsByGateStep[stepDef.id] ?? 0
    const targetIndex = definition.steps.findIndex((s) => s.id === stepDef.retryTargetStepId)
    if (targetIndex !== -1 && targetIndex < stepIndex && usedRetries < maxRetries) {
      const nextRetryCount = usedRetries + 1
      return {
        action: 'run-step',
        stepIndex: targetIndex,
        run: {
          ...run,
          status: 'running',
          activeStepIndex: targetIndex,
          updatedAt: now,
          retryCountsByGateStep: { ...run.retryCountsByGateStep, [stepDef.id]: nextRetryCount },
          retryNotice: `门禁「${stepDef.name}」未通过，已自动回退至「${definition.steps[targetIndex].name}」修复（第 ${nextRetryCount}/${maxRetries} 次）`,
          steps: failedSteps.map((item, idx) =>
            idx >= targetIndex && idx <= stepIndex ? { ...item, status: 'idle' as const } : item
          )
        }
      }
    }
  }

  return {
    action: 'finish',
    run: {
      ...run,
      status: outcome.failureClass === 'cancelled' ? 'cancelled' : 'failed',
      activeStepIndex: stepIndex,
      updatedAt: now,
      finishedAt: now,
      failureClass: outcome.failureClass,
      errorMessage: outcome.errorMessage,
      steps: failedSteps
    }
  }
}

export { prepareRejectBackToWriteStep, prepareResumeFromFailedStep } from './pipeline-run-recovery'
