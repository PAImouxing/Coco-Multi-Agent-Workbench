import { describe, expect, it } from 'vitest'
import {
  advancePipelineAfterStep,
  createInitialPipelineRun,
  markStepRunning,
  prepareRejectBackToWriteStep,
  prepareResumeFromFailedStep,
  validatePipelineDefinition
} from './pipeline-state-machine'
import { autoBindPipelineModels, createPipelineFromTemplate } from './pipeline-templates'
import {
  clampPipelineTimeout,
  PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC,
  PIPELINE_DEFAULT_SHELL_TIMEOUT_SEC,
  PIPELINE_MAX_AGENT_TIMEOUT_SEC,
  PIPELINE_MAX_SHELL_TIMEOUT_SEC,
  PIPELINE_MAX_STEPS,
  type PipelineModelOption
} from './pipeline-types'

const apiOnlyModels: PipelineModelOption[] = [
  {
    id: 'api:t1:deepseek-reasoner',
    label: 'DeepSeek R1',
    channel: 'api-token',
    provider: 'openai-compatible',
    tokenId: 't1',
    tokenProvider: 'openai-compatible',
    modelName: 'deepseek-reasoner',
    available: true,
    supportsWrite: true,
    modeNote: 'API 令牌'
  },
  {
    id: 'api:t1:deepseek-chat',
    label: 'DeepSeek V3',
    channel: 'api-token',
    provider: 'openai-compatible',
    tokenId: 't1',
    tokenProvider: 'openai-compatible',
    modelName: 'deepseek-chat',
    available: true,
    supportsWrite: true,
    modeNote: 'API 令牌'
  },
  {
    id: 'web:deepseek',
    label: 'DeepSeek Web',
    channel: 'web',
    provider: 'web',
    available: false,
    supportsWrite: false,
    disabledReason: '防封红线',
    modeNote: '网页端禁用'
  }
]

