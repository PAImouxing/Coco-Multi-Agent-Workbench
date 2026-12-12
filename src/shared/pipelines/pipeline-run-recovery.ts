import type { BotPipelineDefinition, PipelineRunRecord } from './pipeline-types'

export function prepareResumeFromFailedStep(
  run: PipelineRunRecord,
  now: number = Date.now()
): { stepIndex: number; run: PipelineRunRecord } | null {
  const failedIndex = run.steps.findIndex((step) => step.status === 'failed')
  const targetIndex = failedIndex !== -1 ? failedIndex : run.activeStepIndex
  if (targetIndex < 0 || targetIndex >= run.steps.length) {
    return null
  }
  return {
    stepIndex: targetIndex,
    run: {
      ...run,
      status: 'running',
      activeStepIndex: targetIndex,
      finishedAt: null,
      failureClass: null,
      errorMessage: null,
      updatedAt: now,
      steps: run.steps.map((step, idx) =>
        idx >= targetIndex
          ? { ...step, status: 'idle' as const, failureClass: null, errorMessage: null }
          : step
      )
    }
  }
}

export function prepareRejectBackToWriteStep(
  run: PipelineRunRecord,
  definition: BotPipelineDefinition,
  feedback: string,
  now: number = Date.now()
): { stepIndex: number; run: PipelineRunRecord } | null {
  let targetIndex = -1
  for (let i = definition.steps.length - 1; i >= 0; i -= 1) {
    if (definition.steps[i].permission === 'workspace-write') {
      targetIndex = i
      break
    }
  }
  const resolvedIndex = targetIndex !== -1 ? targetIndex : 0
  return {
    stepIndex: resolvedIndex,
    run: {
      ...run,
      status: 'running',
      activeStepIndex: resolvedIndex,
      rejectionFeedback: feedback.trim() || '请按审阅意见重新调整实现。',
      finishedAt: null,
      failureClass: null,
      errorMessage: null,
      updatedAt: now,
      steps: run.steps.map((step, idx) =>
        idx >= resolvedIndex
          ? { ...step, status: 'idle' as const, failureClass: null, errorMessage: null }
          : step
      )
    }
  }
}
