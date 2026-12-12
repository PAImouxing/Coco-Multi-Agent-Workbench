import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { countUrgentFindings } from '../../../../shared/pipelines/cross-model-review-rules'
import type {
  CrossModelReviewGuardMode,
  CrossModelReviewRecord
} from '../../../../shared/pipelines/cross-model-review-types'

const VERDICT_META = {
  pass: { label: '评审通过', className: 'is-pass' },
  'changes-requested': { label: '建议修改', className: 'is-warn' },
  blocked: { label: '存在阻断项', className: 'is-block' }
} as const

export function CocoCrossModelReviewReport(props: {
  record: CrossModelReviewRecord | null
  guardMode: CrossModelReviewGuardMode
  isSingleEngine: boolean
  onUpgradeAuto: () => void
}): React.JSX.Element | null {
  const { record, guardMode, isSingleEngine, onUpgradeAuto } = props
  if (!record) {
    return null
  }
  if (record.status === 'running') {
    return (
      <section className="coco-v2-review-card">
        <div className="coco-v2-review-progress-track">
          <div className="coco-v2-review-progress-fill" />
        </div>
        <div className="coco-v2-review-card-head">
          <span>正在由 {record.reviewerLabel} 执行只读评审…</span>
        </div>
        <p className="coco-v2-review-muted">
          {record.gitDiffIncluded
            ? '本次评审包含代码差异，完成后可查看范围。'
            : '本次评审未附加 Git 差异。'}
        </p>
      </section>
    )
  }
  if (record.status === 'cancelled') {
    return (
      <section className="coco-v2-review-card">
        <p className="coco-v2-review-muted">评审已取消。</p>
      </section>
    )
  }
  if (record.status === 'failed') {
    return (
      <section className="coco-v2-review-error-card">
        <div className="coco-v2-review-warn-title">
          <AlertTriangle size={14} />
          <span>
            {record.workspaceMutationWarning ? '评审期间检测到工作区变化，请核对' : '评审未能完成'}
          </span>
        </div>
        <p className="coco-v2-review-error-text">
          {record.workspaceMutationWarning || record.errorMessage}
        </p>
      </section>
    )
  }
  if (record.status !== 'done' || !record.verdict) {
    return null
  }

  const verdictMeta = VERDICT_META[record.verdict]
  const urgentCount = countUrgentFindings(record)

  return (
    <section className="coco-v2-review-card">
      <div className="coco-v2-review-card-head">
        <span className={`coco-v2-review-verdict ${verdictMeta.className}`}>
          {verdictMeta.label}
        </span>
        <span className="coco-v2-review-meta">
          {record.reviewerLabel} · {Math.max(1, Math.round(record.durationMs / 1000))}s
        </span>
      </div>

      <details className="coco-v2-review-muted">
        <summary>
          覆盖范围 ·{' '}
          {record.gitDiffIncluded
            ? (record.coverage?.scope ?? '部分差异')
            : record.targetMode === 'message'
              ? '仅回复'
              : '仅片段'}
        </summary>
        {record.coverage?.included.map((path) => (
          <div key={path}>已纳入 · {path}</div>
        ))}
        {record.coverage?.excluded.map((path) => (
          <div key={path}>已排除 · {path}</div>
        ))}
      </details>
      <p className="coco-v2-review-summary">{record.summary}</p>

      <p className="coco-v2-review-muted">只读评审 · 未执行修补验证</p>

      {record.truncatedSections.length > 0 ? (
        <p className="coco-v2-review-meta">已按上限裁剪：{record.truncatedSections.join('、')}</p>
      ) : null}

      {guardMode === 'smart-guard' && urgentCount > 0 && !isSingleEngine ? (
        <div className="coco-v2-review-upgrade-tip">
          <span>不想每次手工点发送？切至全自动托管后遇 P0/P1 自动代修 1 轮。</span>
          <button type="button" className="coco-v2-pill-btn" onClick={onUpgradeAuto}>
            切全自动托管
          </button>
        </div>
      ) : null}

      {record.findings.length > 0 ? (
        <div className="coco-v2-review-findings">
          {record.findings.map((finding) => (
            <article
              key={`${finding.severity}:${finding.title}:${finding.detail.slice(0, 24)}`}
              className="coco-v2-review-finding"
            >
              <div className="coco-v2-review-finding-head">
                <span className={`coco-v2-review-sev is-${finding.severity.toLowerCase()}`}>
                  {finding.severity}
                </span>
                <span className="coco-v2-review-finding-title">{finding.title}</span>
              </div>
              {finding.detail ? (
                <p className="coco-v2-review-finding-detail">{finding.detail}</p>
              ) : null}
              {finding.suggestion ? (
                <p className="coco-v2-review-finding-fix">
                  <strong>建议：</strong>
                  {finding.suggestion}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <p className="coco-v2-review-muted">
          {record.verdict === 'pass'
            ? '未检出需修补问题。'
            : '没有结构化问题明细，请核对评审摘要。'}
        </p>
      )}
    </section>
  )
}
