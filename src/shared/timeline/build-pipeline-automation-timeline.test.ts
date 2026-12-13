import { describe, expect, it } from 'vitest'
import type { Automation } from '../automations/automation-definition'
import type {
  AutomationRun,
  AutomationRunStatus,
  AutomationRunUsage
} from '../automations/history/automation-run'
import type {
  BotPipelineDefinition,
  BotPipelineStep,
  PipelineRunRecord,
  PipelineRunStatus,
  PipelineStepExecutionRecord
} from '../pipelines/pipeline-types'
import { buildAutomationTimelineGraph, buildPipelineTimelineGraph } from './index'

function makeStep(
  overrides: Partial<BotPipelineStep> & { id: string; kind: BotPipelineStep['kind']; name: string }
): BotPipelineStep {
  return {
    permission:
      overrides.kind === 'shell'
        ? 'shell-gate'
        : overrides.kind === 'approval'
          ? 'human'
          : 'workspace-write',
    slotRole:
      overrides.kind === 'shell' ? 'gate' : overrides.kind === 'approval' ? 'human' : 'coder',
    description: '',
    modelId: overrides.kind === 'agent' ? 'cli:claude:default' : '',
    prompt: '',
    inputArtifacts: [],
    outputArtifact: '',
    timeoutSec: overrides.kind === 'approval' ? 0 : 120,
    ...overrides
  }
}

function makeStepExec(
  overrides: Partial<PipelineStepExecutionRecord> & {
    stepId: string
    kind: BotPipelineStep['kind']
    name: string
  }
): PipelineStepExecutionRecord {
  return {
    permission:
      overrides.kind === 'shell'
        ? 'shell-gate'
        : overrides.kind === 'approval'
          ? 'human'
          : 'workspace-write',
    modelId: overrides.kind === 'agent' ? 'cli:claude:default' : '',
    status: 'done',
    attempt: 1,
    startedAt: 1_700_000_000_000,
    finishedAt: 1_700_000_005_000,
    durationMs: 5_000,
    exitCode: overrides.kind === 'shell' ? 0 : null,
    outputArtifactPath: null,
    outputPreview: '',
    logTail: '',
    failureClass: null,
    errorMessage: null,
    ...overrides
  }
}

function makePipeline(steps: BotPipelineStep[]): BotPipelineDefinition {
  return {
    id: 'pipe-1',
    name: '标准研发流水线',
    projectDir: 'D:/repo',
    goal: '实现 Phase 2 时间线',
    steps,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000
  }
}

function makePipelineRun(
  overrides: Partial<PipelineRunRecord> & { status: PipelineRunStatus }
): PipelineRunRecord {
  return {
    id: 'run-1',
    pipelineId: 'pipe-1',
    pipelineName: '标准研发流水线',
    goal: '实现 Phase 2 时间线',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_010_000,
    finishedAt: null,
    totalExecutions: 1,
    activeStepIndex: 0,
    retryCountsByGateStep: {},
    retryNotice: null,
    rejectionFeedback: null,
    artifactsDir: 'D:/repo/.artifacts',
    isolation: null,
    steps: [],
    diffs: [],
    failureClass: null,
    errorMessage: null,
    ...overrides
  }
}

function makeAutomation(overrides: Partial<Automation> = {}): Automation {
  return {
    id: 'auto-1',
    name: '每日构建巡检',
    prompt: '检查构建状态并输出摘要',
    precheck: null,
    agentId: 'codex',
    projectId: 'proj-1',
    executionTargetType: 'local',
    executionTargetId: 'local',
    schedulerOwner: 'local_host_service',
    workspaceMode: 'existing',
    workspaceId: 'ws-1',
    baseBranch: 'main',
    reuseSession: false,
    timezone: 'Asia/Shanghai',
    rrule: 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0',
    dtstart: 1_700_000_000_000,
    enabled: true,
    nextRunAt: 1_700_086_400_000,
    missedRunPolicy: 'run_once_within_grace',
    missedRunGraceMinutes: 30,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides
  }
}

function makeAutomationRun(
  overrides: Partial<AutomationRun> & { id: string; status: AutomationRunStatus }
): AutomationRun {
  return {
    automationId: 'auto-1',
    title: '每日构建巡检',
    scheduledFor: 1_700_000_000_000,
    trigger: 'scheduled',
    workspaceId: 'ws-1',
    sessionKind: 'chat',
    chatSessionId: null,
    terminalSessionId: null,
    terminalPaneKey: null,
    terminalPtyId: null,
    outputSnapshot: null,
    precheckResult: null,
    usage: null,
    error: null,
    startedAt: 1_700_000_001_000,
    dispatchedAt: 1_700_000_002_000,
    createdAt: 1_700_000_000_000,
    ...overrides
  }
}

