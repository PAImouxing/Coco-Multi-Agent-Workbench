import React, { useEffect } from 'react'
import { X } from 'lucide-react'
import { TASK_EVIDENCE_KIND_LABELS } from '../../../../shared/task-center/task-center-derivation'
import type {
  TaskRecord,
  TaskTimelineViewItem
} from '../../../../shared/task-center/task-center-types'

export function CocoTaskCenterDetailDrawer(props: {
  task: TaskRecord
  record: TaskTimelineViewItem
  onClose: () => void
  onUnlink?: (evidenceId: string) => void
}): React.JSX.Element {
  const { task, record, onClose, onUnlink } = props

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <aside data-ct="detail" aria-label="来源详情">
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
      {record.manuallyLinked && onUnlink ? (
        <button type="button" data-ct="action-btn" onClick={() => onUnlink(record.id)}>
          解除此条关联
        </button>
      ) : null}
      <footer data-ct="detail-footer">只读引用 · 已省略原始输入与凭据</footer>
    </aside>
  )
}
