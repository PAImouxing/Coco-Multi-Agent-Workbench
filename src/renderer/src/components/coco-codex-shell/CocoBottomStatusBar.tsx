import React, { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { runWithFinally } from './coco-async-finally'
import { resolveCocoAgentQuota } from './coco-codex-quota-helper'
import { BUILTIN_COCO_AGENTS } from './coco-codex-shell-store'

const STATUS_BAR_PROVIDERS = [
  { id: 'claude', label: 'Claude' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'codex', label: 'Codex' }
] as const

export function CocoBottomStatusBar(): React.JSX.Element {
  const rateLimits = useAppStore((s) => s.rateLimits)
  const refreshRateLimits = useAppStore((s) => s.refreshRateLimits)
  const [refreshing, setRefreshing] = useState(false)

  const usageItems = useMemo(() => {
    const items: { id: string; label: string; usedPercent: number }[] = []
    for (const provider of STATUS_BAR_PROVIDERS) {
      const agent = BUILTIN_COCO_AGENTS.find((entry) => entry.id === provider.id)
      if (!agent) {
        continue
      }
      const snapshot = resolveCocoAgentQuota(agent, rateLimits)
      if (snapshot.primaryRemainPercent === null) {
        continue
      }
      const usedPercent = Math.max(
        0,
        Math.min(100, Math.round(100 - snapshot.primaryRemainPercent))
      )
      items.push({ id: provider.id, label: provider.label, usedPercent })
    }
    return items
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
          {usageItems.length > 0 ? (
            usageItems.map((item, idx) => (
              <React.Fragment key={item.id}>
                {idx > 0 ? <span className="coco-orca-sb-sep" aria-hidden="true" /> : null}
                <span className="coco-orca-sb-item">
                  <span>{item.label}</span>
                  <span className="coco-orca-sb-pct">{item.usedPercent}%</span>
                </span>
              </React.Fragment>
            ))
          ) : (
            <span>额度同步中</span>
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