function makeUsage(overrides: Partial<AutomationRunUsage> = {}): AutomationRunUsage {
  return {
    status: 'known',
    provider: 'codex',
    model: 'gpt-5',
    inputTokens: 1000,
    outputTokens: 500,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningOutputTokens: 0,
    totalTokens: 1500,
    estimatedCostUsd: 0.01,
    estimatedCostSource: 'api_equivalent',
    providerSessionId: 'ps-1',
    attribution: 'provider_session_time_window',
    collectedAt: 1_700_000_020_000,
    unavailableReason: null,
    unavailableMessage: null,
    ...overrides
  }
}

describe('buildPipelineTimelineGraph', () => {
  it('returns empty pipeline graph with zeroed filterDefs on nullish pipeline', () => {
    const graph = buildPipelineTimelineGraph(null)
    expect(graph).toEqual({
      dialect: 'pipeline',
      nodes: [],
      arcs: [],
      filterDefs: [
        { key: 'all', label: '全部', count: 0 },
        { key: 'exchange', label: '卡口与回路', count: 0 },
        { key: 'error', label: '出错', count: 0 }
      ]
    })
  })

  it('maps all 8 PipelineRunStatus states accurately including approval diffs and cancelled preservation', () => {
    const steps = [
      makeStep({ id: 'code', kind: 'agent', name: '编写代码', modelId: 'cli:claude:default' }),
      makeStep({ id: 'approve', kind: 'approval', name: '人工交付审批' })
    ]
    const pipeline = makePipeline(steps)
    const modelLabelsById = { 'cli:claude:default': 'Claude Code' }

    // 1. idle
    const idleGraph = buildPipelineTimelineGraph(pipeline, null, { modelLabelsById })
    expect(idleGraph.nodes[0].statusText).toBe('就绪')
    expect(idleGraph.nodes[0].statusTone).toBe('muted')
    expect(idleGraph.nodes[0].time).toBe('—')
    expect(idleGraph.nodes[0].subtitle).toBe('Claude Code')

    // 2. running
    const runningGraph = buildPipelineTimelineGraph(
      pipeline,
      makePipelineRun({
        status: 'running',
        steps: [
          makeStepExec({ stepId: 'code', kind: 'agent', name: '编写代码', status: 'running' })
        ]
      })
    )
    expect(runningGraph.nodes[0].state).toBe('running')
    expect(runningGraph.nodes[0].statusText).toBe('运行中')
    expect(runningGraph.nodes[0].statusTone).toBe('wait')

    // 3. awaiting_approval with diffs
    const awaitingGraph = buildPipelineTimelineGraph(
      pipeline,
      makePipelineRun({
        status: 'awaiting_approval',
        steps: [
          makeStepExec({ stepId: 'code', kind: 'agent', name: '编写代码', status: 'done' }),
          makeStepExec({
            stepId: 'approve',
            kind: 'approval',
            name: '人工交付审批',
            status: 'awaiting'
          })
        ],
        diffs: [
          { path: 'a.ts', status: 'modified', additions: 10, deletions: 2, patch: '' },
          { path: 'b.ts', status: 'added', additions: 20, deletions: 0, patch: '' }
        ]
      })
    )
    expect(awaitingGraph.nodes[1].kind).toBe('approval')
    expect(awaitingGraph.nodes[1].state).toBe('waiting')
    expect(awaitingGraph.nodes[1].statusText).toBe('卡口等待：审阅 2 文件 Diff 后决策')
    expect(awaitingGraph.nodes[1].jumpLabel).toBe('直达 Diff 交付区')
    expect(awaitingGraph.nodes[1].isExchange).toBe(true)
    expect(awaitingGraph.filterDefs).toEqual([
      { key: 'all', label: '全部', count: 2 },
      { key: 'exchange', label: '卡口与回路', count: 1 },
      { key: 'error', label: '出错', count: 0 }
    ])

    // 4. applied / 5. kept_branch / 6. discarded
    const appliedGraph = buildPipelineTimelineGraph(
      pipeline,
      makePipelineRun({ status: 'applied' })
    )
    expect(appliedGraph.nodes[1].statusText).toBe('已应用到主工作区')
    expect(appliedGraph.nodes[1].statusTone).toBe('ok')

    const keptGraph = buildPipelineTimelineGraph(
      pipeline,
      makePipelineRun({ status: 'kept_branch' })
    )
    expect(keptGraph.nodes[1].statusText).toBe('已保留分支（未合入主工作区）')
    expect(keptGraph.nodes[1].statusTone).toBe('alt')

    const discardedGraph = buildPipelineTimelineGraph(
      pipeline,
      makePipelineRun({ status: 'discarded' })
    )
    expect(discardedGraph.nodes[1].statusText).toBe('已丢弃本次改动')
    expect(discardedGraph.nodes[1].statusTone).toBe('muted')

    // 7. failed
    const failedGraph = buildPipelineTimelineGraph(
      pipeline,
      makePipelineRun({
        status: 'failed',
        steps: [
          makeStepExec({
            stepId: 'code',
            kind: 'agent',
            name: '编写代码',
            status: 'failed',
            failureClass: 'timeout',
            errorMessage: '执行超时'
          })
        ]
      })
    )
    expect(failedGraph.nodes[0].state).toBe('error')
    expect(failedGraph.nodes[0].isError).toBe(true)
    expect(failedGraph.nodes[0].statusText).toBe('执行失败 · timeout')
    expect(failedGraph.filterDefs[2]).toEqual({ key: 'error', label: '出错', count: 1 })

    // 8. cancelled (completed step stays done, uncompleted step becomes cancelled)
    const cancelledGraph = buildPipelineTimelineGraph(
      pipeline,
      makePipelineRun({
        status: 'cancelled',
        steps: [
          makeStepExec({ stepId: 'code', kind: 'agent', name: '编写代码', status: 'done' }),
          makeStepExec({
            stepId: 'approve',
            kind: 'approval',
            name: '人工交付审批',
            status: 'idle'
          })
        ]
      })
    )
    expect(cancelledGraph.nodes[0].state).toBe('done')
    expect(cancelledGraph.nodes[1].state).toBe('cancelled')
    expect(cancelledGraph.nodes[1].statusText).toBe('已取消')
  })

  it('expands shell gate retry loop into 3 nodes and 1 retry arc without fabricating duration', () => {
    const steps = [
      makeStep({ id: 'coder', kind: 'agent', name: '代码实现', modelId: 'cli:codex:default' }),
      makeStep({
        id: 'gate',
        kind: 'shell',
        name: 'Vitest 门禁',
        command: 'pnpm test',
        maxRetries: 2
      })
    ]
    const pipeline = makePipeline(steps)
    const run = makePipelineRun({
      status: 'running',
      retryCountsByGateStep: { gate: 1 },
      retryNotice: '断言失败：expected 1 to be 2',
      steps: [
        makeStepExec({
          stepId: 'coder',
          kind: 'agent',
          name: '代码实现',
          status: 'done',
          durationMs: 0
        }),
        makeStepExec({
          stepId: 'gate',
          kind: 'shell',
          name: 'Vitest 门禁',
          status: 'done',
          attempt: 2,
          durationMs: 6_200,
          exitCode: 0
        })
      ]
    })

    const graph = buildPipelineTimelineGraph(pipeline, run, {
      modelLabelsById: { 'cli:codex:default': 'Codex' }
    })

    expect(graph.nodes.map((node) => node.kind)).toEqual([
      'step',
      'gate-fail',
      'retry-fix',
      'gate-pass'
    ])
    const [_, failNode, retryNode, passNode] = graph.nodes
    expect(failNode.id).toBe('gate-fail')
    expect(failNode.body).toBe('断言失败：expected 1 to be 2')
    expect(failNode.statusText).toBe('门禁拦截 · 触发回路 (1/2)')
    expect(failNode.isExchange).toBe(true)
    expect(failNode.isError).toBe(true)

    expect(retryNode.id).toBe('gate-retry')
    expect(retryNode.anchorId).toBe('bt-step-coder')
    expect(retryNode.jumpTargetId).toBe('bt-step-coder')
    expect(retryNode.jumpLabel).toBe('定位修复步')
    expect(retryNode.subtitle).toContain('Codex')
    expect(retryNode.subtitle).toContain('第 2 次尝试')
    // Must not fabricate fake duration when durationMs === 0
    expect(retryNode.statusText).toBe('修复重试 · 第 2 次')
    expect(retryNode.durationText).toBeUndefined()

    expect(passNode.id).toBe('gate-pass')
    expect(passNode.state).toBe('done')
    expect(passNode.subtitle).toBe('Shell 门禁 · exit 0')
    expect(passNode.statusText).toBe('通过 · 6s')
    expect(passNode.isError).toBe(false)

    expect(graph.arcs).toHaveLength(1)
    expect(graph.arcs[0]).toMatchObject({
      id: 'arc-retry-gate',
      kind: 'retry',
      fromIdx: 1,
      toIdx: 2,
      fromNodeId: 'gate-fail',
      toNodeId: 'gate-retry',
      durationText: '重试 1/2',
      tone: 'warn',
      lane: 0,
      progress: 'complete'
    })
  })

  it('marks slow completed steps (>= 24000ms) with alt statusTone and exchange flag', () => {
    const pipeline = makePipeline([
      makeStep({ id: 'slow', kind: 'agent', name: '深度重构', modelId: 'cli:claude:default' })
    ])
    const run = makePipelineRun({
      status: 'applied',
      steps: [
        makeStepExec({
          stepId: 'slow',
          kind: 'agent',
          name: '深度重构',
          status: 'done',
          durationMs: 24_000
        })
      ]
    })

    const graph = buildPipelineTimelineGraph(pipeline, run)
    expect(graph.nodes[0].statusTone).toBe('alt')
    expect(graph.nodes[0].statusText).toContain('慢步')
    expect(graph.nodes[0].isExchange).toBe(true)
    expect(graph.filterDefs[1]).toEqual({ key: 'exchange', label: '卡口与回路', count: 1 })
  })
})

