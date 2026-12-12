import { describe, expect, it } from 'vitest'
import {
  areVersionStampsEqual,
  canManuallyLinkCandidate,
  deriveTaskView,
  groupTasksByProject,
  isSensitiveTaskPath,
  normalizeProjectIsolationKey,
  sanitizeTaskSummaryText
} from './task-center-derivation'
import type { TaskRecord, TaskVersionStamp } from './task-center-types'

function makeStamp(label: string, head: string, fp: string, count = 2): TaskVersionStamp {
  return {
    versionLabel: label,
    gitHeadSha: head,
    dirtyFingerprint: fp,
    changedFilesCount: count,
    capturedAt: 1000
  }
}

function makeBaseTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 'T-218',
    projectId: 'repo-coco-desktop',
    projectName: 'Coco 桌面端',
    workspaceId: 'desk-01',
    workspaceName: 'desk-01',
    workDir: 'D:\\Projects\\Coco',
    branch: 'ui/sidebar',
    title: '调整侧栏宽度',
    sessionId: 'S-84',
    createdAt: 1000,
    updatedAt: 2000,
    currentVersion: makeStamp('v1', 'abc1234', 'fp-v1'),
    evidence: [],
    ...overrides
  }
}

describe('task-center-derivation invariants', () => {
  it('strictly isolates same-title tasks across different projects and Windows paths', () => {
    const taskA = makeBaseTask({
      id: 'T-218',
      projectId: 'repo-desktop',
      projectName: 'Coco 桌面端',
      title: '调整侧栏宽度'
    })
    const taskB = makeBaseTask({
      id: 'T-096',
      projectId: 'repo-docs',
      projectName: '文档站',
      title: '调整侧栏宽度'
    })
    const groups = groupTasksByProject([{ task: taskA }, { task: taskB }])
    expect(groups).toHaveLength(2)
    expect(groups[0].entries.map((e) => e.task.id)).toEqual(['T-218'])
    expect(groups[1].entries.map((e) => e.task.id)).toEqual(['T-096'])

    // Clean Windows path normalization: different roots stay isolated, same drive path normalizes case.
    expect(normalizeProjectIsolationKey('', 'D:\\Work\\App')).not.toBe(
      normalizeProjectIsolationKey('', 'E:\\Work\\App')
    )
    expect(normalizeProjectIsolationKey('', 'D:\\Work\\App\\')).toBe(
      normalizeProjectIsolationKey('', 'd:/work/app')
    )
  })

  it('never marks repair-submitted as completed or verified', () => {
    const v1 = makeStamp('v1', 'abc1234', 'fp-v1')
    const task = makeBaseTask({
      currentVersion: v1,
      evidence: [
        {
          id: 'r1',
          kind: 'review',
          createdAt: 1100,
          title: '发现 1 个高优先级问题',
          detail: 'Claude · 已检查 2 / 2 个范围内文件',
          refId: 'R-32',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['P1 拖动时最小宽度未生效'],
          reviewVerdict: 'changes-requested'
        },
        {
          id: 'f1',
          kind: 'repair',
          createdAt: 1200,
          title: '修补请求已提交',
          detail: '未收到执行结果，原问题仍保留',
          refId: 'F-18',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['仅收到请求回执'],
          repairState: 'submitted'
        }
      ]
    })

    const view = deriveTaskView(task)
    expect(view.status).toBe('repair-submitted')
    expect(view.statusLabel).toBe('已提交 · 待回执')
    expect(view.statusTone).toBe('warn')
    expect(view.items.some((item) => item.kind === 'clock' && item.title === '尚未验证')).toBe(true)
  })

  it('keeps prior passing verification and marks it stale after code changes (committed or dirty)', () => {
    const v2 = makeStamp('v2', 'abc1234', 'fp-v2')
    const v3Live = makeStamp('v1', 'abc1234', 'fp-v3-dirty', 3)
    const task = makeBaseTask({
      currentVersion: v2,
      evidence: [
        {
          id: 'f2',
          kind: 'repair',
          createdAt: 1200,
          title: '已收到修补结果',
          detail: 'Codex · 已补上拖动宽度限制',
          refId: 'F-18',
          versionLabel: 'v2',
          versionStamp: v2,
          summaryLines: ['已收到执行回执'],
          repairState: 'applied'
        },
        {
          id: 'v2-check',
          kind: 'verify',
          createdAt: 1300,
          title: '两项检查通过',
          detail: '单元测试、类型检查 · 退出码均为 0',
          refId: 'V-26',
          versionLabel: 'v2',
          versionStamp: v2,
          summaryLines: ['侧栏单元测试 8/8 退出码 0'],
          verificationPassed: true,
          verificationChecks: [{ name: '单元测试', passed: true, exitCode: 0 }]
        }
      ]
    })

    const freshView = deriveTaskView(task, v2)
    expect(freshView.status).toBe('verified')
    expect(freshView.statusLabel).toBe('验证通过')
    expect(freshView.hasStaleVerification).toBe(false)

    const driftedView = deriveTaskView(task, v3Live)
    expect(driftedView.status).toBe('needs-reverify')
    expect(driftedView.statusLabel).toBe('需重新验证')
    expect(driftedView.hasStaleVerification).toBe(true)
    expect(driftedView.currentVersionLabel).toBe('v3')
    const oldVerify = driftedView.items.find((i) => i.id === 'v2-check')
    expect(oldVerify?.stale).toBe(true)
    expect(oldVerify?.title).toBe('历史检查通过 · 已过期')
    expect(driftedView.items.some((i) => i.title === '验证后又发生变更')).toBe(true)
  })

  it('enforces same-project manual linking and degrades to scope-unknown without version stamp', () => {
    const unlinkedTask = makeBaseTask({
      id: 'T-207',
      sessionId: undefined,
      currentVersion: null,
      evidence: []
    })
    expect(deriveTaskView(unlinkedTask).status).toBe('unlinked')
    expect(canManuallyLinkCandidate(unlinkedTask, { projectId: 'repo-coco-desktop' })).toBe(true)
    expect(canManuallyLinkCandidate(unlinkedTask, { projectId: 'repo-other' })).toBe(false)

    const linkedWithoutVersion = makeBaseTask({
      id: 'T-207',
      sessionId: 'S-52',
      currentVersion: null,
      evidence: [
        {
          id: 'manual-link:S-52',
          kind: 'chat',
          createdAt: 1000,
          title: '已关联历史回复',
          detail: 'Claude · 保存折叠偏好',
          refId: 'S-52',
          versionLabel: '未知',
          versionStamp: null,
          summaryLines: ['手动关联'],
          sourceSessionId: 'S-52',
          manuallyLinked: true
        }
      ]
    })
    const view = deriveTaskView(linkedWithoutVersion, null)
    expect(view.status).toBe('scope-unknown')
    expect(view.statusLabel).toBe('范围未知')
    expect(areVersionStampsEqual(null, null)).toBe(false)
  })

  it('redacts sensitive paths and inline credentials', () => {
    expect(isSensitiveTaskPath('.env')).toBe(true)
    expect(isSensitiveTaskPath('config/.env.local')).toBe(true)
    expect(isSensitiveTaskPath('keys/id_rsa')).toBe(true)
    expect(isSensitiveTaskPath('src/sidebar/Sidebar.tsx')).toBe(false)

    const cleaned = sanitizeTaskSummaryText(
      'use api_key=secret12345 and sk-abcdefghijklmnop and Bearer token1234567890'
    )
    expect(cleaned).not.toContain('secret12345')
    expect(cleaned).not.toContain('sk-abcdefghijklmnop')
    expect(cleaned).not.toContain('token1234567890')
    expect(cleaned).toContain('[已脱敏]')
  })
})
