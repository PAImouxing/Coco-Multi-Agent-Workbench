import type {
  TaskDerivedView,
  TaskEvidenceItem,
  TaskLinkCandidate,
  TaskRecord,
  TaskTimelineViewItem,
  TaskVersionStamp
} from './task-center-types'
import { resolveTimelineSourceRoute } from './task-center-audit-markdown'
export { buildTaskRedactedAuditMarkdown } from './task-center-audit-markdown'
export {
  TASK_EVIDENCE_KIND_LABELS,
  isSensitiveTaskPath,
  normalizeProjectIsolationKey,
  sanitizeTaskSummaryText
} from './task-center-sanitize'

export function hasComparableVersionFingerprint(
  stamp: TaskVersionStamp | null | undefined
): stamp is TaskVersionStamp {
  return Boolean(stamp && (stamp.gitHeadSha !== null || stamp.dirtyFingerprint !== null))
}

export function areVersionStampsEqual(
  left: TaskVersionStamp | null | undefined,
  right: TaskVersionStamp | null | undefined
): boolean {
  if (!hasComparableVersionFingerprint(left) || !hasComparableVersionFingerprint(right)) {
    return false
  }
  return left.gitHeadSha === right.gitHeadSha && left.dirtyFingerprint === right.dirtyFingerprint
}

export function canManuallyLinkCandidate(
  task: Pick<TaskRecord, 'projectId'>,
  candidate: Pick<TaskLinkCandidate, 'projectId'>
): boolean {
  const taskProject = task.projectId.trim()
  const candidateProject = candidate.projectId.trim()
  return Boolean(taskProject && candidateProject && taskProject === candidateProject)
}

export function groupTasksByProject<T extends { task: TaskRecord }>(
  entries: readonly T[]
): { projectId: string; projectName: string; entries: T[] }[] {
  const buckets = new Map<string, { projectId: string; projectName: string; entries: T[] }>()
  for (const entry of entries) {
    const key = entry.task.projectId
    const existing = buckets.get(key)
    if (existing) {
      existing.entries.push(entry)
    } else {
      buckets.set(key, {
        projectId: key,
        projectName: entry.task.projectName || '未命名项目',
        entries: [entry]
      })
    }
  }
  return Array.from(buckets.values())
}

function nextVersionLabel(currentLabel: string | null | undefined): string {
  const match = /^v(\d+)$/i.exec((currentLabel ?? '').trim())
  if (!match) {
    return 'v1'
  }
  return `v${Number.parseInt(match[1], 10) + 1}`
}

function isVerifyValidForCurrent(
  verifyItem: TaskEvidenceItem,
  verifyIndex: number,
  allEvidence: readonly TaskEvidenceItem[],
  effectiveVersion: TaskVersionStamp | null
): boolean {
  if (!verifyItem.verificationPassed) {
    return false
  }
  // Any subsequent code change or applied repair invalidates an earlier verification.
  for (let i = verifyIndex + 1; i < allEvidence.length; i += 1) {
    const later = allEvidence[i]
    if (later.kind === 'file' || (later.kind === 'repair' && later.repairState === 'applied')) {
      return false
    }
  }
  if (!hasComparableVersionFingerprint(effectiveVersion)) {
    return false
  }
  return areVersionStampsEqual(verifyItem.versionStamp, effectiveVersion)
}

