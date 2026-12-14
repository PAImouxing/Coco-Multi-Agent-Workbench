import React, { useMemo, useState } from 'react'
import { Layers, RefreshCw, Sparkles } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useCocoWorkspaceModeStore } from '@/store/coco-workspace-mode'
import {
  getAllCocoAgents,
  useCocoCodexShellStore
} from '@/components/coco-codex-shell/coco-codex-shell-store'
import { resolveCocoAgentQuota } from '@/components/coco-codex-shell/coco-codex-quota-helper'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'

const FEATURED_PROVIDER_IDS = ['claude', 'codex', 'antigravity', 'gemini-web'] as const

export function CocoUsageStatusSegment(): React.JSX.Element {
  const rateLimits = useAppStore((s) => s.rateLimits)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)
  const openHealthPage = useAppStore((s) => s.openHealthPage)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const mode = useCocoWorkspaceModeStore((s) => s.mode)
  const toggleMode = useCocoWorkspaceModeStore((s) => s.toggleMode)
  const [refreshing, setRefreshing] = useState(false)

  const providerQuotas = useMemo(() => {
    const allAgents = getAllCocoAgents(customAgents)
    return FEATURED_PROVIDER_IDS.map((id) => allAgents.find((agent) => agent.id === id))
      .filter((agent): agent is NonNullable<typeof agent> => Boolean(agent))
      .map((agent) => ({
        agent,
        quota: resolveCocoAgentQuota(agent, rateLimits)
      }))
  }, [customAgents, rateLimits])

  const visibleQuotas = useMemo(() => {
    const withPercent = providerQuotas.filter((item) => item.quota.primaryRemainPercent !== null)
    return withPercent.length > 0 ? withPercent : providerQuotas.slice(0, 2)
  }, [providerQuotas])

  const handleRefresh = (event: React.MouseEvent): void => {
    event.stopPropagation()
    if (refreshing) {
      return
    }
    setRefreshing(true)
    void Promise.resolve(fetchRateLimits()).finally(() => {
      setRefreshing(false)
    })
  }

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex h-5 items-center gap-2 rounded px-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="查看模型用量与健康状态"
          >
            <span className="font-medium text-foreground/80">已用</span>
            <span className="h-3 w-px bg-border" aria-hidden />
            {visibleQuotas.map(({ agent, quota }) => {
              const remain = quota.primaryRemainPercent
              const usedPercent =
                remain !== null ? Math.max(0, Math.min(100, Math.round(100 - remain))) : null
              const isLow = remain !== null && remain <= 15
              return (
                <span key={agent.id} className="inline-flex items-center gap-1 tabular-nums">
                  <span className="text-muted-foreground">{agent.name}</span>
                  <span
                    className={cn('font-medium', isLow ? 'text-destructive' : 'text-foreground')}
                  >
                    {usedPercent !== null ? `${usedPercent}%` : '—'}
                  </span>
                </span>
              )
            })}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" side="top" sideOffset={6} className="w-72">
          <div className="flex flex-col">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-xs font-semibold text-foreground">多模型用量概览</span>
              <button
                type="button"
                onClick={() => openHealthPage()}
                className="text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                健康中心 →
              </button>
            </div>
            <div className="mt-2.5 flex flex-col gap-2">
              {providerQuotas.map(({ agent, quota }) => (
                <div key={agent.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">{agent.name}</div>
                    <div className="truncate text-2xs text-muted-foreground">
                      {quota.primaryResetText || quota.sourceLabel}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-medium text-foreground tabular-nums">
                    {quota.primaryValue}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2.5 border-t border-border pt-2 text-2xs text-muted-foreground">
              仅展示官方 CLI / API 合规缓存数据，不抓取账号凭据。
            </p>
          </div>
        </PopoverContent>
      </Popover>

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={handleRefresh}
            aria-label="重新读取缓存用量"
            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <RefreshCw className={cn('size-3', refreshing && 'animate-spin')} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          重新读取本地缓存用量（不触发高频私有轮询）
        </TooltipContent>
      </Tooltip>

      <span className="h-3 w-px bg-border" aria-hidden />

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={toggleMode}
            data-coco-workspace-mode={mode}
            aria-label={
              mode === 'simple'
                ? '当前简洁模式，点击切换专业开发模式'
                : '当前专业开发模式，点击切换简洁模式'
            }
            className="inline-flex h-5 items-center gap-1 rounded px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {mode === 'simple' ? (
              <>
                <Sparkles className="size-3" />
                <span>简洁模式</span>
              </>
            ) : (
              <>
                <Layers className="size-3" />
                <span>专业模式</span>
              </>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          {mode === 'simple'
            ? '点击切换到专业开发模式（展开全部 Orca 高级工作台与设置项）'
            : '点击切换回简洁模式（仅保留高频入口，零门槛更清爽）'}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
