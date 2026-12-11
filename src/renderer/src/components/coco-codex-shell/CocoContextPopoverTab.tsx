import React, { useEffect, useRef, useState } from 'react'
import {
  Bell,
  BellOff,
  Check,
  Copy,
  Database,
  Minimize2,
  ShieldAlert,
  ShieldCheck,
  Timer
} from 'lucide-react'
import {
  buildHandoffBriefMarkdown,
  formatByteSize,
  formatDurationShort
} from '../right-sidebar/quota/context-diagnostics-model'
import { formatCompactTokens } from '../right-sidebar/quota/quota-local-usage-model'
import type { CocoContextDiagnosticsModel } from './use-coco-context-diagnostics'

const TTL_REMIND_KEY = 'coco.rightSidebar.contextDiag.ttlRemind'

function readTtlRemindPref(): boolean {
  try {
    return window.localStorage.getItem(TTL_REMIND_KEY) === '1'
  } catch {
    return false
  }
}

export function CocoContextPopoverTab(props: {
  agentName: string
  model: CocoContextDiagnosticsModel
}): React.JSX.Element {
  const { agentName, model } = props
  const {
    scope,
    setScope,
    hasActiveConversation,
    overview,
    liveContextRows,
    tokenSummary,
    snapshot,
    canCompact,
    compacting,
    compactNow,
    togglingGuardrail,
    guardrailError,
    toggleGuardrail
  } = model

  const [ttlRemind, setTtlRemind] = useState<boolean>(readTtlRemindPref)
  const [copied, setCopied] = useState(false)
  const lastNotifiedUpdatedAtRef = useRef<number | null>(null)

  useEffect(() => {
    if (
      !ttlRemind ||
      overview.cacheState !== 'expiring' ||
      overview.updatedAtMs === null ||
      lastNotifiedUpdatedAtRef.current === overview.updatedAtMs
    ) {
      return
    }
    lastNotifiedUpdatedAtRef.current = overview.updatedAtMs
    if ('Notification' in window && window.Notification.permission === 'granted') {
      new window.Notification('Coco 提示词缓存临期提醒', {
        body: `当前活跃会话热缓存剩余约 ${overview.cacheTtlRemainSec} 秒。`
      })
    }
  }, [overview.cacheState, overview.cacheTtlRemainSec, overview.updatedAtMs, ttlRemind])

  const handleToggleTtlRemind = (): void => {
    setTtlRemind((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(TTL_REMIND_KEY, next ? '1' : '0')
      } catch {
        // 忽略受限环境存储异常
      }
      if (next && 'Notification' in window && window.Notification.permission === 'default') {
        void window.Notification.requestPermission().catch(() => {})
      }
      return next
    })
  }

  const handleCopyHandoff = (): void => {
    const md = buildHandoffBriefMarkdown(overview, snapshot)
    void navigator.clipboard
      ?.writeText(md)
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      })
      .catch(() => {})
  }

  const levelTone: 'ok' | 'warn' | 'danger' =
    overview.level === 'critical' ? 'danger' : overview.level === 'warning' ? 'warn' : 'ok'
  const levelLabel = !overview.tokensReported
    ? '观测中'
    : overview.level === 'critical'
      ? '警戒'
      : overview.level === 'warning'
        ? '偏高'
        : '正常'

  const cacheTone: 'ok' | 'warn' | 'cold' =
    overview.cacheState === 'expiring' ? 'warn' : overview.cacheState === 'warm' ? 'ok' : 'cold'

  return (
    <div className="coco-v2-ctx-body">
      <div className="coco-v2-ctx-scope-row">
        <div className="coco-v2-ctx-scope-pills" role="group" aria-label="上下文统计范围">
          <button
            type="button"
            className="coco-v2-ctx-pill"
            data-active={scope === 'global' ? 'true' : 'false'}
            onClick={() => setScope('global')}
          >
            本机全局
          </button>
          <button
            type="button"
            className="coco-v2-ctx-pill"
            data-active={scope === 'current' ? 'true' : 'false'}
            disabled={!hasActiveConversation}
            title={
              hasActiveConversation ? '仅看当前对话上下文' : '发起或打开对话后可查看单会话上下文'
            }
            onClick={() => setScope('current')}
          >
            当前对话
          </button>
        </div>

        <div className="coco-v2-ctx-actions">
          <button
            type="button"
            className="coco-v2-ctx-mini-btn"
            data-active={ttlRemind ? 'true' : 'false'}
            title="缓存临期前发送本机提醒（不自动发请求加热）"
            onClick={handleToggleTtlRemind}
          >
            {ttlRemind ? <Bell size={11} /> : <BellOff size={11} />}
            <span>临期提醒</span>
          </button>
          <button
            type="button"
            className="coco-v2-ctx-mini-btn"
            title="复制交接简报到剪贴板"
            onClick={handleCopyHandoff}
          >
            {copied ? <Check size={11} /> : <Copy size={11} />}
            <span>{copied ? '已复制' : '交接简报'}</span>
          </button>
        </div>
      </div>

      <section className="coco-v2-ctx-card">
        <div className="coco-v2-ctx-card-head">
          <span className="coco-v2-ctx-card-title">
            {scope === 'current' ? '当前对话上下文' : '活跃会话上下文'}
          </span>
          <div className="coco-v2-ctx-badges">
            {overview.tokensReported ? (
              <span className="coco-v2-ctx-badge" data-tone={levelTone}>
                {overview.usagePercent}%
              </span>
            ) : null}
            <span className="coco-v2-ctx-badge" data-tone={levelTone}>
              {levelLabel}
            </span>
          </div>
        </div>

        <div className="coco-v2-ctx-main-metric">
          {overview.tokensReported ? (
            <>
              <strong>{formatCompactTokens(overview.usedTokens)}</strong>
              <span className="coco-v2-ctx-sub">
                {' '}
                / {formatCompactTokens(overview.windowTokens)}
              </span>
            </>
          ) : (
            <span className="coco-v2-ctx-empty-val">
              {overview.hasSession
                ? `待上报 · ${overview.messageCount} 条消息`
                : '发起对话后实时追踪上下文占用'}
            </span>
          )}
        </div>

        <div className="coco-v2-quota-bar-track" aria-hidden="true">
          <div
            className="coco-v2-quota-bar-fill"
            data-tone={levelTone}
            style={{ width: `${Math.max(0, Math.min(100, overview.usagePercent))}%` }}
          />
        </div>

        {overview.hasSession ? (
          <div className="coco-v2-ctx-meta" title={overview.sessionTitle}>
            来源：{overview.sessionTitle}
          </div>
        ) : null}

        {overview.tokensReported ? (
          <div className="coco-v2-ctx-baseline-row">
            <span className="coco-v2-ctx-meta">
              含 CLI 内置工具与规则底座，续聊热窗内自动复用提示词缓存。
            </span>
            {canCompact ? (
              <button
                type="button"
                className="coco-v2-ctx-mini-btn"
                disabled={compacting}
                title="立即执行 /compact 压缩长对话历史上下文"
                onClick={() => void compactNow()}
              >
                <Minimize2 size={11} />
                <span>{compacting ? '压缩中…' : '压缩上下文'}</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {liveContextRows.length > 0 ? (
          <div className="coco-v2-ctx-breakdown">
            {liveContextRows.slice(0, 6).map((row, idx) => (
              <div key={`${row.name}-${idx}`} className="coco-v2-ctx-breakdown-row">
                <span className="coco-v2-ctx-breakdown-name" title={row.name}>
                  {row.name}
                  {row.deferred ? <span className="coco-v2-ctx-tag">按需</span> : null}
                </span>
                <span className="coco-v2-ctx-meta-inline">
                  {formatCompactTokens(row.tokens)}
                  {!row.deferred ? ` (${row.percentage}%)` : ''}
                </span>
              </div>
            ))}
          </div>
        ) : null}

        {overview.adviceText ? (
          <div className="coco-v2-ctx-advice">{overview.adviceText}</div>
        ) : null}

        <div className="coco-v2-ctx-ttl-row">
          <span className="coco-v2-ctx-ttl-label">
            <Timer size={12} />
            <span>提示词缓存 TTL</span>
          </span>
          <span className="coco-v2-ctx-ttl-val" data-tone={cacheTone}>
            {overview.cacheState === 'cold' ? '已冷却' : `约剩 ${overview.cacheTtlRemainSec}s`}
          </span>
        </div>
        <div className="coco-v2-quota-bar-track" aria-hidden="true">
          <div
            className="coco-v2-ctx-ttl-fill"
            data-tone={cacheTone}
            style={{ width: `${Math.max(0, Math.min(100, overview.cacheTtlPercent))}%` }}
          />
        </div>
      </section>

      <section className="coco-v2-ctx-card">
        <div className="coco-v2-ctx-card-head">
          <span className="coco-v2-ctx-card-title">累计 Token 与缓存</span>
          <span className="coco-v2-ctx-meta-inline">
            {tokenSummary.localSessionCount} 个离线会话
          </span>
        </div>

        <div className="coco-v2-ctx-grid">
          <div className="coco-v2-ctx-stat">
            <span className="coco-v2-ctx-stat-k">{agentName} 累计</span>
            <strong className="coco-v2-ctx-stat-v">{tokenSummary.agentTokenText}</strong>
          </div>
          <div className="coco-v2-ctx-stat">
            <span className="coco-v2-ctx-stat-k">缓存命中率</span>
            <strong className="coco-v2-ctx-stat-v">{tokenSummary.cacheHitText}</strong>
          </div>
          <div className="coco-v2-ctx-stat">
            <span className="coco-v2-ctx-stat-k">今日消耗</span>
            <strong className="coco-v2-ctx-stat-v">
              {tokenSummary.localTodayTokens > 0
                ? `${formatCompactTokens(tokenSummary.localTodayTokens)} tok`
                : '0'}
            </strong>
          </div>
          <div className="coco-v2-ctx-stat">
            <span className="coco-v2-ctx-stat-k">近 7 日累计</span>
            <strong className="coco-v2-ctx-stat-v">
              {tokenSummary.localSevenDayTokens > 0
                ? `${formatCompactTokens(tokenSummary.localSevenDayTokens)} tok`
                : tokenSummary.localTotalTokens > 0
                  ? `${formatCompactTokens(tokenSummary.localTotalTokens)} tok`
                  : '0'}
            </strong>
          </div>
        </div>

        {tokenSummary.note ? <div className="coco-v2-ctx-meta">{tokenSummary.note}</div> : null}
      </section>

      {snapshot?.agyDartInstalled && snapshot.savings ? (
        <section className="coco-v2-ctx-card">
          <div className="coco-v2-ctx-card-head">
            <span className="coco-v2-ctx-card-title">
              {scope === 'current' ? '本对话上下文节省' : '本机上下文节省'}
            </span>
            <span className="coco-v2-ctx-saving-pct">已省 {snapshot.savings.savingsPercent}%</span>
          </div>
          <div className="coco-v2-ctx-grid">
            <div className="coco-v2-ctx-stat">
              <span className="coco-v2-ctx-stat-k">已省 Token</span>
              <strong className="coco-v2-ctx-stat-v">
                ~{formatCompactTokens(snapshot.savings.savedTokens)}
              </strong>
            </div>
            <div className="coco-v2-ctx-stat">
              <span className="coco-v2-ctx-stat-k">过滤压缩</span>
              <strong className="coco-v2-ctx-stat-v">
                {formatByteSize(snapshot.savings.rawBytes)} →{' '}
                {formatByteSize(snapshot.savings.returnedBytes)}
              </strong>
            </div>
            <div className="coco-v2-ctx-stat">
              <span className="coco-v2-ctx-stat-k">索引分块</span>
              <strong className="coco-v2-ctx-stat-v">
                {snapshot.savings.indexedChunks}（{snapshot.savings.indexedSources} 源）
              </strong>
            </div>
            <div className="coco-v2-ctx-stat">
              <span className="coco-v2-ctx-stat-k">大文件拦截</span>
              <strong className="coco-v2-ctx-stat-v">
                {snapshot.savings.interceptionsCount} 次
              </strong>
            </div>
          </div>
        </section>
      ) : null}

      {snapshot?.agyDartInstalled && snapshot.storage ? (
        <section className="coco-v2-ctx-card">
          <div className="coco-v2-ctx-card-head">
            <span className="coco-v2-ctx-card-title-icon">
              <Database size={12} />
              <span>护栏与存储</span>
              <span className="coco-v2-ctx-tag">
                {snapshot.storage.guardrailTargetScope === 'current' ? '本会话' : '全局'}
              </span>
            </span>
            <span className="coco-v2-ctx-healthy">
              <ShieldCheck size={12} /> 健康
            </span>
          </div>

          <div className="coco-v2-ctx-guardrails">
            <button
              type="button"
              className="coco-v2-ctx-mini-btn"
              data-active={snapshot.storage.cliFilterEnabled ? 'true' : 'false'}
              disabled={togglingGuardrail !== null || snapshot.storage.cliFilterLockedByConfig}
              title={
                snapshot.storage.cliFilterLockedByConfig
                  ? '已在 ~/.agy-dart/config.json 中锁定'
                  : '点击切换 CLI 输出过滤（与 agy-dart 实时同步）'
              }
              onClick={() => void toggleGuardrail('cliFilter', !snapshot.storage!.cliFilterEnabled)}
            >
              CLI 过滤：{snapshot.storage.cliFilterEnabled ? '开' : '关'}
            </button>
            <button
              type="button"
              className="coco-v2-ctx-mini-btn"
              data-active={snapshot.storage.readDedupEnabled ? 'true' : 'false'}
              disabled={togglingGuardrail !== null || snapshot.storage.readDedupLockedByConfig}
              title={
                snapshot.storage.readDedupLockedByConfig
                  ? '已在 ~/.agy-dart/config.json 中锁定'
                  : '点击切换二次读去重（与 agy-dart 实时同步）'
              }
              onClick={() => void toggleGuardrail('readDedup', !snapshot.storage!.readDedupEnabled)}
            >
              读去重：{snapshot.storage.readDedupEnabled ? '开' : '关'}
            </button>
          </div>

          <div className="coco-v2-ctx-meta">
            {snapshot.storage.engineLabel} · {formatByteSize(snapshot.storage.dbBytes)} · 内联上限{' '}
            {snapshot.storage.inlineCapKb} KB
          </div>

          {guardrailError ? <div className="coco-v2-ctx-error">{guardrailError}</div> : null}
        </section>
      ) : null}

      {snapshot?.agyDartInstalled && scope === 'global' && snapshot.safety ? (
        <section className="coco-v2-ctx-card">
          <div className="coco-v2-ctx-card-head">
            <span className="coco-v2-ctx-card-title-icon">
              <ShieldAlert size={12} />
              <span>后台安检（近 {snapshot.safety.windowHours}h）</span>
            </span>
            <span className="coco-v2-ctx-meta-inline">
              后台占比 {snapshot.safety.backgroundSharePercent}%
            </span>
          </div>
          <div className="coco-v2-ctx-meta">
            常规 {snapshot.safety.precheckCalls}/{snapshot.safety.precheckLimit} · 重审{' '}
            {snapshot.safety.heavyCalls} 次（误判 {snapshot.safety.heavyFalsePositiveRate}% · 等待{' '}
            {formatDurationShort(snapshot.safety.heavyDurationMs)}）
          </div>
        </section>
      ) : null}
    </div>
  )
}
