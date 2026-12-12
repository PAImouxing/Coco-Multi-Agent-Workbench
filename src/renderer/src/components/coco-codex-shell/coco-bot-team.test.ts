import { describe, expect, it } from 'vitest'
import type { PipelineModelOption } from '../../../../shared/pipelines/pipeline-types'
import {
  buildPipelinePreflightSignature,
  createAppendedPipelineStep,
  describeIsolationKind,
  describePipelineRunStatus,
  splitPipelineModelGroups,
  toPipelineCustomAgentHints
} from './coco-bot-team-helper'

const sampleModels: PipelineModelOption[] = [
  {
    id: 'cli:codex:default',
    label: 'Codex CLI',
    channel: 'cli',
    provider: 'codex',
    available: true,
    supportsWrite: true,
    modeNote: 'CLI'
  },
  {
    id: 'api:tok1:deepseek-chat',
    label: 'DeepSeek V3',
    channel: 'api-token',
    provider: 'openai-compatible',
    tokenId: 'tok1',
    modelName: 'deepseek-chat',
    available: true,
    supportsWrite: true,
    modeNote: 'API'
  },
  {
    id: 'web:ds',
    label: 'DeepSeek Web',
    channel: 'web',
    provider: 'web',
    available: false,
    supportsWrite: false,
    disabledReason: '2026 防封红线',
    modeNote: 'web'
  }
]

describe('coco-bot-team-helper', () => {
  it('groups CLI, API token, and disabled web agents cleanly', () => {
    const grouped = splitPipelineModelGroups(sampleModels)
    expect(grouped.cliModels).toHaveLength(1)
    expect(grouped.apiModels).toHaveLength(1)
    expect(grouped.webModels).toHaveLength(1)
  })

  it('appends shell gate automatically linked to previous workspace-write step', () => {
    const writeStep = createAppendedPipelineStep({
      preset: 'write',
      existingSteps: [],
      models: sampleModels
    })
    const shellStep = createAppendedPipelineStep({
      preset: 'shell',
      existingSteps: [writeStep],
      models: sampleModels,
      recommendedGateCommand: 'npm test'
    })
    expect(writeStep.permission).toBe('workspace-write')
    expect(shellStep.retryTargetStepId).toBe(writeStep.id)
    expect(shellStep.maxRetries).toBe(2)
    expect(shellStep.command).toBe('npm test')
  })

  it('maps custom agents and describes isolation & run statuses cleanly', () => {
    const hints = toPipelineCustomAgentHints([
      {
        id: 'custom-1',
        name: 'DeepSeek Web',
        kind: 'web',
        iconKind: 'custom',
        commandOrUrl: 'https://chat.deepseek.com',
        builtIn: false,
        defaultModel: 'default'
      }
    ])
    expect(hints[0]).toEqual({
      id: 'custom-1',
      name: 'DeepSeek Web',
      kind: 'web',
      commandOrUrl: 'https://chat.deepseek.com'
    })
    expect(describeIsolationKind('snapshot-sandbox')).toContain('快照沙箱')
    expect(describePipelineRunStatus('awaiting_approval')).toContain('审阅 Diff')
  })

  it('keeps preflight signature stable when only goal or name changes, and invalidates on dir/step edits', () => {
    const step = createAppendedPipelineStep({
      preset: 'write',
      existingSteps: [],
      models: sampleModels
    })
    const base = {
      id: 'pipe-1',
      name: 'Demo',
      description: '',
      projectDir: 'D:/work/app',
      goal: '初版目标',
      steps: [step],
      createdAt: 1,
      updatedAt: 1
    }
    expect(buildPipelinePreflightSignature(base)).toBe(
      buildPipelinePreflightSignature({ ...base, name: '改名', goal: '高频输入中…' })
    )
    expect(buildPipelinePreflightSignature(base)).not.toBe(
      buildPipelinePreflightSignature({ ...base, projectDir: 'D:/work/other' })
    )
    expect(buildPipelinePreflightSignature(base)).not.toBe(
      buildPipelinePreflightSignature({
        ...base,
        steps: [{ ...step, modelId: 'api:tok1:deepseek-chat' }]
      })
    )
  })
})
