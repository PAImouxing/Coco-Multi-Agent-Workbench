import React, { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import type { AppChromeLayout } from '@/app-shell/chrome/use-app-chrome-layout'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import { CocoCrossModelReviewDrawer } from './CocoCrossModelReviewDrawer'
import type { useCocoCrossModelReview } from './use-coco-cross-model-review'
import type { CocoAgentEntry, CocoDrawerKind, CocoShellSection } from './coco-codex-shell-types'

const RightSidebar = lazy(() => import('@/components/right-sidebar/RightSidebar'))

export function CocoShellSidePanels(props: {
  showHealthCenter: boolean
  activeSection: CocoShellSection
  activeDrawer: CocoDrawerKind
  showDiffSidebar: boolean
  layout: AppChromeLayout
  currentAgent: CocoAgentEntry | null
  crossReview: ReturnType<typeof useCocoCrossModelReview>
  onCloseDrawer: () => void
}): React.JSX.Element {
  const {
    showHealthCenter,
    activeSection,
    activeDrawer,
    showDiffSidebar,
    layout,
    currentAgent,
    crossReview,
    onCloseDrawer
  } = props

  return (
    <>
      {!showHealthCenter &&
      activeSection === 'chat' &&
      activeDrawer === 'review' &&
      currentAgent ? (
        <CocoCrossModelReviewDrawer
          authorAgentId={currentAgent.id}
          authorAgentName={currentAgent.name}
          review={crossReview}
          onClose={onCloseDrawer}
        />
      ) : null}

      {!showHealthCenter && showDiffSidebar ? (
        <RecoverableRenderErrorBoundary
          boundaryId="coco-v2.right-sidebar"
          surface="right-sidebar"
          resetKey={layout.rightSidebarTab}
          title="右侧边栏异常"
          description="重试加载 Diff 与文件树侧栏。"
        >
          <Suspense fallback={null}>
            <RightSidebar />
          </Suspense>
        </RecoverableRenderErrorBoundary>
      ) : null}
    </>
  )
}
