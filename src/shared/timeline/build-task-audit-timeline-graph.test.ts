import { describe, expect, it } from 'vitest'
import { deriveTaskView } from '../task-center/task-center-derivation'
import type { TaskRecord, TaskVersionStamp } from '../task-center/task-center-types'
import { buildTaskAuditTimelineGraph } from './build-task-audit-timeline-graph'

function makeStamp(label: string, head: string, fp: string, count = 2): TaskVersionStamp {
  return {
    versionLabel: label,
    gitHeadSha: head,
    dirtyFingerprint: fp,
    changedFilesCount: count,
    capturedAt: 1_700_000_000_000
  }
}

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 'T-301',
    projectId: 'repo-coco',
    projectName: 'Coco 桌面端',
    workspaceId: 'wt-1',
    workspaceName: 'desk-01',
    workDir: 'D:\\Projects\\Coco',
    branch: 'feat/timeline',
    title: 'Phase 3 任务中心时间线',
    sessionId: 'sess-1',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_100_000,
    currentVersion: makeStamp('v2', 'abc1234', 'fp-v2'),
    evidence: [],
    ...overrides
  }
}

describe('buildTaskAuditTimelineGraph', () => {
  it('returns empty task-audit graph with zeroed filterDefs on empty inputs', () => {
    const g1 = buildTaskAuditTimelineGraph(null, null)
    expect(g1.dialect).toBe('task-audit')
    expect(g1.nodes).toEqual([])
    expect(g1.arcs).toEqual([])
    expect(g1.filterDefs).toEqual([
      { key: 'all', label: '全部', count: 0 },
      { key: 'exchange', label: '评审/验证', count: 0 },
      { key: 'error', label: '风险/过期', count: 0, isErr: true }
    ])

    const emptyTask = makeTask({ evidence: [] })
    const g2 = buildTaskAuditTimelineGraph(emptyTask, deriveTaskView(emptyTask))
    expect(g2.dialect).toBe('task-audit')
    expect(g2.nodes).toEqual([])
    expect(g2.arcs).toEqual([])
  })

  it('builds full chat -> file -> review -> repair(applied) -> verify(pass) graph with retry and roundtrip arcs', () => {
    const v1 = makeStamp('v1', 'aaa1111', 'fp-v1')
    const v2 = makeStamp('v2', 'bbb2222', 'fp-v2')
    const task = makeTask({
      currentVersion: v2,
      evidence: [
        {
          id: 'chat:m1',
          kind: 'chat',
          createdAt: 1_700_000_001_000,
          title: '主模型已回复',
          detail: 'Gemini · 规划时间线图模型',
          refId: 'S-1 / M-1',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['摘要 规划完成'],
          sourceSessionId: 'sess-1'
        },
        {
          id: 'file:1',
          kind: 'file',
          createdAt: 1_700_000_002_000,
          title: '修改了 2 个文件',
          detail: 'timeline-types.ts · +40 -2',
          refId: 'D-1',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['src/shared/timeline/timeline-types.ts'],
          sourceSessionId: 'sess-1'
        },
        {
          id: 'review:rev-100',
          kind: 'review',
          createdAt: 1_700_000_003_000,
          title: '发现 1 个高优先级问题',
          detail: 'Claude Sonnet · 缺少自环断弧',
          refId: 'R-rev-100',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['P1 补充过期自环断弧'],
          reviewVerdict: 'changes-requested',
          sourceSessionId: 'sess-1'
        },
        {
          id: 'repair-applied:m2',
          kind: 'repair',
          createdAt: 1_700_000_004_000,
          title: '已收到修补结果',
          detail: 'codex · 已返回修补执行结果',
          refId: 'F-rev-100',
          versionLabel: 'v2',
          versionStamp: v2,
          summaryLines: ['已补齐断弧逻辑'],
          repairState: 'applied',
          relatedReviewId: 'review:rev-100',
          sourceSessionId: 'sess-1'
        },
        {
          id: 'verify:v2',
          kind: 'verify',
          createdAt: 1_700_000_005_000,
          title: '单测通过',
          detail: 'vitest · 退出码均为 0',
          refId: 'V-2',
          versionLabel: 'v2',
          versionStamp: v2,
          summaryLines: ['10/10 passed'],
          verificationPassed: true
        }
      ]
    })

    const view = deriveTaskView(task, v2)
    const graph = buildTaskAuditTimelineGraph(task, view)

    expect(graph.dialect).toBe('task-audit')
    expect(graph.nodes).toHaveLength(5)
    expect(graph.nodes.map((n) => n.kind)).toEqual([
      'audit-chat',
      'audit-file',
      'audit-review',
      'audit-repair',
      'audit-verify'
    ])
    expect(graph.nodes.map((n) => n.agent)).toEqual([
      'Antigravity',
      'Coco',
      'Claude Code',
      'Codex',
      '门禁'
    ])
    expect(graph.nodes.map((n) => n.state)).toEqual(['done', 'done', 'error', 'done', 'done'])
    expect(graph.nodes.map((n) => n.statusTone)).toEqual(['muted', 'alt', 'err', 'muted', 'ok'])
    expect(graph.nodes[2].statusText).toBe('发现阻断项 · 待修补')
    expect(graph.nodes[4].statusText).toBe('检查通过 · v2')
    expect(graph.nodes[0].jumpLabel).toBe('跳回原对话')
    expect(graph.nodes[2].jumpLabel).toBe('查看跨模型评审')
    expect(graph.nodes[4].jumpLabel).toBe('查看详情')
    expect(graph.nodes[4].sourceRoute).toBeUndefined()

    const retryArc = graph.arcs.find((a) => a.kind === 'retry')
    expect(retryArc).toMatchObject({
      fromIdx: 2,
      toIdx: 3,
      fromNodeId: 'ta-T-301-2',
      toNodeId: 'ta-T-301-3',
      durationText: '打回修补',
      tone: 'warn',
      progress: 'complete'
    })

    const roundtripArc = graph.arcs.find((a) => a.kind === 'roundtrip')
    expect(roundtripArc).toMatchObject({
      fromIdx: 3,
      toIdx: 4,
      fromNodeId: 'ta-T-301-3',
      toNodeId: 'ta-T-301-4',
      durationText: 'v2 通过',
      tone: 'ok',
      progress: 'complete'
    })

    expect(graph.filterDefs).toEqual([
      { key: 'all', label: '全部', count: 5 },
      { key: 'exchange', label: '评审/验证', count: 3 },
      { key: 'error', label: '风险/过期', count: 1, isErr: true }
    ])
  })

  it('emits pending arc to clock row and supports raw reviewId matching on submitted repairs', () => {
    const v1 = makeStamp('v1', 'aaa1111', 'fp-v1')
    const task = makeTask({
      currentVersion: v1,
      evidence: [
        {
          id: 'review:rev-777',
          kind: 'review',
          createdAt: 1_700_000_001_000,
          title: '发现阻断问题',
          detail: 'Claude · 需修复',
          refId: 'R-rev-777',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['P0 问题'],
          reviewVerdict: 'blocked'
        },
        {
          id: 'repair-submitted:rev-777',
          kind: 'repair',
          createdAt: 1_700_000_002_000,
          title: '修补请求已提交',
          detail: '未收到执行结果',
          refId: 'F-rev-777',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['待回执'],
          repairState: 'submitted',
          relatedReviewId: 'rev-777'
        }
      ]
    })

    const view = deriveTaskView(task, v1)
    const graph = buildTaskAuditTimelineGraph(task, view)

    expect(graph.nodes).toHaveLength(3)
    expect(graph.nodes[1].state).toBe('waiting')
    expect(graph.nodes[1].statusTone).toBe('warn')
    expect(graph.nodes[1].statusText).toBe('已提交修补 · 等待回执')
    expect(graph.nodes[2].kind).toBe('audit-clock')
    expect(graph.nodes[2].state).toBe('waiting')
    expect(graph.nodes[2].statusText).toBe('缺少验证证据 · 不判完成')
    expect(graph.nodes[2].time).toBe('—')

    const retryArc = graph.arcs.find((a) => a.kind === 'retry')
    expect(retryArc).toMatchObject({
      fromIdx: 0,
      toIdx: 1,
      durationText: '待回执',
      tone: 'warn'
    })

    const pendingArc = graph.arcs.find((a) => a.kind === 'pending')
    expect(pendingArc).toMatchObject({
      fromIdx: 1,
      toIdx: 2,
      tone: 'wait',
      progress: 'opening'
    })

    expect(graph.filterDefs).toEqual([
      { key: 'all', label: '全部', count: 3 },
      { key: 'exchange', label: '评审/验证', count: 3 },
      { key: 'error', label: '风险/过期', count: 3, isErr: true }
    ])
  })

  it('emits cross-node broken arc on live drift and degrades to self-loop broken arc when no later change exists', () => {
    const v1 = makeStamp('v1', 'aaa1111', 'fp-v1')
    const v2Live = makeStamp('v1', 'aaa1111', 'fp-v2-dirty', 3)
    const driftedTask = makeTask({
      currentVersion: v1,
      evidence: [
        {
          id: 'verify:v1',
          kind: 'verify',
          createdAt: 1_700_000_001_000,
          title: '检查通过',
          detail: 'vitest · 通过',
          refId: 'V-1',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['ok'],
          verificationPassed: true
        }
      ]
    })

    const driftedGraph = buildTaskAuditTimelineGraph(
      driftedTask,
      deriveTaskView(driftedTask, v2Live)
    )
    expect(driftedGraph.nodes).toHaveLength(2)
    expect(driftedGraph.nodes[0].state).toBe('error')
    expect(driftedGraph.nodes[0].statusTone).toBe('err')
    expect(driftedGraph.nodes[0].statusText).toBe('已过期 · 原对应 v1')
    expect(driftedGraph.arcs.find((a) => a.kind === 'broken')).toMatchObject({
      fromIdx: 0,
      toIdx: 1,
      durationText: '已过期',
      tone: 'err',
      progress: 'complete'
    })

    // No subsequent file/repair row (version uncomparable -> stale verify only) degrades to self-loop stub.
    const orphanStaleTask = makeTask({
      currentVersion: null,
      evidence: [
        {
          id: 'verify:orphan',
          kind: 'verify',
          createdAt: 1_700_000_001_000,
          title: '检查通过',
          detail: 'vitest · 通过',
          refId: 'V-0',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['ok'],
          verificationPassed: true
        }
      ]
    })
    const orphanGraph = buildTaskAuditTimelineGraph(
      orphanStaleTask,
      deriveTaskView(orphanStaleTask, null)
    )
    expect(orphanGraph.nodes).toHaveLength(1)
    expect(orphanGraph.arcs.find((a) => a.kind === 'broken')).toMatchObject({
      fromIdx: 0,
      toIdx: 0,
      fromNodeId: 'ta-T-301-0',
      toNodeId: 'ta-T-301-0',
      durationText: '已过期',
      tone: 'err'
    })
  })
})
