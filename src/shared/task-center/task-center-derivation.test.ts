import { describe, expect, it } from 'vitest'
import {
  areVersionStampsEqual,
  buildTaskRedactedAuditMarkdown,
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

  it('passes through repair/review metadata and derives sourceRoute honestly with verify/clock fallback', () => {
    const v1 = makeStamp('v1', 'abc1234', 'fp-v1')
    const task = makeBaseTask({
      currentVersion: v1,
      evidence: [
        {
          id: 'c1',
          kind: 'chat',
          createdAt: 1000,
          title: '主模型已回复',
          detail: 'Codex · 已修改',
          refId: 'S-84',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['完成修改'],
          sourceSessionId: 'S-84'
        },
        {
          id: 'w1',
          kind: 'flow',
          createdAt: 1050,
          title: '工作流已结束',
          detail: '2 个步骤已执行',
          refId: 'W-1',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['步骤 1 通过']
        },
        {
          id: 'r1',
          kind: 'review',
          createdAt: 1100,
          title: '发现阻断项',
          detail: 'Claude · P1',
          refId: 'R-1',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['P1 问题'],
          reviewVerdict: 'changes-requested',
          sourceSessionId: 'S-84'
        },
        {
          id: 'f-linked',
          kind: 'repair',
          createdAt: 1150,
          title: '已收到修补结果',
          detail: 'Codex · 已修补',
          refId: 'F-1',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['修补完成'],
          repairState: 'applied',
          relatedReviewId: 'r1',
          sourceSessionId: 'S-84'
        },
        {
          id: 'f-chat-only',
          kind: 'repair',
          createdAt: 1180,
          title: '修补请求已提交',
          detail: '等待回执',
          refId: 'F-2',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['待回执'],
          repairState: 'submitted',
          sourceSessionId: 'S-84'
        },
        {
          id: 'v1-check',
          kind: 'verify',
          createdAt: 1160,
          title: '检查通过',
          detail: 'vitest · 0',
          refId: 'V-1',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: ['passed'],
          verificationPassed: true
        }
      ]
    })

    const view = deriveTaskView(task, v1)
    const byId = new Map(view.items.map((item) => [item.id, item]))
    expect(byId.get('c1')?.sourceRoute).toBe('chat')
    expect(byId.get('c1')?.sourceLabel).toBe('跳回原对话')
    expect(byId.get('w1')?.sourceRoute).toBe('timeline-pipeline')
    expect(byId.get('w1')?.sourceLabel).toBe('查看工作流')
    expect(byId.get('r1')?.reviewVerdict).toBe('changes-requested')
    expect(byId.get('r1')?.sourceRoute).toBe('cross-review')
    expect(byId.get('f-linked')?.repairState).toBe('applied')
    expect(byId.get('f-linked')?.relatedReviewId).toBe('r1')
    expect(byId.get('f-linked')?.sourceRoute).toBe('cross-review')
    expect(byId.get('f-chat-only')?.sourceRoute).toBe('chat')
    expect(byId.get('v1-check')?.sourceRoute).toBeUndefined()
    const clockRow = view.items.find((item) => item.kind === 'clock')
    expect(clockRow?.sourceRoute).toBeUndefined()
  })

  it('builds redacted audit markdown and strips tokens and user absolute paths', () => {
    const v1 = makeStamp('v1', 'abc1234', 'fp-v1')
    const task = makeBaseTask({
      title: '排查 C:\\Users\\alice\\secret\\app.ts 泄漏',
      currentVersion: v1,
      evidence: [
        {
          id: 'e1',
          kind: 'review',
          createdAt: 1_700_000_000_000,
          title: '检查 Bearer secret_tok_999 与 sk-1234567890abcdef',
          detail: '文件位于 C:\\Users\\alice\\secret\\app.ts',
          refId: 'R-9',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: [
            '发现 ghp_1234567890abcdef 和 xoxb-123456-abcdef',
            'POSIX 路径 /Users/bob/private/keys.env',
            '盘符路径 D:\\Projects\\Private\\client.ts 与 C:/Users/Alice/Documents/report.txt',
            'UNC 路径 \\\\server\\finance\\report.xlsx 与 Authorization: Basic ZGVtbzpkZW1v'
          ],
          reviewVerdict: 'changes-requested'
        },
        {
          id: 'e2',
          kind: 'file',
          createdAt: Number.MAX_SAFE_INTEGER,
          title: '超范围时间戳兜底验证',
          detail: '应安全降级为 — 而不抛 RangeError',
          refId: 'D-99',
          versionLabel: 'v1',
          versionStamp: v1,
          summaryLines: []
        }
      ]
    })

    const view = deriveTaskView(task, v1)
    const md = buildTaskRedactedAuditMarkdown(task, view)

    expect(md).toContain('# 任务复核清单：')
    expect(md).toContain('隐私护栏')
    expect(md).toContain('[已记录]')
    expect(md).toContain('时间 —')
    expect(md).not.toContain('sk-1234567890abcdef')
    expect(md).not.toContain('Bearer secret_tok_999')
    expect(md).not.toContain('secret_tok_999')
    expect(md).not.toContain('C:\\Users\\alice\\secret\\app.ts')
    expect(md).not.toContain('/Users/bob/private/keys.env')
    expect(md).not.toContain('D:\\Projects\\Private\\client.ts')
    expect(md).not.toContain('C:/Users/Alice/Documents/report.txt')
    expect(md).not.toContain('\\\\server\\finance\\report.xlsx')
    expect(md).not.toContain('ZGVtbzpkZW1v')
    expect(md).not.toContain('ghp_1234567890abcdef')
    expect(md).not.toContain('xoxb-123456-abcdef')
  })
})
