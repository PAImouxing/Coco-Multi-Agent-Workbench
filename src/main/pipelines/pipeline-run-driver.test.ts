import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  BotPipelineDefinition,
  PipelineModelOption,
  PipelineRunRecord
} from '../../shared/pipelines/pipeline-types'
import { CustomApiTokenStore } from '../api-tokens/custom-api-token-store'

const collectIsolationDiffsMock = vi.hoisted(() => vi.fn(async () => []))

vi.mock('./pipeline-isolation', () => ({
  collectIsolationDiffs: collectIsolationDiffsMock
}))

import { drivePipelineRunLoop } from './pipeline-run-driver'

describe('drivePipelineRunLoop diff collection optimization', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    collectIsolationDiffsMock.mockClear()
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('skips collectIsolationDiffs on read-only and shell-gate steps while keeping it on write and approval steps', async () => {
    const workDir = await mkdtemp(join(tmpdir(), 'coco-driver-work-'))
    const artifactsDir = await mkdtemp(join(tmpdir(), 'coco-driver-art-'))
    tempDirs.push(workDir, artifactsDir)

    const now = Date.now()
    const definition: BotPipelineDefinition = {
      id: 'pipe-diff-opt',
      name: 'Diff 跳过测谎仪',
      projectDir: workDir,
      goal: '验证只读步和门禁步跳过全量 Diff 扫描',
      createdAt: now,
      updatedAt: now,
      steps: [
        {
          id: 'step-plan',
          kind: 'agent',
          permission: 'read-only',
          slotRole: 'planner',
          name: '规划',
          description: '只读规划',
          modelId: 'cli:codex:default',
          prompt: 'plan',
          inputArtifacts: [],
          outputArtifact: '01-plan.md',
          timeoutSec: 30
        },
        {
          id: 'step-code',
          kind: 'agent',
          permission: 'workspace-write',
          slotRole: 'coder',
          name: '编码',
          description: '写入代码',
          modelId: 'cli:codex:default',
          prompt: 'code',
          inputArtifacts: ['01-plan.md'],
          outputArtifact: '02-code.md',
          timeoutSec: 30
        },
        {
          id: 'step-gate',
          kind: 'shell',
          permission: 'shell-gate',
          slotRole: 'gate',
          name: '门禁',
          description: '只读验证命令',
          modelId: '',
          command: 'node -e "process.exit(0)"',
          prompt: '',
          inputArtifacts: [],
          outputArtifact: '03-gate.log',
          timeoutSec: 30
        },
        {
          id: 'step-review',
          kind: 'agent',
          permission: 'read-only',
          slotRole: 'reviewer',
          name: '审查',
          description: '只读交叉审查',
          modelId: 'cli:codex:default',
          prompt: 'review',
          inputArtifacts: ['02-code.md', '03-gate.log'],
          outputArtifact: '04-review.md',
          timeoutSec: 30
        },
        {
          id: 'step-approval',
          kind: 'approval',
          permission: 'human',
          slotRole: 'human',
          name: '审批',
          description: '人工审批',
          modelId: '',
          prompt: '',
          inputArtifacts: [],
          outputArtifact: '',
          timeoutSec: 0
        }
      ]
    }

    const models: PipelineModelOption[] = [
      {
        id: 'cli:codex:default',
        label: 'Codex',
        channel: 'cli',
        provider: 'codex',
        cliCommand: 'codex',
        cliId: 'codex',
        available: true,
        supportsWrite: true,
        modeNote: 'mock'
      }
    ]

    const initialRun: PipelineRunRecord = {
      id: 'run-1',
      pipelineId: definition.id,
      pipelineName: definition.name,
      goal: definition.goal,
      status: 'running',
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
      totalExecutions: 0,
      activeStepIndex: 0,
      retryCountsByGateStep: {},
      retryNotice: null,
      rejectionFeedback: null,
      artifactsDir,
      isolation: {
        kind: 'snapshot-sandbox',
        sourceDir: workDir,
        isolatedDir: workDir,
        branchName: null,
        cleanedUp: false
      },
      steps: definition.steps.map((step) => ({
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
      })),
      diffs: [],
      failureClass: null,
      errorMessage: null
    }

    const diffCountsAfterStep: Record<string, number> = {}
    let latestRun = initialRun
    await drivePipelineRunLoop({
      initialRun,
      definition,
      startIndex: 0,
      models,
      activeControllers: new Map(),
      tokenStore: new CustomApiTokenStore(join(artifactsDir, 'tokens.json')),
      customAgentRunner: async ({ step }) => ({
        ok: true,
        outputText: `${step.id} done`,
        logTail: 'ok',
        exitCode: 0,
        durationMs: 1,
        failureClass: null,
        errorMessage: null
      }),
      onRunUpdate: (nextRun) => {
        latestRun = nextRun
        const finished = nextRun.steps.filter((s) => s.status === 'done')
        const lastDone = finished.at(-1)
        if (lastDone && !(lastDone.stepId in diffCountsAfterStep)) {
          diffCountsAfterStep[lastDone.stepId] = collectIsolationDiffsMock.mock.calls.length
        }
      }
    })

    expect(latestRun.status).toBe('awaiting_approval')
    // Read-only plan step: 0 diff scans.
    expect(diffCountsAfterStep['step-plan']).toBe(0)
    // Workspace-write code step: 1 diff scan.
    expect(diffCountsAfterStep['step-code']).toBe(1)
    // Shell-gate step (before read-only review): still 1 (no extra scan).
    expect(diffCountsAfterStep['step-gate']).toBe(1)
    // Entering approval right after final review step triggers the 2nd scan.
    expect(collectIsolationDiffsMock).toHaveBeenCalledTimes(2)
  })
})
