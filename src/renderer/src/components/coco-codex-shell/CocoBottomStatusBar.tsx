import React, { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { ProviderRateLimits } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { useAppStore } from '@/store/index'
import { ProviderDetailsMenu } from '../status-bar/usage/ProviderDetailsMenu'
import { runWithFinally } from './coco-async-finally'

const STATUS_BAR_PROVIDER_ORDER = [
  { key: 'claude', label: 'Claude' },
  { key: 'antigravity', label: 'Antigravity' },
  { key: 'codex', label: 'Codex' },
  { key: 'cursor', label: 'Cursor' },
  { key: 'kimi', label: 'Kimi' },
  { key: 'grok', label: 'Grok' },
  { key: 'minimax', label: 'MiniMax' },
  { key: 'opencodeGo', label: 'OpenCode' },
  { key: 'zcode', label: 'ZCode' }
] as const

function hasVisibleUsage(
  provider: ProviderRateLimits | null | undefined
): provider is ProviderRateLimits {
  if (!provider || provider.status === 'unavailable') {
    return false
  }
  return Boolean(
    provider.session ||
    provider.weekly ||
    provider.fableWeekly ||
    provider.monthly ||
    provider.buckets?.length
  )
}

export function CocoBottomStatusBar(): React.JSX.Element {
  const rateLimits = useAppStore((s) => s.rateLimits)
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)
  const [refreshing, setRefreshing] = useState(false)

  const { providers, isSyncing } = useMemo(() => {
    if (!rateLimits) {
      return { providers: [], isSyncing: true }
    }
    const items: { key: string; label: string; provider: ProviderRateLimits }[] = []
    let fetching = false
    for (const entry of STATUS_BAR_PROVIDER_ORDER) {
      const candidate = rateLimits[entry.key]
      if (candidate?.status === 'fetching') {
        fetching = true
      }
      if (hasVisibleUsage(candidate)) {
        items.push({ key: entry.key, label: entry.label, provider: candidate })
      }
    }
    return { providers: items, isSyncing: fetching }
  }, [rateLimits])

  const handleRefresh = (): void => {
    if (refreshing) {
      return
    }
    setRefreshing(true)
    void runWithFinally(
      async () => {
        await refreshRateLimits()
      },
      () => setRefreshing(false)
    )
  }

  return (
    <footer className="coco-orca-statusbar" aria-label="底部状态条">
      <div className="coco-orca-sb-left">
        <div className="coco-orca-sb-usage">
          {providers.length > 0 ? (
            providers.map((item, idx) => (
              <React.Fragment key={item.key}>
                {idx > 0 ? <span className="coco-orca-sb-sep" aria-hidden="true" /> : null}
                <ProviderDetailsMenu
                  provider={item.provider}
                  ariaLabel={`${item.label} 额度详情`}
                />
              </React.Fragment>
            ))
          ) : refreshing || isSyncing ? (
            <span>额度同步中…</span>
          ) : (
            <span>未检测到额度（登录 CLI 后显示）</span>
          )}
        </div>
        <button
          type="button"
          className="coco-orca-sb-refresh-btn"
          data-refreshing={refreshing ? 'true' : 'false'}
          title="刷新已用额度"
          aria-label="刷新已用额度"
          disabled={refreshing}
          onClick={handleRefresh}
        >
          <RefreshCw size={12} strokeWidth={1.8} />
        </button>
      </div>
    </footer>
  )
}
