import { basename } from 'node:path'
import type { CrossModelReviewRecord } from '../../shared/pipelines/cross-model-review-types'
import type { PipelineRunRecord } from '../../shared/pipelines/pipeline-types'
import {
  isSensitiveTaskPath,
  normalizeProjectIsolationKey,
  sanitizeTaskSummaryText
} from '../../shared/task-center/task-center-derivation'
import type { TaskVerificationCheck } from '../../shared/task-center/task-center-types'
import { getTaskCenterStore, type TaskCenterStore } from './task-center-store'

const TERMINAL_PIPELINE_STATUSES = new Set<PipelineRunRecord['status']>([
  'awaiting_approval',
  'applied',
  'kept_branch',
  'discarded',
  'failed',
  'cancelled'
])

function resolveFolderLabel(workDir: string): string {
  const trimmed = workDir.trim()
  if (!trimmed) {
    return '未命名项目'
  }
  return basename(trimmed.replace(/[\\/]+$/, '')) || trimmed
}

export async function projectCrossModelReviewToTaskCenter(
  record: CrossModelReviewRecord,
  store: TaskCenterStore = getTaskCenterStore()
): Promise<void> {
  if ((record.status !== 'done' && record.status !== 'failed') || !record.workDir.trim()) {
    return
  }

  const projectId = normalizeProjectIsolationKey('', record.workDir)
  const projectName = resolveFolderLabel(record.workDir)
  const workspaceId = projectId
  const title = sanitizeTaskSummaryText(record.summary || '跨模型评审任务', 72)
  const sourceSessionId = record.sessionKey?.trim() || undefined
  let resolvedTaskId: string | undefined

  if (
    record.coverage &&
    (record.coverage.included.length > 0 || record.coverage.excluded.length > 0)
  ) {
    const safeIncluded = record.coverage.included
      .filter((entry) => !isSensitiveTaskPath(entry))
      .slice(0, 6)
    const excludedCount = record.coverage.excluded.length
    const lines = [
      ...safeIncluded,
      ...(excludedCount > 0 ? [`已排除 ${excludedCount} 个敏感或受限文件，未保存路径及内容。`] : [])
    ]
    const fileTask = await store.recordEvent({
      projectId,
      projectName,
      workspaceId,
      workspaceName: projectName,
      workDir: record.workDir,
      branch: 'main',
      title,
      sessionId: record.sessionKey,
      evidence: {
        id: `review-files:${record.reviewId}`,
        kind: 'file',
        createdAt: record.startedAt,
        title: `变更范围（${safeIncluded.length} 个文件）`,
        detail:
          safeIncluded.length > 0
            ? safeIncluded.slice(0, 3).join('、')
            : '仅检测到受限或排除范围文件',
        refId: `D-${record.reviewId.slice(0, 8)}`,
        summaryLines: lines.length > 0 ? lines : ['未检测到可纳入评审的文件变更。'],
        relatedReviewId: `review:${record.reviewId}`,
        sourceSessionId
      }
    })
    resolvedTaskId = fileTask.id
  }

  const highCount = record.findings.filter((f) => f.severity === 'P0' || f.severity === 'P1').length
  const reviewTitle =
    record.status === 'failed'
      ? '评审未完成'
      : highCount > 0
        ? `发现 ${highCount} 个高优先级问题`
        : record.verdict === 'pass'
          ? '评审未发现阻断问题'
          : '评审已完成'

  const reviewLines: string[] = [
    ...record.findings
      .slice(0, 4)
      .map((f) => `${f.severity}  ${sanitizeTaskSummaryText(f.title, 100)}`),
    record.gitDiffIncluded
      ? `覆盖范围：${record.coverage?.scope || '本轮变更'}`
      : '仅评审回复文本，未包含代码变更 diff。',
    ...(record.errorMessage
      ? [`异常说明：${sanitizeTaskSummaryText(record.errorMessage, 140)}`]
      : [])
  ]

  const resolvedVerdict =
    record.verdict ?? (record.status === 'failed' || highCount > 0 ? 'blocked' : null)

  await store.recordEvent({
    taskId: resolvedTaskId,
    projectId,
    projectName,
    workspaceId,
    workspaceName: projectName,
    workDir: record.workDir,
    branch: 'main',
    title,
    sessionId: record.sessionKey,
    evidence: {
      id: `review:${record.reviewId}`,
      kind: 'review',
      createdAt: record.finishedAt ?? record.startedAt,
      title: reviewTitle,
      detail: `${record.reviewerLabel || record.reviewerModelId} · ${record.summary || '已完成跨模型检查'}`,
      refId: `R-${record.reviewId.slice(0, 8)}`,
      summaryLines: reviewLines,
      reviewVerdict: resolvedVerdict,
      sourceSessionId
    }
  })
}

