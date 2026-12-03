import React from 'react'
import { DropdownMenuLabel } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '../../../store/index'
import { normalizeUsagePercentageDisplay } from '../../../../../shared/agent-usage/display/usage-percentage-display'

export function AccountSwitchList({
  heading,
  children
}: {
  heading: string
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const display = normalizeUsagePercentageDisplay(
    useAppStore((state) => state.usagePercentageDisplay)
  )
  return (
    <div className="pb-1">
      <DropdownMenuLabel>
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate">{heading}</span>
          <span className="flex shrink-0 items-end gap-1 text-right">
            <span className="min-w-9 whitespace-nowrap">
              {display === 'used'
                ? t('auto.components.status.bar.AccountSwitchList.used', 'Used')
                : t('auto.components.status.bar.AccountSwitchList.left', 'Left')}
            </span>
          </span>
        </span>
      </DropdownMenuLabel>
      <div className="max-h-[min(300px,40vh)] overflow-y-auto scrollbar-sleek">{children}</div>
    </div>
  )
}

/** Groups accounts that need a sign-in below the usable ones. */
export function AccountSwitchSignedOutHeading(): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenuLabel className="mt-1">
      {t('auto.components.status.bar.StatusBar.signedOutAccounts', 'Signed out')}
    </DropdownMenuLabel>
  )
}

/** Groups the usable accounts; sign-in rows render separately below. */
export function AccountSwitchSection({
  heading,
  targets,
  panelShowsActiveAccount,
  children
}: {
  heading: string
  targets: readonly { active: boolean }[]
  panelShowsActiveAccount: boolean
  children: React.ReactNode
}): React.ReactNode {
  if (panelShowsActiveAccount && targets.length === 1 && targets[0].active) {
    return null
  }
  return <AccountSwitchList heading={heading}>{children}</AccountSwitchList>
}
