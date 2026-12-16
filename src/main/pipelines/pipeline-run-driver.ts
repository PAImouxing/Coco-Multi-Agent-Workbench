import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { CustomApiTokenStore } from '../api-tokens/custom-api-token-store'
import {
  advancePipelineAfterStep,
  markStepRunning,
  type StepOutcomeInput
} from '../../shared/pipelines/pipeline-state-machine'
import {
  clampPipelineTimeout,
  type BotPipelineDefinition,
  type PipelineModelOption,
  type PipelineRunRecord
} from '../../shared/pipelines/pipeline-types'
import type { PipelineFetchImpl } from './pipeline-api-executor'
import { collectIsolationDiffs } from './pipeline-isolation'
import { runPipelineShellGate } from './pipeline-shell-executor'
import {
  buildPipelineStepPrompt,
  executePipelineAgentStep,
  type PipelineAgentStepRunner
} from './pipeline-step-runner'

export async function drivePipelineRunLoop(params: {
  initialRun: PipelineRunRecord
  definition: BotPipelineDefinition
  startIndex: number
  models: readonly PipelineModelOption[]
  activeControllers: Map<string, AbortController>
  tokenStore: CustomApiTokenStore
  fetchImpl?: PipelineFetchImpl
  customAgentRunner?: PipelineAgentStepRunner
  onRunUpdate: (run: PipelineRunRecord) => Promise<void> | void
}): Promise<void> {
  const {
    initialRun,
    definition,
    startIndex,
    models,
    activeControllers,
    tokenStore,
    fetchImpl,
    customAgentRunner,
    onRunUpdate
  } = params
  const controller = new AbortController()
  activeControllers.set(initialRun.id, controller)
  const modelMap = new Map(models.map((item) => [item.id, item]))
  let run = initialRun
  let stepIndex = startIndex

  try {
    while (stepIndex >= 0 && stepIndex < definition.steps.length) {
      const step = definition.steps[stepIndex]
      if (step.kind === 'approval') {
        const diffs = run.isolation ? await collectIsolationDiffs(run.isolation) : []
        run = {
          ...run,
          status: 'awaiting_approval',
          activeStepIndex: stepIndex,
          diffs,
          updatedAt: Date.now(),
          steps: run.steps.map((item, idx) =>
            idx === stepIndex ? { ...item, status: 'awaiting', startedAt: Date.now() } : item
          )
        }
        await onRunUpdate(run)
        return
      }

      run = markStepRunning(run, stepIndex)
      await onRunUpdate(run)
      const workDir = run.isolation?.isolatedDir || definition.projectDir
      let outcome: StepOutcomeInput

      if (step.kind === 'shell') {
        const shellRes = await runPipelineShellGate({
          command: step.command ?? '',
          cwd: workDir,
          timeoutSec: clampPipelineTimeout('shell', step.timeoutSec),
          signal: controller.signal
        })
        const logPath = join(run.artifactsDir, step.outputArtifact)
        await writeFile(logPath, shellRes.logTail, 'utf8')
        outcome = shellRes.ok
          ? {
              ok: true,
              skipped: shellRes.skipped,
              exitCode: shellRes.exitCode,
              durationMs: shellRes.durationMs,
              outputArtifactPath: logPath,
              outputPreview: shellRes.logTail.slice(0, 2000),
              logTail: shellRes.logTail
            }
          : {
              ok: false,
              failureClass: shellRes.cancelled
                ? 'cancelled'
                : shellRes.timedOut
                  ? 'timeout'
                  : 'gate_failed',
              errorMessage: shellRes.errorMessage ?? '门禁未通过',
              exitCode: shellRes.exitCode,
              durationMs: shellRes.durationMs,
              outputArtifactPath: logPath,
              logTail: shellRes.logTail
            }
      } else {
        const model = modelMap.get(step.modelId)
        outcome =
          !model || !model.available || model.channel === 'web'
            ? {
                ok: false,
                failureClass: 'cli_missing',
                errorMessage: `步骤「${step.name}」的模型在当前电脑不可用，请切换其他已就绪模型后重试。`,
                durationMs: 0
              }
            : await executePipelineAgentStep({
                step,
                model,
                workDir,
                artifactsDir: run.artifactsDir,
                prompt: await buildPipelineStepPrompt({
                  definition,
                  step,
                  run,
                  artifactsDir: run.artifactsDir
                }),
                signal: controller.signal,
                tokenStore,
                fetchImpl,
                customAgentRunner
              })
      }

      const transition = advancePipelineAfterStep({ run, definition, stepIndex, outcome })
      run = transition.run
      // Why: skip git diff scans after read-only analysis and pure shell-gate steps; still collect after write steps or on entering approval.
      if (
        run.isolation &&
        run.isolation.kind !== 'read-only' &&
        (step.permission === 'workspace-write' || transition.action === 'await-approval')
      ) {
        run = { ...run, diffs: await collectIsolationDiffs(run.isolation) }
      }
      await onRunUpdate(run)
      if (transition.action === 'run-step') {
        stepIndex = transition.stepIndex
        continue
      }
      return
    }
  } catch (error) {
    run = {
      ...run,
      status: 'failed',
      failureClass: 'agent_error',
      errorMessage: error instanceof Error ? error.message : String(error),
      finishedAt: Date.now(),
      updatedAt: Date.now()
    }
    await onRunUpdate(run)
  } finally {
    activeControllers.delete(initialRun.id)
  }
}
