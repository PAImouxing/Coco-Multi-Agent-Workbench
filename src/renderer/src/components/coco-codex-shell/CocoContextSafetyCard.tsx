import type React from 'react'
import { ShieldAlert } from 'lucide-react'
import { formatByteSize } from '../right-sidebar/quota/context-diagnostics-model'
import { formatCompactTokens } from '../right-sidebar/quota/quota-local-usage-model'
import type {
  ContextDiagnosticsSafety,
  ContextDiagnosticsSavings,
  ContextDiagnosticsSavingsBreakdown
} from '../../../../shared/agent-usage/rate-limits/context-diagnostics-types'

function formatSavingsBreakdownSummary(
  breakdown: ContextDiagnosticsSavingsBreakdown | undefined
): string | null {
  if (!breakdown) {
    return null
  }
  const parts: string[] = []
  if (breakdown.cliFilters > 0) {
    parts.push(`过滤 ${breakdown.cliFilters}`)
  }
  if (breakdown.readDedups > 0) {
    parts.push(`去重 ${breakdown.readDedups}`)
  }
  if (breakdown.diffReads > 0) {
    parts.push(`增量读 ${breakdown.diffReads}`)
  }
  if (breakdown.fastTools > 0) {
    parts.push(`快工具 ${breakdown.fastTools}`)
  }
  if (breakdown.interceptions > 0) {
    parts.push(`拦截 ${breakdown.interceptions}`)
  }
  if ((breakdown.commandGuards ?? 0) > 0) {
    parts.push(`命令守卫 ${breakdown.commandGuards}`)
  }
  if ((breakdown.executions ?? 0) > 0) {
    parts.push(`沙盒执行 ${breakdown.executions}`)
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

function formatSavingsLedgerBytes(
  breakdown: ContextDiagnosticsSavingsBreakdown | undefined
): string | null {
  if (!breakdown || !(breakdown.requestedBytes && breakdown.requestedBytes > 0)) {
    return null
  }
  const segments = [`请求 ${formatByteSize(breakdown.requestedBytes)}`]
  if (breakdown.indexedBytes && breakdown.indexedBytes > 0) {
    segments.push(`索引 ${formatByteSize(breakdown.indexedBytes)}`)
  }
  if (breakdown.retrievedBytes && breakdown.retrievedBytes > 0) {
    segments.push(`回取 ${formatByteSize(breakdown.retrievedBytes)}`)
  }
  return `分账：${segments.join(' · ')}`
}

export function CocoContextSavingsCard(props: {
  savings: ContextDiagnosticsSavings
}): React.JSX.Element {
  const { savings } = props

  if (savings.sessionMatched === false) {
    return (
      <section className="coco-v2-ctx-card">
        <div className="coco-v2-ctx-card-head">
          <span className="coco-v2-ctx-card-title">本对话上下文节省</span>
          <span className="coco-v2-ctx-tag">未命中</span>
        </div>
        <div className="coco-v2-ctx-empty-val">当前会话暂无 agy-dart 记录</div>
      </section>
    )
  }

  const breakdownSummary = formatSavingsBreakdownSummary(savings.breakdown)
  const ledgerBytesSummary = formatSavingsLedgerBytes(savings.breakdown)

  return (
    <section className="coco-v2-ctx-card">
      <div className="coco-v2-ctx-card-head">
        <span className="coco-v2-ctx-card-title">本对话上下文节省</span>
        <span className="coco-v2-ctx-saving-pct">已省 {savings.savingsPercent}%</span>
      </div>
      <div className="coco-v2-ctx-grid">
        <div className="coco-v2-ctx-stat">
          <span className="coco-v2-ctx-stat-k">已省 Token</span>
          <strong className="coco-v2-ctx-stat-v">
            ~{formatCompactTokens(savings.savedTokens)}
          </strong>
        </div>
        <div className="coco-v2-ctx-stat">
          <span className="coco-v2-ctx-stat-k">过滤压缩</span>
          <strong className="coco-v2-ctx-stat-v">
            {formatByteSize(savings.rawBytes)} → {formatByteSize(savings.returnedBytes)}
          </strong>
        </div>
        <div className="coco-v2-ctx-stat">
          <span className="coco-v2-ctx-stat-k">索引分块</span>
          <strong className="coco-v2-ctx-stat-v">
            {savings.indexedChunks}（{savings.indexedSources} 源）
          </strong>
        </div>
        <div className="coco-v2-ctx-stat">
          <span className="coco-v2-ctx-stat-k">大文件拦截</span>
          <strong className="coco-v2-ctx-stat-v">{savings.interceptionsCount} 次</strong>
        </div>
      </div>
      {breakdownSummary ? <div className="coco-v2-ctx-meta">{breakdownSummary}</div> : null}
      {ledgerBytesSummary ? <div className="coco-v2-ctx-meta">{ledgerBytesSummary}</div> : null}
    </section>
  )
}

export function CocoContextSafetyCard(props: {
  safety: ContextDiagnosticsSafety | null | undefined
}): React.JSX.Element | null {
  const { safety } = props
  if (
    !safety ||
    (safety.precheckCalls <= 0 && safety.heavyCalls <= 0 && safety.totalRequests <= 0)
  ) {
    return null
  }

  return (
    <section className="coco-v2-ctx-card">
      <div className="coco-v2-ctx-card-head">
        <span className="coco-v2-ctx-card-title-icon">
          <ShieldAlert size={12} />
          <span>后台安检监测（近 {safety.windowHours}h · 全局）</span>
        </span>
        <span className="coco-v2-ctx-badge">后台占比 {safety.backgroundSharePercent}%</span>
      </div>
      <div className="coco-v2-ctx-grid">
        <div className="coco-v2-ctx-stat">
          <span className="coco-v2-ctx-stat-k">预检次数</span>
          <strong className="coco-v2-ctx-stat-v">
            {safety.precheckCalls}/{safety.precheckLimit}
          </strong>
        </div>
        <div className="coco-v2-ctx-stat">
          <span className="coco-v2-ctx-stat-k">重检次数</span>
          <strong className="coco-v2-ctx-stat-v">{safety.heavyCalls} 次</strong>
        </div>
        <div className="coco-v2-ctx-stat">
          <span className="coco-v2-ctx-stat-k">误报率 / 均耗时</span>
          <strong className="coco-v2-ctx-stat-v">
            {safety.heavyFalsePositiveRate}% · {safety.heavyDurationMs}ms
          </strong>
        </div>
        <div className="coco-v2-ctx-stat">
          <span className="coco-v2-ctx-stat-k">后台占比</span>
          <strong className="coco-v2-ctx-stat-v">{safety.backgroundSharePercent}%</strong>
        </div>
      </div>
      {safety.topReason ? (
        <div className="coco-v2-ctx-meta" title={safety.topReason.name}>
          主要触发：{safety.topReason.name}（{safety.topReason.count} 次 ·{' '}
          {safety.topReason.sharePercent}%）
        </div>
      ) : null}
    </section>
  )
}
