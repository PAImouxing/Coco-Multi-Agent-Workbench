import type React from 'react'
import type { GeminiDesktopHealthReport } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'

export type CocoGeminiDesktopHealthCardProps = {
  report: GeminiDesktopHealthReport | null
  loading?: boolean
  showRecheckButton?: boolean
  onRecheck?: () => void
}

export function CocoGeminiDesktopHealthCard(
  props: CocoGeminiDesktopHealthCardProps
): React.JSX.Element {
  const { report, loading = false, showRecheckButton = true, onRecheck } = props
  const items = report?.items ?? []
  const passedCount = items.filter((item) => item.status === 'pass').length
  const totalCount = items.length || 7
  const allPassed = Boolean(report?.allPassed)

  return (
    <div className="coco-gemini-health-card" data-testid="gemini-health-card">
      <div className="coco-gemini-health-head">
        <span className="coco-gemini-health-title">
          <span>7 项实时环境体检</span>
          <span
            className={
              loading
                ? 'coco-gemini-health-pill coco-gemini-health-pill-warn'
                : allPassed
                  ? 'coco-gemini-health-pill coco-gemini-health-pill-ok'
                  : 'coco-gemini-health-pill coco-gemini-health-pill-fail'
            }
          >
            {loading ? '检测中...' : `${passedCount} / ${totalCount} 通过`}
          </span>
        </span>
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

      {items.length > 0 ? (
        <div className="coco-gemini-health-grid">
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
      ) : (
        <div className="coco-gemini-health-empty">
          {loading
            ? '正在执行原生无障碍环境与完整性 7 项体检...'
            : '点击「重新检查」执行本机 7 项实时环境体检（不消耗配额、不自动切换桌面端模式）。'}
        </div>
      )}
    </div>
  )
}
