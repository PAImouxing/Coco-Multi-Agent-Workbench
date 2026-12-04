import React, { useEffect, useRef, useState } from 'react'
import { Bell, BellOff, Check, Copy, Timer } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type {
  ContextDiagnosticsScope,
  ContextDiagnosticsSnapshot,
  ContextGuardrailKind
} from '../../../../../shared/agent-usage/rate-limits/context-diagnostics-types'
import {
  buildHandoffBriefMarkdown,
  type ActiveSessionContextOverview
} from './context-diagnostics-model'
import { formatCompactTokens } from './quota-local-usage-model'
import { AgyDartDiagnosticsCards } from './AgyDartDiagnosticsCards'

const TTL_REMIND_KEY = 'coco.rightSidebar.contextDiag.ttlRemind'

function readTtlRemindPref(): boolean {
  try {
    return window.localStorage.getItem(TTL_REMIND_KEY) === '1'
  } catch {
    return false
  }
}

export function ContextDiagnosticsView({
  scope,
  overview,
  snapshot,
  togglingGuardrail,
  guardrailError,
  onToggleGuardrail
}: {
  scope: ContextDiagnosticsScope
  overview: ActiveSessionContextOverview
  snapshot: ContextDiagnosticsSnapshot | null
  togglingGuardrail?: ContextGuardrailKind | null
  guardrailError?: string | null
  onToggleGuardrail?: (guardrail: ContextGuardrailKind, nextEnabled: boolean) => void
}): React.JSX.Element {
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

  const toggleTtlRemind = (): void => {
    setTtlRemind((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(TTL_REMIND_KEY, next ? '1' : '0')
      } catch {
        // Ignore storage failures.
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

  const levelBadgeClass =
    overview.level === 'critical'
      ? 'border-rose-500/30 bg-rose-500/12 text-rose-600 dark:text-rose-400'
      : overview.level === 'warning'
        ? 'border-amber-500/30 bg-amber-500/12 text-amber-600 dark:text-amber-400'
        : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
  const levelLabel =
    overview.level === 'critical' ? '警戒' : overview.level === 'warning' ? '偏高' : '正常'

  return (
    <div className="space-y-2.5">
      <section className="min-w-0 rounded-lg border border-border/80 bg-card/60 p-2.5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
          <span className="truncate text-[11.5px] font-semibold text-foreground">
            {scope === 'current' ? '当前对话上下文总览' : '最近活跃对话上下文总览'}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={toggleTtlRemind}
              className={cn(
                'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors',
                ttlRemind
                  ? 'border-primary/40 bg-primary/12 text-primary'
                  : 'border-border/80 bg-muted/40 text-muted-foreground hover:text-foreground'
              )}
              title="缓存临期前发送本机提醒（不自动发请求加热）"
            >
              {ttlRemind ? <Bell className="h-2.5 w-2.5" /> : <BellOff className="h-2.5 w-2.5" />}
              <span>临期提醒:{ttlRemind ? '开' : '关'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyHandoff}
              className="inline-flex items-center gap-1 rounded border border-border/80 bg-muted/40 px-1.5 py-0.5 text-[10px] text-foreground transition-colors hover:bg-accent"
              title="复制交接简报到剪贴板"
            >
              {copied ? (
                <Check className="h-2.5 w-2.5 text-emerald-500" />
              ) : (
                <Copy className="h-2.5 w-2.5" />
              )}
              <span>{copied ? '已复制' : '交接简报'}</span>
            </button>
          </div>
        </div>

        <div className="mt-2 flex min-w-0 flex-wrap items-baseline justify-between gap-1.5">
          <div className="min-w-0 truncate text-[15px] font-semibold tabular-nums text-foreground">
            {overview.tokensReported ? (
              <>
                {formatCompactTokens(overview.usedTokens)}{' '}
                <span className="text-[11px] font-normal text-muted-foreground">
                  / {formatCompactTokens(overview.windowTokens)}
                </span>
              </>
            ) : (
              <span className="text-[13px] font-medium text-muted-foreground">
                {overview.hasSession
                  ? `待上报 · ${overview.messageCount} 条消息`
                  : '未选中对话标签页'}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {overview.tokensReported ? (
              <span className="rounded border border-border/70 bg-muted/50 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-foreground">
                {overview.usagePercent}%
              </span>
            ) : null}
            <span
              className={cn(
                'rounded border px-1.5 py-0.5 text-[10px] font-medium',
                levelBadgeClass
              )}
            >
              {overview.tokensReported ? levelLabel : '观测中'}
            </span>
          </div>
        </div>

        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted/80">
          <div
            className="h-full rounded-full bg-primary/80 transition-[width] duration-300"
            style={{ width: `${Math.min(100, overview.usagePercent)}%` }}
          />
        </div>
        <div
          className="mt-1 truncate text-[10px] text-muted-foreground"
          title={overview.sessionTitle}
        >
          {scope === 'current' ? '当前对话' : '活跃会话'}：{overview.sessionTitle}
        </div>

        {overview.adviceText ? (
          <div className="mt-2 break-words rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-[10px] leading-relaxed text-amber-700 dark:text-amber-300">
            {overview.adviceText}
          </div>
        ) : null}
      </section>

      <section className="min-w-0 rounded-lg border border-border/80 bg-card/60 p-2.5">
        <div className="flex min-w-0 items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Timer className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate text-[11.5px] font-semibold text-foreground">
              提示词缓存 TTL
            </span>
          </div>
          <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
            {overview.cacheState === 'cold' ? '已冷却' : `约剩 ${overview.cacheTtlRemainSec}s`}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted/80">
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-300',
              overview.cacheState === 'expiring'
                ? 'bg-amber-500/90'
                : overview.cacheState === 'warm'
                  ? 'bg-emerald-500/85'
                  : 'bg-muted-foreground/30'
            )}
            style={{ width: `${overview.cacheTtlPercent}%` }}
          />
        </div>
        <p className="mt-1.5 text-[10px] text-muted-foreground">
          按活跃会话 5 分钟热缓存窗口纯本地估算，严禁自动发请求加热。
        </p>
      </section>

      <AgyDartDiagnosticsCards
        scope={scope}
        snapshot={snapshot}
        togglingGuardrail={togglingGuardrail}
        guardrailError={guardrailError}
        onToggleGuardrail={onToggleGuardrail}
      />
    </div>
  )
}
