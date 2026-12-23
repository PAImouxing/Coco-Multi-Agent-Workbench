import type React from 'react'
import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { GeminiDesktopHealthReport } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { resolveGeminiDesktopRemediation } from './coco-gemini-desktop-remediation'

export type CocoGeminiDesktopHealthCardProps = {
  report: GeminiDesktopHealthReport | null
  loading?: boolean
  showRecheckButton?: boolean
  defaultExpanded?: boolean
  onRecheck?: () => void
  onOpenOfficialApp?: () => void
}

export function CocoGeminiDesktopHealthCard(
  props: CocoGeminiDesktopHealthCardProps
): React.JSX.Element {
  const {
    report,
    loading = false,
    showRecheckButton = true,
    defaultExpanded = false,
    onRecheck,
    onOpenOfficialApp
  } = props
  const [expanded, setExpanded] = useState(defaultExpanded)
  const items = report?.items ?? []
  const passedCount = items.filter((item) => item.status === 'pass').length
  const totalCount = items.length || 7
  const allPassed = Boolean(report?.allPassed)
  const remediation = allPassed ? null : resolveGeminiDesktopRemediation({ report })
  const showDetails = expanded && items.length > 0

  return (
    <div className="coco-gemini-health-card" data-testid="gemini-health-card">
      <div className="coco-gemini-health-head">
        <span className="coco-gemini-health-title">
          <span>环境连接状态</span>
          <span
            className={
              loading
                ? 'coco-gemini-health-pill coco-gemini-health-pill-warn'
                : allPassed
                  ? 'coco-gemini-health-pill coco-gemini-health-pill-ok'
                  : 'coco-gemini-health-pill coco-gemini-health-pill-fail'
            }
          >
            {loading
              ? '检测中...'
              : allPassed
                ? '已就绪'
                : items.length > 0
                  ? `${passedCount} / ${totalCount} 通过`
                  : '待检测'}
          </span>
        </span>
        <div className="coco-gemini-notice-actions">
          {remediation && remediation.actionType === 'open_official' && onOpenOfficialApp ? (
            <button
              type="button"
              className="coco-v2-pill-btn"
              data-testid="gemini-health-primary-action"
              onClick={onOpenOfficialApp}
            >
              {remediation.label}
            </button>
          ) : null}
          {showRecheckButton && onRecheck ? (
            <button
              type="button"
              className="coco-v2-pill-btn"
              data-testid="gemini-health-recheck"
              disabled={loading}
              onClick={onRecheck}
            >
              {loading ? '检查中...' : '重新检查'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="coco-gemini-health-summary-row">
        <span className="coco-gemini-health-summary-text">
          {loading
            ? '正在执行官方 Gemini 网页端实时环境检查...'
            : allPassed
              ? '官方 Gemini 网页端已满足隔离与交互条件，可直接开始聊天。'
              : remediation
                ? remediation.summary
                : '点击「重新检查」检测官方 Gemini 网页端状态（不消耗配额、不自动抢占窗口）。'}
        </span>
        {items.length > 0 ? (
          <button
            type="button"
            className="coco-gemini-health-toggle-btn"
            data-testid="gemini-health-details-toggle"
            aria-expanded={showDetails}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {showDetails ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            <span>{showDetails ? '收起诊断详情' : `展开 ${items.length} 项诊断详情`}</span>
          </button>
        ) : null}
      </div>

      {showDetails ? (
        <div className="coco-gemini-health-grid" data-testid="gemini-health-details-grid">
          {items.map((item) => (
            <div
              key={item.id}
              data-testid={`gemini-health-item-${item.id}`}
              data-status={item.status}
              className={
                item.status === 'pass'
                  ? 'coco-gemini-health-item'
                  : item.status === 'warn'
                    ? 'coco-gemini-health-item coco-gemini-health-item-warn'
                    : 'coco-gemini-health-item coco-gemini-health-item-fail'
              }
            >
              <span className="coco-gemini-health-dot" aria-hidden="true" />
              <div className="coco-gemini-health-text">
                <div className="coco-gemini-health-top">
                  <span className="coco-gemini-health-name">{item.label}</span>
                  <span className="coco-gemini-health-status">
                    {item.status === 'pass' ? '通过' : item.status === 'warn' ? '待检' : '未通过'}
                  </span>
                </div>
                <div className="coco-gemini-health-sub">{item.detail}</div>
                {item.actionHint && item.status !== 'pass' ? (
                  <div className="coco-gemini-health-hint">{item.actionHint}</div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
