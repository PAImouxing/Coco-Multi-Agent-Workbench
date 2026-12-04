import React from 'react'
import { Database, ShieldAlert, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type {
  ContextDiagnosticsScope,
  ContextDiagnosticsSnapshot,
  ContextGuardrailKind
} from '../../../../../shared/agent-usage/rate-limits/context-diagnostics-types'
import { formatByteSize, formatDurationShort } from './context-diagnostics-model'
import { formatCompactTokens } from './quota-local-usage-model'

export function AgyDartDiagnosticsCards({
  scope,
  snapshot,
  togglingGuardrail,
  guardrailError,
  onToggleGuardrail
}: {
  scope: ContextDiagnosticsScope
  snapshot: ContextDiagnosticsSnapshot | null
  togglingGuardrail?: ContextGuardrailKind | null
  guardrailError?: string | null
  onToggleGuardrail?: (guardrail: ContextGuardrailKind, nextEnabled: boolean) => void
}): React.JSX.Element | null {
  if (!snapshot?.agyDartInstalled) {
    return null
  }
  return (
    <>
      {snapshot.savings ? (
        <section className="min-w-0 rounded-lg border border-border/80 bg-card/60 p-2.5">
          <div className="flex min-w-0 items-center justify-between gap-1.5">
            <span className="truncate text-[11.5px] font-semibold text-foreground">
              {scope === 'current' ? '本对话上下文节省率' : '本机累计上下文节省率'}
            </span>
            <span className="shrink-0 text-[10.5px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              已省 {snapshot.savings.savingsPercent}%
            </span>
          </div>
          <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(100px,1fr))] gap-1.5">
            <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="truncate text-[10px] text-muted-foreground">已省 Token</div>
              <div className="mt-0.5 truncate text-[12.5px] font-semibold tabular-nums text-foreground">
                ~{formatCompactTokens(snapshot.savings.savedTokens)}
              </div>
            </div>
            <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="truncate text-[10px] text-muted-foreground">已过滤数据</div>
              <div className="mt-0.5 truncate text-[11px] font-semibold tabular-nums text-foreground">
                {formatByteSize(snapshot.savings.rawBytes)} →{' '}
                {formatByteSize(snapshot.savings.returnedBytes)}
              </div>
            </div>
            <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="truncate text-[10px] text-muted-foreground">本地索引分块</div>
              <div className="mt-0.5 truncate text-[12.5px] font-semibold tabular-nums text-foreground">
                {snapshot.savings.indexedChunks}
              </div>
              <div className="truncate text-[9.5px] text-muted-foreground">
                共 {snapshot.savings.indexedSources} 个来源
              </div>
            </div>
            <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="truncate text-[10px] text-muted-foreground">大文件拦截</div>
              <div className="mt-0.5 truncate text-[12.5px] font-semibold tabular-nums text-foreground">
                {snapshot.savings.interceptionsCount} 次
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {scope === 'global' && snapshot.safety ? (
        <section className="min-w-0 rounded-lg border border-border/80 bg-card/60 p-2.5">
          <div className="flex min-w-0 items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span className="truncate text-[11.5px] font-semibold text-foreground">
                后台安检监测（本机全局）
              </span>
            </div>
            <span className="shrink-0 text-[10px] text-muted-foreground">
              近 {snapshot.safety.windowHours}h · 5m 重审 {snapshot.safety.recentHeavy5mCount} 次
            </span>
          </div>
          <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(100px,1fr))] gap-1.5">
            <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="truncate text-[10px] text-muted-foreground">常规安检</div>
              <div className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-foreground">
                {snapshot.safety.precheckCalls} / {snapshot.safety.precheckLimit}
              </div>
            </div>
            <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="truncate text-[10px] text-muted-foreground">大模型白审</div>
              <div className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-foreground">
                {snapshot.safety.heavyCalls} 次（误判 {snapshot.safety.heavyFalsePositiveRate}%）
              </div>
            </div>
            <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="truncate text-[10px] text-muted-foreground">后台请求占比</div>
              <div className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-foreground">
                {snapshot.safety.backgroundSharePercent}%
              </div>
            </div>
            <div className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
              <div className="truncate text-[10px] text-muted-foreground">累计等待耗时</div>
              <div className="mt-0.5 truncate text-[12px] font-semibold tabular-nums text-foreground">
                {formatDurationShort(snapshot.safety.heavyDurationMs)}
              </div>
            </div>
          </div>
          {snapshot.safety.topReason ? (
            <div className="mt-1.5 truncate text-[10px] text-muted-foreground">
              主触发：{snapshot.safety.topReason.name}（{snapshot.safety.topReason.count} 次 ·{' '}
              {snapshot.safety.topReason.sharePercent}%）
            </div>
          ) : null}
        </section>
      ) : null}

      {snapshot.storage ? (
        <section className="min-w-0 rounded-lg border border-border/80 bg-card/60 p-2.5">
          <div className="flex min-w-0 items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <Database className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate text-[11.5px] font-semibold text-foreground">
                护栏与存储健康
              </span>
              <span
                className="shrink-0 rounded border border-border/70 bg-muted/40 px-1 py-0.2 text-[9.5px] text-muted-foreground"
                title={
                  snapshot.storage.guardrailTargetScope === 'current'
                    ? '当前对话已命中 agy-dart 会话，开关仅作用于本对话'
                    : '当前对话未命中 agy-dart 会话（或处于全局视图），开关直接作用于全局'
                }
              >
                {snapshot.storage.guardrailTargetScope === 'current' ? '本会话' : '全局'}
              </span>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-3 w-3" /> 健康
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
            <button
              type="button"
              disabled={
                !onToggleGuardrail ||
                togglingGuardrail !== null ||
                snapshot.storage.cliFilterLockedByConfig
              }
              aria-pressed={snapshot.storage.cliFilterEnabled}
              onClick={() => onToggleGuardrail?.('cliFilter', !snapshot.storage!.cliFilterEnabled)}
              title={
                snapshot.storage.cliFilterLockedByConfig
                  ? '已在 ~/.agy-dart/config.json 中硬禁用'
                  : `点击切换${snapshot.storage.guardrailTargetScope === 'current' ? '当前对话' : '全局'} CLI 输出过滤（与 agy-dart 实时同步）`
              }
              className={cn(
                'cursor-pointer rounded border px-1.5 py-0.5 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55',
                snapshot.storage.cliFilterEnabled
                  ? 'border-primary/40 bg-primary/12 text-primary hover:bg-primary/20'
                  : 'border-border/70 bg-muted/40 text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              CLI 过滤：{snapshot.storage.cliFilterEnabled ? '开' : '关'}
            </button>
            <button
              type="button"
              disabled={
                !onToggleGuardrail ||
                togglingGuardrail !== null ||
                snapshot.storage.readDedupLockedByConfig
              }
              aria-pressed={snapshot.storage.readDedupEnabled}
              onClick={() => onToggleGuardrail?.('readDedup', !snapshot.storage!.readDedupEnabled)}
              title={
                snapshot.storage.readDedupLockedByConfig
                  ? '已在 ~/.agy-dart/config.json 中硬禁用'
                  : `点击切换${snapshot.storage.guardrailTargetScope === 'current' ? '当前对话' : '全局'}二次读去重（与 agy-dart 实时同步）`
              }
              className={cn(
                'cursor-pointer rounded border px-1.5 py-0.5 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55',
                snapshot.storage.readDedupEnabled
                  ? 'border-primary/40 bg-primary/12 text-primary hover:bg-primary/20'
                  : 'border-border/70 bg-muted/40 text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              读去重：{snapshot.storage.readDedupEnabled ? '开' : '关'}
            </button>
            <span className="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 text-muted-foreground">
              {snapshot.storage.engineLabel} · {formatByteSize(snapshot.storage.dbBytes)}
            </span>
            <span className="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 text-muted-foreground">
              内联上限 {snapshot.storage.inlineCapKb} KB
            </span>
          </div>
          {guardrailError ? (
            <div className="mt-1.5 break-words text-[10px] text-destructive">{guardrailError}</div>
          ) : null}
        </section>
      ) : null}
    </>
  )
}
