import React, { useEffect } from 'react'
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileCode2,
  GitBranch,
  Link2,
  MessageSquare,
  ShieldCheck,
  Wrench,
  X
} from 'lucide-react'
import { TASK_EVIDENCE_KIND_LABELS } from '../../../../shared/task-center/task-center-derivation'
import type {
  TaskRecord,
  TaskTimelineGlyphKind,
  TaskTimelineViewItem
} from '../../../../shared/task-center/task-center-types'

export function formatTaskClockTime(timestamp: number | null): string {
  if (!timestamp || !Number.isFinite(timestamp)) {
    return '—'
  }
  const date = new Date(timestamp)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function renderTaskEvidenceIcon(kind: TaskTimelineGlyphKind): React.JSX.Element {
  switch (kind) {
    case 'chat':
      return <MessageSquare size={15} strokeWidth={1.75} />
    case 'flow':
      return <GitBranch size={15} strokeWidth={1.75} />
    case 'file':
      return <FileCode2 size={15} strokeWidth={1.75} />
    case 'review':
      return <ShieldCheck size={15} strokeWidth={1.75} />
    case 'repair':
      return <Wrench size={15} strokeWidth={1.75} />
    case 'verify':
      return <CheckCircle2 size={15} strokeWidth={1.75} />
    case 'link':
      return <Link2 size={15} strokeWidth={1.75} />
    case 'clock':
      return <Clock size={15} strokeWidth={1.75} />
  }
}

export function CocoTaskCenterExportBox(props: {
  markdown: string
  copied: boolean
  onCopy: () => void
  onClose: () => void
}): React.JSX.Element {
  const { markdown, copied, onCopy, onClose } = props
  return (
    <section data-ct="export-box" aria-label="只读脱敏复核清单">
      <div data-ct="export-head">
        <span>只读脱敏复核清单（已剔除敏感路径与凭据）</span>
        <div data-ct="export-actions">
          <button type="button" data-ct="action-btn" onClick={onCopy}>
            {copied ? <Check size={12} strokeWidth={1.9} /> : <Copy size={12} strokeWidth={1.8} />}
            <span>{copied ? '已复制' : '复制摘要'}</span>
          </button>
          <button type="button" data-ct="icon-btn" aria-label="关闭清单" onClick={onClose}>
            <X size={14} strokeWidth={1.8} />
          </button>
        </div>
      </div>
      <pre data-ct="export-pre">{markdown}</pre>
    </section>
  )
}

export function CocoTaskCenterDetailDrawer(props: {
  task: TaskRecord | null
  record: TaskTimelineViewItem | null
  canNavigateSource?: boolean
  unavailableReason?: string
  onNavigateSource?: () => void
  onCopyRedactedAudit?: () => void
  auditCopied?: boolean
  onClose: () => void
  onUnlink?: (evidenceId: string) => void
}): React.JSX.Element {
  const {
    task,
    record,
    canNavigateSource = false,
    unavailableReason,
    onNavigateSource,
    onCopyRedactedAudit,
    auditCopied = false,
    onClose,
    onUnlink
  } = props

  useEffect(() => {
    if (!record) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, record])

  if (!task || !record) {
    return (
      <div className="coco-tl-empty-hint" data-ct="detail-empty">
        点击左侧任意证据行或「因果轨」节点，即可在此查看只读来源详情与脱敏摘要。
      </div>
    )
  }

  return (
    <div data-ct="detail" aria-label="来源详情">
      <header data-ct="detail-head">
        <span>来源详情</span>
        <button type="button" data-ct="icon-btn" aria-label="关闭详情" onClick={onClose}>
          <X size={15} strokeWidth={1.8} />
        </button>
      </header>
      <h3 data-ct="detail-title">{record.title}</h3>
      <dl data-ct="detail-meta">
        <dt>项目</dt>
        <dd>{task.projectName}</dd>
        <dt>工作区</dt>
        <dd>{task.workspaceName}</dd>
        <dt>任务</dt>
        <dd>{task.id}</dd>
        <dt>来源</dt>
        <dd>{TASK_EVIDENCE_KIND_LABELS[record.kind]}</dd>
        <dt>引用</dt>
        <dd>{record.refId}</dd>
        <dt>对应版本</dt>
        <dd>{record.versionLabel}</dd>
      </dl>
      <h4 data-ct="detail-section">记录摘要</h4>
      <p data-ct="detail-body">
        {record.summaryLines.length > 0 ? record.summaryLines.join('\n') : record.detail}
      </p>
      <div data-ct="detail-actions">
        {record.sourceRoute && canNavigateSource && onNavigateSource ? (
          <button type="button" data-ct="action-btn" data-primary="true" onClick={onNavigateSource}>
            <ExternalLink size={13} strokeWidth={1.8} />
            <span>{record.sourceLabel || '打开来源（只读）'}</span>
          </button>
        ) : null}
        {record.sourceRoute && !canNavigateSource && unavailableReason ? (
          <p data-ct="detail-hint">{unavailableReason}</p>
        ) : null}
        {onCopyRedactedAudit ? (
          <button type="button" data-ct="action-btn" onClick={onCopyRedactedAudit}>
            {auditCopied ? (
              <Check size={13} strokeWidth={1.9} />
            ) : (
              <Copy size={13} strokeWidth={1.8} />
            )}
            <span>{auditCopied ? '已复制脱敏复核清单' : '复制脱敏复核清单'}</span>
          </button>
        ) : null}
        {record.manuallyLinked && onUnlink ? (
          <button type="button" data-ct="action-btn" onClick={() => onUnlink(record.id)}>
            解除此条关联
          </button>
        ) : null}
      </div>
      <footer data-ct="detail-footer">只读引用 · 已省略原始输入与凭据</footer>
    </div>
  )
}
