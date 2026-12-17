import type React from 'react'
import { RefreshCw } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { getProviderDisplayName } from '../../../../shared/agent-usage/display/usage-provider-windows'
import { ClaudeSwitcherMenu } from '../status-bar/accounts/ClaudeSwitcherMenu'
import { CodexSwitcherMenu } from '../status-bar/accounts/CodexSwitcherMenu'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from '../status-bar/composition/status-bar-context-menu-policy'
import {
  USAGE_ROW_LEVELS,
  chooseUsageRowLayout
} from '../status-bar/composition/status-bar-usage-collapse'
import { useUsageRowWidths } from '../status-bar/composition/use-usage-row-widths'
import { isOwnerNotSetUpPlaceholder } from '../status-bar/usage/owner-usage-rate-limits'
import { ProviderDetailsMenu } from '../status-bar/usage/ProviderDetailsMenu'
import {
  ClippedRowProviderSegment,
  ProviderSegment,
  isUsageUrgent
} from '../status-bar/usage/StatusBarProviderSegment'
import { StatusBarUsageChangeNotices } from '../status-bar/usage/StatusBarUsageChangeNotices'
import { getUsageChipDescription } from '../status-bar/usage/UsageErrorAlert'
import { UsageRosterPanel } from '../status-bar/usage/UsageRosterPanel'
import { UsageOverflowChip } from '../status-bar/usage/usage-overflow-chip'
import { UsageUnitLabel, usageChipShowsPercentage } from '../status-bar/usage/usage-unit-label'
import type { CocoUsageBarController } from './use-coco-usage-bar-controller'

