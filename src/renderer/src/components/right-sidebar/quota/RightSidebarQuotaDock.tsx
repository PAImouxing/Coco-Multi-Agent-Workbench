import React, { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useCocoCodexShellStore } from '../../coco-codex-shell/coco-codex-shell-store'

const QuotaDashboardPanel = lazy(() => import('./QuotaDashboardPanel'))

export function RightSidebarQuotaDock({ open }: { open: boolean }): React.JSX.Element | null {
  const cocoCodexShellEnabled = useCocoCodexShellStore((s) => s.shellEnabled)
  if (!open || cocoCodexShellEnabled) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <QuotaDashboardPanel />
    </Suspense>
  )
}