export async function projectPipelineRunToTaskCenter(
  run: PipelineRunRecord,
  store: TaskCenterStore = getTaskCenterStore()
): Promise<void> {
  if (!TERMINAL_PIPELINE_STATUSES.has(run.status)) {
    return
  }
  const workDir = run.isolation?.sourceDir?.trim() || ''
  if (!workDir) {
    return
  }

  const projectId = normalizeProjectIsolationKey('', workDir)
  const projectName = resolveFolderLabel(workDir)
  const branch = run.isolation?.branchName || 'main'
  const title = sanitizeTaskSummaryText(run.goal || run.pipelineName || '工作流任务', 72)
  const executedSteps = run.steps.filter((s) => s.status !== 'idle' && s.status !== 'skipped')

  const flowTask = await store.recordEvent({
    taskId: `T-${run.id.slice(-6).toUpperCase()}`,
    projectId,
    projectName,
    workspaceId: projectId,
    workspaceName: projectName,
    workDir,
    branch,
    title,
    evidence: {
      id: `flow:${run.id}`,
      kind: 'flow',
      createdAt: run.finishedAt ?? run.updatedAt,
      title: `${run.pipelineName || '工作流'}已结束`,
      detail: `${executedSteps.length} 个步骤已执行 · 状态 ${run.status}`,
      refId: `W-${run.id.slice(0, 8)}`,
      summaryLines: [
        ...executedSteps.slice(0, 6).map((s, idx) => `步骤 ${idx + 1}  ${s.name}（${s.status}）`),
        '工作流结束仅表示步骤执行完毕。'
      ]
    }
  })

  const safeDiffs = run.diffs.filter((d) => !isSensitiveTaskPath(d.path))
  const excludedDiffCount = run.diffs.length - safeDiffs.length
  if (safeDiffs.length > 0 || excludedDiffCount > 0) {
    const adds = safeDiffs.reduce((sum, d) => sum + d.additions, 0)
    const dels = safeDiffs.reduce((sum, d) => sum + d.deletions, 0)
    await store.recordEvent({
      taskId: flowTask.id,
      projectId,
      projectName,
      workspaceId: projectId,
      workspaceName: projectName,
      workDir,
      branch,
      title,
      evidence: {
        id: `flow-files:${run.id}`,
        kind: 'file',
        createdAt: run.finishedAt ?? run.updatedAt,
        title: `修改了 ${safeDiffs.length} 个文件`,
        detail:
          safeDiffs.length > 0
            ? `${safeDiffs
                .slice(0, 3)
                .map((d) => basename(d.path))
                .join('、')} · +${adds} −${dels}`
            : '变更文件已被安全规则排除',
        refId: `D-${run.id.slice(0, 8)}`,
        summaryLines: [
          ...safeDiffs.slice(0, 8).map((d) => `${d.path}  +${d.additions} −${d.deletions}`),
          ...(excludedDiffCount > 0
            ? [`已排除 ${excludedDiffCount} 个敏感文件，未保存路径及内容。`]
            : [])
        ]
      }
    })
  }

  const shellChecks: TaskVerificationCheck[] = run.steps
    .filter((s) => s.kind === 'shell' && s.exitCode !== null)
    .map((s) => ({
      name: sanitizeTaskSummaryText(s.name, 60) || '命令检查',
      passed: s.exitCode === 0,
      exitCode: s.exitCode
    }))

  if (shellChecks.length > 0) {
    const allPassed = shellChecks.every((c) => c.passed)
    await store.recordEvent({
      taskId: flowTask.id,
      projectId,
      projectName,
      workspaceId: projectId,
      workspaceName: projectName,
      workDir,
      branch,
      title,
      evidence: {
        id: `flow-verify:${run.id}`,
        kind: 'verify',
        createdAt: run.finishedAt ?? run.updatedAt,
        title: allPassed ? `${shellChecks.length} 项检查通过` : '检查未通过',
        detail: `${shellChecks.map((c) => c.name).join('、')} · ${
          allPassed ? '退出码均为 0' : '存在非零退出码'
        }`,
        refId: `V-${run.id.slice(0, 8)}`,
        summaryLines: [
          ...shellChecks.map(
            (c) => `${c.name}  ${c.passed ? '通过' : '失败'}  退出码 ${c.exitCode}`
          ),
          allPassed ? '仅证明列出的检查项在对应版本通过。' : '检查失败，问题尚未解决。'
        ],
        verificationChecks: shellChecks,
        verificationPassed: allPassed
      }
    })
  }
}

export function scheduleReviewTaskCenterProjection(record: CrossModelReviewRecord): void {
  if (!process.env.VITEST) {
    void projectCrossModelReviewToTaskCenter(record).catch(() => {})
  }
}
