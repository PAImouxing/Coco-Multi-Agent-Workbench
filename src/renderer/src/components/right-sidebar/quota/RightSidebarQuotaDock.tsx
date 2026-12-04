import React, { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'

const QuotaDashboardPanel = lazy(() => import('./QuotaDashboardPanel'))

export function RightSidebarQuotaDock({ open }: { open: boolean }): React.JSX.Element | null {
  if (!open) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <QuotaDashboardPanel />
    </Suspense>
  )
}