export function deriveTaskView(
  task: TaskRecord,
  liveVersion: TaskVersionStamp | null = null
): TaskDerivedView {
  const evidence = [...task.evidence].sort((a, b) => a.createdAt - b.createdAt)
  const hasLiveDrift =
    hasComparableVersionFingerprint(liveVersion) &&
    hasComparableVersionFingerprint(task.currentVersion) &&
    !areVersionStampsEqual(liveVersion, task.currentVersion)

  const effectiveVersion: TaskVersionStamp | null = hasLiveDrift
    ? {
        ...liveVersion,
        versionLabel: nextVersionLabel(task.currentVersion?.versionLabel)
      }
    : (task.currentVersion ?? liveVersion)

  const currentVersionLabel = effectiveVersion?.versionLabel || '未知'

  let latestVerifyIndex = -1
  let latestPassedVerifyIndex = -1
  let latestReviewIndex = -1
  let latestRepairIndex = -1
  let hasAnyFileChange = false

  for (let i = 0; i < evidence.length; i += 1) {
    const item = evidence[i]
    if (item.kind === 'verify') {
      latestVerifyIndex = i
      if (item.verificationPassed) {
        latestPassedVerifyIndex = i
      }
    } else if (item.kind === 'review') {
      latestReviewIndex = i
    } else if (item.kind === 'repair') {
      latestRepairIndex = i
    } else if (item.kind === 'file') {
      hasAnyFileChange = true
    }
  }

  const latestRepair = latestRepairIndex >= 0 ? evidence[latestRepairIndex] : null
  const latestReview = latestReviewIndex >= 0 ? evidence[latestReviewIndex] : null
  const repairSubmittedOnly =
    latestRepair?.repairState === 'submitted' &&
    (latestVerifyIndex < latestRepairIndex || latestVerifyIndex < 0)

  let hasStaleVerification = false
  let hasValidCurrentVerification = false

  const items: TaskTimelineViewItem[] = evidence.map((ev, index) => {
    let stale = false
    let title = ev.title
    const summaryLines = [...ev.summaryLines]

    if (ev.kind === 'verify' && ev.verificationPassed) {
      const valid = isVerifyValidForCurrent(ev, index, evidence, effectiveVersion)
      if (valid) {
        hasValidCurrentVerification = true
      } else {
        stale = true
        hasStaleVerification = true
        title = '历史检查通过 · 已过期'
        const oldVer = ev.versionLabel || ev.versionStamp?.versionLabel || '旧版本'
        if (currentVersionLabel !== '未知' && oldVer !== currentVersionLabel) {
          summaryLines.push(`检查对应 ${oldVer}，当前版本 ${currentVersionLabel}。`)
        } else {
          summaryLines.push('验证后代码已变化或版本不可核对，需重新验证。')
        }
      }
    }

    return {
      id: ev.id,
      kind: ev.kind,
      createdAt: ev.createdAt,
      title,
      detail: ev.detail,
      refId: ev.refId,
      versionLabel: ev.versionLabel || ev.versionStamp?.versionLabel || '—',
      summaryLines,
      stale,
      isChangeEvidence:
        ev.kind === 'file' || (ev.kind === 'repair' && ev.repairState === 'applied'),
      isProofEvidence: ev.kind === 'review' || ev.kind === 'verify',
      repairState: ev.repairState,
      relatedReviewId: ev.relatedReviewId,
      reviewVerdict: ev.reviewVerdict ?? undefined,
      ...resolveTimelineSourceRoute(ev),
      sourceSessionId: ev.sourceSessionId,
      manuallyLinked: ev.manuallyLinked
    }
  })

  if (hasLiveDrift && effectiveVersion) {
    const countText =
      effectiveVersion.changedFilesCount > 0
        ? `当前工作区有 ${effectiveVersion.changedFilesCount} 处变更，尚无新检查`
        : '当前工作区版本与上次记录不同，尚无新检查'
    items.push({
      id: `live-drift:${task.id}:${effectiveVersion.dirtyFingerprint ?? effectiveVersion.gitHeadSha ?? 'now'}`,
      kind: 'file',
      createdAt: effectiveVersion.capturedAt,
      title: '验证后又发生变更',
      detail: countText,
      refId: '工作区实时指纹',
      versionLabel: effectiveVersion.versionLabel,
      summaryLines: [
        countText,
        ...(effectiveVersion.excludedSensitiveCount
          ? [`已排除 ${effectiveVersion.excludedSensitiveCount} 个敏感路径，未保存路径及内容。`]
          : []),
        `尚无 ${effectiveVersion.versionLabel} 的评审与验证记录。`
      ],
      stale: false,
      isChangeEvidence: true,
      isProofEvidence: false
    })
  }

  if (repairSubmittedOnly) {
    items.push({
      id: `pending-verify:${task.id}`,
      kind: 'clock',
      createdAt: null,
      title: '尚未验证',
      detail: '等待修补结果后再核对检查记录',
      refId: '—',
      versionLabel: '—',
      summaryLines: ['没有验证记录，不能判定问题已解决。'],
      stale: false,
      isChangeEvidence: false,
      isProofEvidence: true
    })
  }

  if (evidence.length === 0 && !task.sessionId) {
    return {
      status: 'unlinked',
      statusLabel: '待关联',
      statusTone: 'muted',
      summaryText: '旧会话缺少任务编号，请先核对同一项目中的来源再关联。',
      currentVersionLabel: '未知',
      hasStaleVerification: false,
      items
    }
  }

  if (repairSubmittedOnly) {
    return {
      status: 'repair-submitted',
      statusLabel: '已提交 · 待回执',
      statusTone: 'warn',
      summaryText: '修补请求已送达，尚未收到执行结果。原评审问题仍待处理。',
      currentVersionLabel,
      hasStaleVerification,
      items
    }
  }

  if (hasStaleVerification && !hasValidCurrentVerification) {
    const lastPassed = latestPassedVerifyIndex >= 0 ? evidence[latestPassedVerifyIndex] : null
    const oldLabel = lastPassed?.versionLabel || lastPassed?.versionStamp?.versionLabel || '旧版本'
    return {
      status: 'needs-reverify',
      statusLabel: '需重新验证',
      statusTone: 'warn',
      summaryText: `上次检查对应 ${oldLabel}。此后工作区又有改动，${currentVersionLabel} 尚未验证。`,
      currentVersionLabel,
      hasStaleVerification: true,
      items
    }
  }

  const hasUnresolvedReview =
    latestReview &&
    latestReview.reviewVerdict &&
    latestReview.reviewVerdict !== 'pass' &&
    latestReviewIndex > latestPassedVerifyIndex

  if (hasValidCurrentVerification && !hasUnresolvedReview) {
    return {
      status: 'verified',
      statusLabel: '验证通过',
      statusTone: 'ok',
      summaryText: `当前版本 ${currentVersionLabel} 已有对应的检查通过记录。`,
      currentVersionLabel,
      hasStaleVerification: false,
      items
    }
  }

  if (!hasComparableVersionFingerprint(effectiveVersion)) {
    return {
      status: 'scope-unknown',
      statusLabel: '范围未知',
      statusTone: 'muted',
      summaryText: '已关联执行记录，但无法确认当前代码变更范围与版本，需人工核对。',
      currentVersionLabel: '未知',
      hasStaleVerification: false,
      items
    }
  }

  if (latestReviewIndex < 0 && hasAnyFileChange) {
    return {
      status: 'pending-review',
      statusLabel: '待评审',
      statusTone: 'muted',
      summaryText: '已记录该工作区的文件变更，尚无评审与验证记录。',
      currentVersionLabel,
      hasStaleVerification: false,
      items
    }
  }

  return {
    status: 'pending-verify',
    statusLabel: '待验证',
    statusTone: 'warn',
    summaryText: hasUnresolvedReview
      ? '存在待处理评审问题或最新改动尚未验证，请核对检查记录。'
      : '尚未收到对应当前版本的通过验证记录。',
    currentVersionLabel,
    hasStaleVerification,
    items
  }
}