export function CocoStatusBarUsageArea({
  controller
}: {
  controller: CocoUsageBarController
}): React.JSX.Element {
  const t = useTranslate()
  const [usageAreaRef, rowWidths] = useUsageRowWidths()
  const {
    anyFetching,
    canSignInFromUsageRow,
    handleOpenProviderAccounts,
    handleRefresh,
    handleUsageDetails,
    handleUsageMenuOpenChange,
    hasVisibleUsageMeters,
    isRefreshing,
    ownerUsage,
    remoteOwner,
    rosterProviders,
    setStatusBarUsageMode,
    statusBarUsageMode,
    usageMenuFocusHandoff,
    usageMenuOpen,
    usagePercentageDisplay
  } = controller

  const isCompactBar = statusBarUsageMode === 'compact'
  const remoteHostLabel = remoteOwner?.label
  const refreshSpinning = isRefreshing || anyFetching

  const chipFacts = rosterProviders.map((p) => {
    const mode0 = isCompactBar || USAGE_ROW_LEVELS[0].tightestOnly ? 'compact' : 'verbose'
    const mode1 = isCompactBar || USAGE_ROW_LEVELS[1].tightestOnly ? 'compact' : 'verbose'
    const mode2 = isCompactBar || USAGE_ROW_LEVELS[2].tightestOnly ? 'compact' : 'verbose'
    return {
      provider: p.provider,
      urgent: isUsageUrgent(p),
      percentage: [
        usageChipShowsPercentage(p, mode0, t),
        usageChipShowsPercentage(p, mode1, t),
        usageChipShowsPercentage(p, mode2, t)
      ] as const
    }
  })

  const emptyCollapsed: string[] = []
  const layout =
    hasVisibleUsageMeters && rowWidths && rowWidths.available > 0
      ? chooseUsageRowLayout(rowWidths, chipFacts)
      : { level: 0 as const, collapsed: emptyCollapsed }

  const { compact: levelCompact, tightestOnly } = USAGE_ROW_LEVELS[layout.level]
  const chipCompact = isCompactBar || levelCompact
  const chipMode = isCompactBar || tightestOnly ? 'compact' : 'verbose'
  const collapsedSet = new Set(layout.collapsed)
  const shownProviders = rosterProviders.filter((p) => !collapsedSet.has(p.provider))
  const hiddenProviders = rosterProviders.filter((p) => collapsedSet.has(p.provider))
  const showUnitLabel = shownProviders.some((p) => usageChipShowsPercentage(p, chipMode, t))

  const triggerDescriptions = rosterProviders
    .map((p) => getUsageChipDescription(p, t) ?? getProviderDisplayName(p.provider))
    .filter(Boolean)
  const triggerAriaLabel =
    triggerDescriptions.length > 0
      ? triggerDescriptions.join('，')
      : t('auto.components.status.bar.UsageRosterPanel.title', 'Usage')

  return (
    <div ref={usageAreaRef} data-usage-area="" className="coco-orca-sb-usage">
      {hasVisibleUsageMeters ? (
        <div aria-hidden="true" inert className="coco-orca-sb-measure">
          <span data-measure-unit="">
            <UsageUnitLabel display={usagePercentageDisplay} compact={isCompactBar} />
          </span>
          <span data-measure-more="">
            <UsageOverflowChip
              hidden={rosterProviders}
              providerCount={rosterProviders.length}
              display={usagePercentageDisplay}
              hostLabel={remoteHostLabel}
            />
          </span>
          {rosterProviders.map((p) =>
            ([0, 1, 2] as const).map((level) => (
              <span
                key={`${p.provider}-${level}`}
                data-measure-chip={p.provider}
                data-measure-level={level}
              >
                <ProviderSegment
                  p={p}
                  compact={isCompactBar || USAGE_ROW_LEVELS[level].compact}
                  display={usagePercentageDisplay}
                  mode={
                    isCompactBar || USAGE_ROW_LEVELS[level].tightestOnly ? 'compact' : 'verbose'
                  }
                  barMode={statusBarUsageMode}
                  hostLabel={remoteHostLabel}
                  countdownActive={false}
                  measuring
                />
              </span>
            ))
          )}
        </div>
      ) : null}

      <div data-usage-row="" className="coco-orca-sb-usage-row">
        {hasVisibleUsageMeters ? (
          <StatusBarUsageChangeNotices hasVisibleUsageMeters={hasVisibleUsageMeters}>
            <DropdownMenu
              open={usageMenuOpen}
              onOpenChange={handleUsageMenuOpenChange}
              modal={false}
            >
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  data-usage-trigger=""
                  className="coco-orca-sb-trigger"
                  aria-label={triggerAriaLabel}
                  title={remoteHostLabel}
                >
                  {showUnitLabel ? (
                    <UsageUnitLabel display={usagePercentageDisplay} compact={isCompactBar} />
                  ) : null}
                  {shownProviders.map((p) => (
                    <ClippedRowProviderSegment
                      key={p.provider}
                      p={p}
                      compact={chipCompact}
                      display={usagePercentageDisplay}
                      mode={chipMode}
                      barMode={statusBarUsageMode}
                      hostLabel={remoteHostLabel}
                    />
                  ))}
                  {hiddenProviders.length > 0 ? (
                    <UsageOverflowChip
                      hidden={hiddenProviders}
                      providerCount={rosterProviders.length}
                      display={usagePercentageDisplay}
                      hostLabel={remoteHostLabel}
                    />
                  ) : null}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                align="start"
                sideOffset={8}
                collisionPadding={{ top: 8, bottom: 32, left: 8, right: 8 }}
                variant="picker"
                className="w-[440px] max-w-[calc(100vw-1rem)]"
                onPointerDownOutside={usageMenuFocusHandoff.onPointerDownOutside}
                onCloseAutoFocus={usageMenuFocusHandoff.onCloseAutoFocus}
                {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
              >
                <UsageRosterPanel
                  providers={rosterProviders}
                  display={usagePercentageDisplay}
                  statusBarUsageMode={statusBarUsageMode}
                  onStatusBarUsageModeChange={setStatusBarUsageMode}
                  isRefreshing={refreshSpinning}
                  onRefresh={() => {
                    void handleRefresh()
                  }}
                  onOpenProvider={handleOpenProviderAccounts}
                  onSignIn={handleOpenProviderAccounts}
                  canSignIn={() => canSignInFromUsageRow}
                  actionsAvailable={!ownerUsage.remoteUnreachable}
                  onUsageDetails={handleUsageDetails}
                  renderRow={(p, row) => {
                    if (isOwnerNotSetUpPlaceholder(p)) {
                      return null
                    }
                    if (p.provider === 'claude') {
                      return (
                        <ClaudeSwitcherMenu
                          claude={p}
                          ownerUsage={ownerUsage}
                          asSubmenu
                          triggerContent={row}
                        />
                      )
                    }
                    if (p.provider === 'codex') {
                      return (
                        <CodexSwitcherMenu
                          codex={p}
                          ownerUsage={ownerUsage}
                          asSubmenu
                          triggerContent={row}
                        />
                      )
                    }
                    return (
                      <ProviderDetailsMenu
                        provider={p}
                        asSubmenu
                        triggerContent={row}
                        ariaLabel={`${getProviderDisplayName(p.provider)} 额度详情`}
                      />
                    )
                  }}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </StatusBarUsageChangeNotices>
        ) : refreshSpinning ? (
          <span className="coco-orca-sb-empty-status">额度同步中…</span>
        ) : (
          <button
            type="button"
            className="coco-orca-sb-empty-btn"
            onClick={handleOpenProviderAccounts}
          >
            未检测到额度（登录 CLI 后显示）
          </button>
        )}

        <button
          type="button"
          data-usage-refresh=""
          className="coco-orca-sb-refresh-btn"
          data-refreshing={refreshSpinning ? 'true' : 'false'}
          title="刷新已用额度"
          aria-label="刷新已用额度"
          disabled={isRefreshing}
          onClick={() => {
            void handleRefresh()
          }}
        >
          <RefreshCw size={12} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}
