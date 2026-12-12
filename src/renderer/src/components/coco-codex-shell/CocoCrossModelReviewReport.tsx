import React from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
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
          已清洗 7 项父会话环境变量 · COCO_PIPELINE_ACTIVE=1 · 工作区指纹基线已锁定
        </p>
      </section>
    )
  }
  if (record.status === 'cancelled') {
    return (
      <section className="coco-v2-review-card">
        <p className="coco-v2-review-muted">本次跨模型评审已手动取消并释放子进程句柄。</p>
      </section>
    )
  }
  if (record.status === 'failed') {
    return (
      <section className="coco-v2-review-error-card">
        <div className="coco-v2-review-warn-title">
          <AlertTriangle size={14} />
          <span>
            {record.workspaceMutationWarning ? '只读防篡改护栏已拦截越权改盘' : '评审未能完成'}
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

      <p className="coco-v2-review-summary">{record.summary}</p>

      <div className="coco-v2-review-fingerprint-ok">
        <CheckCircle2 size={13} />
        <span>工作区指纹核验通过（0 文件被越权修改）</span>
      </div>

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
        <p className="coco-v2-review-muted">未检出需修补问题。</p>
      )}
    </section>
  )
}
