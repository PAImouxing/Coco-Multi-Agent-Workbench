import { ShortcutKeyCombo } from '../../ui/ShortcutKeyCombo'
import type { ShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import logo from '../../../../../../resources/logo.svg'
import { useTranslate } from '@/i18n/use-translate'

export type LandingShortcutItem = {
  id: string
  shortcut: ShortcutKeyComboDetails
  action: string
}

export const LANDING_ACTION_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 bg-card/65 backdrop-blur-md border border-border/80 text-foreground font-medium text-sm px-4 py-2 rounded-md cursor-pointer hover:bg-accent transition-colors'

export function LandingBrand(): React.JSX.Element {
  const t = useTranslate()
  return (
    <img
      src={logo}
      alt={t('auto.components.Landing.520304a067', 'Coco logo')}
      className="size-11 opacity-95 drop-shadow-sm select-none"
    />
  )
}

export function LandingShortcutList({
  shortcuts
}: {
  shortcuts: readonly LandingShortcutItem[]
}): React.JSX.Element {
  return (
    <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
      {shortcuts.map((shortcut) => (
        <div key={shortcut.id} className="inline-flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{shortcut.action}</span>
          <ShortcutKeyCombo
            keys={shortcut.shortcut.keys}
            doubleTap={shortcut.shortcut.doubleTap}
            separatorClassName="mx-0.5 text-[10px] text-muted-foreground"
          />
        </div>
      ))}
    </div>
  )
}
