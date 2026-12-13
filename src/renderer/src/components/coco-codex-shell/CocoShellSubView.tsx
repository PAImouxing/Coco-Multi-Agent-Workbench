import React, { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import type { CocoShellSection, CocoTeamArea } from './coco-codex-shell-types'
import type { TaskCenterSourceNavTarget } from './CocoTaskCenterView'

const CocoTeamRoomView = lazy(() =>
  import('./CocoTeamRoomView').then((m) => ({ default: m.CocoTeamRoomView }))
)
const CocoBotTeamView = lazy(() =>
  import('./CocoBotTeamView').then((m) => ({ default: m.CocoBotTeamView }))
)
const CocoCustomizeView = lazy(() =>
  import('./CocoCustomizeView').then((m) => ({ default: m.CocoCustomizeView }))
)
const CocoAutomationsView = lazy(() =>
  import('./CocoAutomationsView').then((m) => ({ default: m.CocoAutomationsView }))
)
const CocoSettingsView = lazy(() =>
  import('./CocoSettingsView').then((m) => ({ default: m.CocoSettingsView }))
)
const CocoTaskCenterView = lazy(() =>
  import('./CocoTaskCenterView').then((m) => ({ default: m.CocoTaskCenterView }))
)

export function CocoShellSubView(props: {
  activeSection: CocoShellSection
  activeTeamArea: CocoTeamArea
  sidebarCollapsed?: boolean
  onBackToChat?: () => void
  onNavigateFromTaskCenter?: (target: TaskCenterSourceNavTarget) => void
  onOpenDiff: () => void
  onOpenTerminal: () => void
}): React.JSX.Element | null {
  const {
    activeSection,
    activeTeamArea,
    sidebarCollapsed,
    onBackToChat,
    onNavigateFromTaskCenter,
    onOpenDiff,
    onOpenTerminal
  } = props
  if (activeSection === 'chat') {
    return null
  }
  return (
    <Suspense fallback={null}>
      {activeSection === 'tasks' ? (
        <CocoTaskCenterView
          sidebarCollapsed={sidebarCollapsed}
          onBackToChat={onBackToChat ?? (() => {})}
          onNavigateSource={onNavigateFromTaskCenter}
        />
      ) : activeSection === 'team' ? (
        activeTeamArea === 'pipeline' ? (
          <CocoBotTeamView />
        ) : (
          <CocoTeamRoomView onOpenDiff={onOpenDiff} onOpenTerminal={onOpenTerminal} />
        )
      ) : activeSection === 'automations' ? (
        <CocoAutomationsView />
      ) : activeSection === 'customize' ? (
        <CocoCustomizeView />
      ) : (
        <CocoSettingsView />
      )}
    </Suspense>
  )
}
