// @vitest-environment happy-dom
import React, { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type {
  BotPipelineDefinition,
  PipelineModelOption,
  PipelineRunRecord
} from '../../../../shared/pipelines/pipeline-types'
import {
  CocoPipelineTimelineInspector,
  type PipelineInspectorTabKey
} from './CocoPipelineTimelineInspector'

const SAMPLE_PIPELINE: BotPipelineDefinition = {
  id: 'pipe-1',
  name: 'Phase 2 研发流水线',
  projectDir: 'D:/demo',
  goal: '落地时间线壳层',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  steps: [
    {
      id: 'step-code',
      name: '隔离写码',
      slotRole: 'coder',
      kind: 'agent',
      permission: 'workspace-write',
      modelId: 'codex-cli',
      description: '完成组件封装',
      prompt: '实现组件',
      inputArtifacts: [],
      outputArtifact: '02-impl.md',
      command: '',
      maxRetries: 0,
      timeoutSec: 300
    },
    {
      id: 'step-gate',
      name: 'Vitest 质检',
      slotRole: 'gate',
      kind: 'shell',
      permission: 'shell-gate',
      modelId: '',
      description: '运行单元测试',
      prompt: '',
      inputArtifacts: [],
      outputArtifact: '03-gate.log',
      command: 'pnpm test',
      maxRetries: 2,
      retryTargetStepId: 'step-code',
      timeoutSec: 120
    },
    {
      id: 'step-approve',
      name: '人工审批',
      slotRole: 'human',
      kind: 'approval',
      permission: 'human',
      modelId: '',
      description: '审阅 Diff 后应用',
      prompt: '',
      inputArtifacts: [],
      outputArtifact: '',
      command: '',
      maxRetries: 0,
      timeoutSec: 120
    }
  ]
}

const SAMPLE_MODELS: PipelineModelOption[] = [
  {
    id: 'codex-cli',
    label: 'Codex CLI',
    channel: 'cli',
    provider: 'codex',
    available: true,
    supportsWrite: true,
    modeNote: '本机 CLI'
  }
]

const SAMPLE_RUN: PipelineRunRecord = {
  id: 'run-1',
  pipelineId: 'pipe-1',
  pipelineName: 'Phase 2 研发流水线',
  goal: '落地时间线壳层',
  status: 'awaiting_approval',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_040_000,
  finishedAt: null,
  totalExecutions: 4,
  activeStepIndex: 2,
  retryCountsByGateStep: { 'step-gate': 1 },
  retryNotice: '首轮单测断言失败，已自动回退修复。',
  rejectionFeedback: null,
  artifactsDir: 'D:/demo/.artifacts',
  isolation: {
    kind: 'git-worktree',
    sourceDir: 'D:/demo',
    isolatedDir: 'D:/demo-wt',
    branchName: 'coco/pipe-1',
    cleanedUp: false
  },
  steps: [
    {
      stepId: 'step-code',
      name: '隔离写码',
      kind: 'agent',
      permission: 'workspace-write',
      modelId: 'codex-cli',
      status: 'done',
      attempt: 2,
      startedAt: 1_700_000_000_000,
      finishedAt: 1_700_000_026_000,
      durationMs: 26_000,
      exitCode: 0,
      outputArtifactPath: null,
      outputPreview: '已完成封装',
      logTail: '',
      failureClass: null,
      errorMessage: null
    },
    {
      stepId: 'step-gate',
      name: 'Vitest 质检',
      kind: 'shell',
      permission: 'shell-gate',
      modelId: '',
      status: 'done',
      attempt: 2,
      startedAt: 1_700_000_027_000,
      finishedAt: 1_700_000_032_000,
      durationMs: 5_000,
      exitCode: 0,
      outputArtifactPath: null,
      outputPreview: '全部通过',
      logTail: '',
      failureClass: null,
      errorMessage: null
    },
    {
      stepId: 'step-approve',
      name: '人工审批',
      kind: 'approval',
      permission: 'human',
      modelId: '',
      status: 'awaiting',
      attempt: 1,
      startedAt: 1_700_000_033_000,
      finishedAt: null,
      durationMs: 0,
      exitCode: null,
      outputArtifactPath: null,
      outputPreview: '',
      logTail: '',
      failureClass: null,
      errorMessage: null
    }
  ],
  diffs: [
    {
      path: 'src/shared/timeline/build-pipeline-timeline-graph.ts',
      status: 'added',
      additions: 42,
      deletions: 0,
      patch: '+export function buildPipelineTimelineGraph() {}'
    }
  ],
  failureClass: null,
  errorMessage: null
}

function Harness(props: {
  run: PipelineRunRecord | null
  onJump: (anchorId: string, node?: unknown) => void
}): React.JSX.Element {
  const [tab, setTab] = useState<PipelineInspectorTabKey>('timeline')
  return (
    <CocoPipelineTimelineInspector
      pipeline={SAMPLE_PIPELINE}
      run={props.run}
      preflight={null}
      models={SAMPLE_MODELS}
      activeTab={tab}
      onSelectTab={setTab}
      onJumpToAnchor={props.onJump}
    />
  )
}

describe('CocoPipelineTimelineInspector', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders 2-Tab 时间线|交付 with gate retry loop, diff summary, and anchor jump', () => {
    const onJump = vi.fn()
    render(<Harness run={SAMPLE_RUN} onJump={onJump} />)

    expect(screen.getByRole('tab', { name: /时间线/ })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /交付/ })).toBeTruthy()
    expect(screen.getByText('Vitest 质检 · 第 1 次')).toBeTruthy()
    expect(screen.getByText('自动回退 · 隔离写码')).toBeTruthy()
    expect(screen.getByText('Vitest 质检 · 第 2 次')).toBeTruthy()

    fireEvent.click(screen.getByText('自动回退 · 隔离写码'))
    expect(onJump).toHaveBeenCalledWith(
      'bt-step-step-code',
      expect.objectContaining({ id: 'step-gate-retry' })
    )

    fireEvent.click(screen.getByRole('tab', { name: /交付/ }))
    expect(screen.getByText('待审 Diff')).toBeTruthy()
    expect(screen.getByText('src/shared/timeline/build-pipeline-timeline-graph.ts')).toBeTruthy()
    expect(screen.getByText('+42 -0')).toBeTruthy()

    fireEvent.click(screen.getByText('src/shared/timeline/build-pipeline-timeline-graph.ts'))
    expect(onJump).toHaveBeenCalledWith('bt-delivery')
  })

  it('shows empty diff hint cleanly when run has no diffs', () => {
    const onJump = vi.fn()
    render(<Harness run={null} onJump={onJump} />)

    fireEvent.click(screen.getByRole('tab', { name: /交付/ }))
    expect(screen.getByText('就绪')).toBeTruthy()
    expect(screen.getByText('本次运行无代码改动。')).toBeTruthy()
  })
})