describe('buildAutomationTimelineGraph', () => {
  it('returns empty automation graph on missing automation or empty runs', () => {
    const emptyAuto = buildAutomationTimelineGraph(null, [])
    expect(emptyAuto).toEqual({
      dialect: 'automation',
      nodes: [],
      arcs: [],
      filterDefs: [
        { key: 'all', label: '全部', count: 0 },
        { key: 'error', label: '异常', count: 0 }
      ]
    })

    const emptyRuns = buildAutomationTimelineGraph(makeAutomation(), [])
    expect(emptyRuns.nodes).toEqual([])
    expect(emptyRuns.arcs).toEqual([])
  })

  it('covers all 9 AutomationRunStatus values, keeps arcs empty, and counts ToS block in error filter', () => {
    const statuses: AutomationRunStatus[] = [
      'pending',
      'dispatching',
      'dispatched',
      'completed',
      'skipped_precheck',
      'skipped_missed',
      'skipped_unavailable',
      'skipped_needs_interactive_auth',
      'dispatch_failed'
    ]

    const runs = statuses.map((status, index) =>
      makeAutomationRun({
        id: `r-${index}`,
        status,
        trigger: index % 3 === 0 ? 'scheduled' : index % 3 === 1 ? 'manual' : 'event'
      })
    )

    const graph = buildAutomationTimelineGraph(makeAutomation(), runs, { agentLabel: 'Codex 代理' })

    expect(graph.dialect).toBe('automation')
    expect(graph.arcs).toEqual([])
    expect(graph.nodes).toHaveLength(9)

    // pending / dispatching / dispatched
    expect(graph.nodes[0]).toMatchObject({
      kind: 'auto-run',
      state: 'running',
      statusTone: 'wait',
      isError: false
    })
    expect(graph.nodes[0].title).toContain('等待执行')
    expect(graph.nodes[1].title).toContain('提交中')
    expect(graph.nodes[2].title).toContain('运行中')

    // completed
    expect(graph.nodes[3]).toMatchObject({
      kind: 'auto-ok',
      state: 'done',
      statusTone: 'ok',
      isError: false
    })
    expect(graph.nodes[3].title).toContain('巡检完成')

    // skipped_precheck / skipped_missed / skipped_unavailable
    expect(graph.nodes[4]).toMatchObject({
      kind: 'auto-skip',
      state: 'skipped',
      statusTone: 'muted',
      isError: false
    })
    expect(graph.nodes[4].statusText).toContain('预检跳过')
    expect(graph.nodes[4].statusText).toContain('0 tok')
    expect(graph.nodes[5].statusText).toContain('错过窗口跳过')
    expect(graph.nodes[6].statusText).toContain('环境不可用跳过')

    // skipped_needs_interactive_auth (ToS gate)
    expect(graph.nodes[7]).toMatchObject({
      kind: 'auto-skip',
      state: 'skipped',
      statusTone: 'warn',
      isError: true
    })
    expect(graph.nodes[7].title).toContain('需官方 API Key')
    expect(graph.nodes[7].statusText).toContain('ToS 闸门拦截')
    expect(graph.nodes[7].statusText).toContain('0 tok')

    // dispatch_failed
    expect(graph.nodes[8]).toMatchObject({
      kind: 'auto-err',
      state: 'error',
      statusTone: 'err',
      isError: true
    })
    expect(graph.nodes[8].title).toContain('运行失败')

    // Error filter counts both dispatch_failed and skipped_needs_interactive_auth
    expect(graph.filterDefs).toEqual([
      { key: 'all', label: '全部', count: 9 },
      { key: 'error', label: '异常', count: 2 }
    ])
    expect(graph.nodes[0].subtitle).toBe('Codex 代理 · 定时触发')
    expect(graph.nodes[1].subtitle).toBe('Codex 代理 · 手动触发')
    expect(graph.nodes[2].subtitle).toBe('Codex 代理 · 事件触发')
  })

  it('formats known/unavailable usage, estimates duration from outputSnapshot.capturedAt, and extracts body', () => {
    const longLine = 'A'.repeat(140)
    const runs: AutomationRun[] = [
      makeAutomationRun({
        id: 'known-k',
        status: 'completed',
        chatSessionId: 'chat-1',
        dispatchedAt: 1_700_000_000_000,
        outputSnapshot: {
          format: 'plain_text',
          content: `\n\n  ${longLine}\n第二行内容`,
          capturedAt: 1_700_000_018_000,
          truncated: false
        },
        usage: makeUsage({ status: 'known', totalTokens: 2_450 })
      }),
      makeAutomationRun({
        id: 'known-small',
        status: 'completed',
        usage: makeUsage({ status: 'known', totalTokens: 420 }),
        precheckResult: {
          command: 'git status',
          exitCode: 0,
          timedOut: false,
          durationMs: 3_000,
          stdout: '',
          stderr: 'precheck warning',
          stdoutTruncated: false,
          stderrTruncated: false,
          error: null,
          startedAt: 1_700_000_000_000,
          completedAt: 1_700_000_003_000
        }
      }),
      makeAutomationRun({
        id: 'unavail',
        status: 'completed',
        usage: makeUsage({
          status: 'unavailable',
          totalTokens: null,
          unavailableReason: 'no_matching_session',
          unavailableMessage: '未匹配到用量会话'
        })
      })
    ]

    const graph = buildAutomationTimelineGraph(makeAutomation(), runs)
    expect(graph.arcs).toEqual([])

    expect(graph.nodes[0].statusText).toContain('2.5K tok')
    expect(graph.nodes[0].durationText).toBe('18s')
    expect(graph.nodes[0].durationEstimated).toBe(true)
    expect(graph.nodes[0].body.length).toBeLessThanOrEqual(120)
    expect(graph.nodes[0].body.endsWith('…')).toBe(true)
    expect(graph.nodes[0].jumpLabel).toBe('打开关联会话')
    expect(graph.nodes[0].anchorId).toBe('auto-run-known-k')

    expect(graph.nodes[1].statusText).toContain('420 tok')
    expect(graph.nodes[1].durationText).toBe('预检 3s')
    expect(graph.nodes[1].durationEstimated).toBe(false)
    expect(graph.nodes[1].body).toBe('precheck warning')
    expect(graph.nodes[1].jumpLabel).toBe('定位该次报告')

    expect(graph.nodes[2].statusText).toContain('未匹配到用量会话')
    expect(graph.nodes[2].durationText).toBeUndefined()
    expect(graph.nodes[2].body).toBe('本次运行无输出正文。')
  })

  it('does not misreport gate pass or fix done while pipeline retry steps are idle/running', () => {
    const pipeline: BotPipelineDefinition = {
      id: 'pipe-retry-idle',
      name: '回退等待中',
      projectDir: 'D:/demo',
      goal: '验证回退中不误报通过',
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
      steps: [
        makeStep({ id: 'code', name: '写码', kind: 'agent', permission: 'workspace-write' }),
        makeStep({
          id: 'gate',
          name: '门禁',
          kind: 'shell',
          permission: 'shell-gate',
          retryTargetStepId: 'code',
          maxRetries: 2
        })
      ]
    }
    const run = makePipelineRun({
      status: 'running',
      retryCountsByGateStep: { gate: 1 },
      steps: [
        makeStepExec({
          stepId: 'code',
          kind: 'agent',
          name: '写码',
          status: 'running',
          attempt: 2,
          durationMs: 0
        }),
        makeStepExec({
          stepId: 'gate',
          name: '门禁',
          kind: 'shell',
          permission: 'shell-gate',
          status: 'idle',
          attempt: 2,
          durationMs: 0
        })
      ]
    })

    const graph = buildPipelineTimelineGraph(pipeline, run)
    const retryNode = graph.nodes.find((n) => n.id === 'gate-retry')
    const passNode = graph.nodes.find((n) => n.id === 'gate-pass')
    expect(retryNode?.state).toBe('running')
    expect(retryNode?.statusText).toContain('修复中')
    expect(passNode?.state).toBe('waiting')
    expect(passNode?.statusText).toBe('等待复检')
    expect(graph.arcs[0]?.progress).toBe('opening')
  })
})