describe('pipeline-templates & pipeline-state-machine', () => {
  it('auto-binds role slots on a clean Windows machine with API tokens only and ignores web agents', () => {
    const pipeline = createPipelineFromTemplate({
      id: 'p-1',
      templateId: 'plan-code-gate-review',
      projectDir: 'C:\\Users\\Demo\\Projects\\demo',
      goal: '实现功能',
      models: apiOnlyModels
    })

    expect(pipeline.steps).toHaveLength(4)
    expect(pipeline.steps[0].modelId).toBe('api:t1:deepseek-reasoner')
    expect(pipeline.steps[1].modelId).toBe('api:t1:deepseek-chat')

    const rebound = autoBindPipelineModels(pipeline.steps, [apiOnlyModels[1], apiOnlyModels[2]])
    expect(rebound[0].modelId).toBe('api:t1:deepseek-chat')
    expect(rebound[1].modelId).toBe('api:t1:deepseek-chat')
  })

  it('loops back to write step on shell gate failure up to maxRetries=2 then circuit-breaks', () => {
    const definition = createPipelineFromTemplate({
      id: 'p-gate',
      templateId: 'plan-code-gate-review',
      projectDir: 'C:\\Users\\Demo\\Projects\\demo',
      goal: '修复单测',
      models: apiOnlyModels,
      recommendedGateCommand: 'npm test'
    })

    let run = createInitialPipelineRun({
      runId: 'run-1',
      definition,
      artifactsDir: 'C:\\Temp\\run-1',
      isolation: {
        kind: 'git-worktree',
        sourceDir: definition.projectDir,
        isolatedDir: 'C:\\Temp\\wt-1',
        branchName: 'feat/coco-pipe-1',
        cleanedUp: false
      }
    })

    // Step 0 (plan) -> Step 1 (write) -> Step 2 (shell gate)
    run = markStepRunning(run, 0)
    let next = advancePipelineAfterStep({
      run,
      definition,
      stepIndex: 0,
      outcome: { ok: true, durationMs: 100 }
    })
    expect(next.action).toBe('run-step')
    run = markStepRunning(next.run, 1)
    next = advancePipelineAfterStep({
      run,
      definition,
      stepIndex: 1,
      outcome: { ok: true, durationMs: 200 }
    })
    expect(next.action).toBe('run-step')

    // Gate fail #1 -> retry back to step 1 (1/2)
    run = markStepRunning(next.run, 2)
    next = advancePipelineAfterStep({
      run,
      definition,
      stepIndex: 2,
      outcome: {
        ok: false,
        failureClass: 'gate_failed',
        errorMessage: 'test failed #1',
        durationMs: 50,
        logTail: 'FAIL 1'
      }
    })
    expect(next.action).toBe('run-step')
    if (next.action === 'run-step') {
      expect(next.stepIndex).toBe(1)
    }
    expect(next.run.retryCountsByGateStep['step-3']).toBe(1)

    // Gate fail #2 -> retry back to step 1 (2/2)
    run = markStepRunning(next.run, 2)
    next = advancePipelineAfterStep({
      run,
      definition,
      stepIndex: 2,
      outcome: {
        ok: false,
        failureClass: 'gate_failed',
        errorMessage: 'test failed #2',
        durationMs: 50
      }
    })
    expect(next.action).toBe('run-step')
    expect(next.run.retryCountsByGateStep['step-3']).toBe(2)

    // Gate fail #3 -> hard circuit break (no 3rd retry)
    run = markStepRunning(next.run, 2)
    next = advancePipelineAfterStep({
      run,
      definition,
      stepIndex: 2,
      outcome: {
        ok: false,
        failureClass: 'gate_failed',
        errorMessage: 'test failed #3',
        durationMs: 50
      }
    })
    expect(next.action).toBe('finish')
    expect(next.run.status).toBe('failed')
    expect(next.run.failureClass).toBe('gate_failed')

    // Resume from failed step preserves step 0 & 1 and restarts at step 2
    const resumed = prepareResumeFromFailedStep(next.run)
    expect(resumed?.stepIndex).toBe(2)
    expect(resumed?.run.steps[0].status).toBe('done')
    expect(resumed?.run.steps[2].status).toBe('idle')
  })

  it('pauses at human approval gate and supports rejection back to write step', () => {
    const definition = createPipelineFromTemplate({
      id: 'p-approve',
      templateId: 'plan-code-gate-review',
      projectDir: 'C:\\Users\\Demo\\Projects\\demo',
      goal: '加功能',
      models: apiOnlyModels
    })

    let run = createInitialPipelineRun({
      runId: 'run-2',
      definition,
      artifactsDir: 'C:\\Temp\\run-2',
      isolation: {
        kind: 'snapshot-sandbox',
        sourceDir: definition.projectDir,
        isolatedDir: 'C:\\Temp\\snap-2',
        branchName: null,
        cleanedUp: false
      }
    })

    run = markStepRunning(run, 2)
    const awaiting = advancePipelineAfterStep({
      run,
      definition,
      stepIndex: 2,
      outcome: { ok: true, skipped: true, durationMs: 1 }
    })
    expect(awaiting.action).toBe('await-approval')
    expect(awaiting.run.status).toBe('awaiting_approval')
    expect(awaiting.run.steps[3].status).toBe('awaiting')

    const rejected = prepareRejectBackToWriteStep(awaiting.run, definition, '请补充边界校验')
    expect(rejected?.stepIndex).toBe(1)
    expect(rejected?.run.rejectionFeedback).toBe('请补充边界校验')
  })

  it('enforces max step cap', () => {
    const base = createPipelineFromTemplate({
      id: 'p-cap',
      templateId: 'dual-review',
      projectDir: 'C:\\Demo',
      models: apiOnlyModels
    })
    const tooMany = {
      ...base,
      steps: Array.from({ length: PIPELINE_MAX_STEPS + 1 }, (_, i) => ({
        ...base.steps[0],
        id: `s-${i}`
      }))
    }
    expect(validatePipelineDefinition(tooMany).join(' ')).toContain(String(PIPELINE_MAX_STEPS))
  })

  it('clamps pipeline step timeouts across approval, agent, and shell boundaries', () => {
    expect(clampPipelineTimeout('approval', 120)).toBe(0)
    expect(clampPipelineTimeout('approval', Number.NaN)).toBe(0)

    expect(clampPipelineTimeout('agent', 3)).toBe(10)
    expect(clampPipelineTimeout('agent', 99999)).toBe(PIPELINE_MAX_AGENT_TIMEOUT_SEC)
    expect(clampPipelineTimeout('agent', Number.NaN)).toBe(PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC)
    expect(clampPipelineTimeout('agent', Number.POSITIVE_INFINITY)).toBe(
      PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC
    )
    expect(clampPipelineTimeout('agent', undefined)).toBe(PIPELINE_DEFAULT_AGENT_TIMEOUT_SEC)
    expect(clampPipelineTimeout('agent', 42.9)).toBe(42)

    expect(clampPipelineTimeout('shell', 5)).toBe(10)
    expect(clampPipelineTimeout('shell', 99999)).toBe(PIPELINE_MAX_SHELL_TIMEOUT_SEC)
    expect(clampPipelineTimeout('shell', Number.NaN)).toBe(PIPELINE_DEFAULT_SHELL_TIMEOUT_SEC)
    expect(clampPipelineTimeout('shell', 180.7)).toBe(180)
  })
})
