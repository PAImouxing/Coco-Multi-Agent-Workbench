import type {
  GlobalSettingsBase,
  WindowCloseBehavior
} from '../../../../shared/settings/global-settings-base'

export function resolveWindowCloseBehavior(
  settings:
    | Partial<Pick<GlobalSettingsBase, 'windowCloseBehavior' | 'minimizeToTrayOnClose'>>
    | null
    | undefined
): WindowCloseBehavior {
  if (
    settings?.windowCloseBehavior === 'ask' ||
    settings?.windowCloseBehavior === 'tray' ||
    settings?.windowCloseBehavior === 'quit'
  ) {
    return settings.windowCloseBehavior
  }
  return settings?.minimizeToTrayOnClose === true ? 'tray' : 'ask'
}
