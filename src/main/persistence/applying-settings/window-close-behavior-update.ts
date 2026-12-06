import type { GlobalSettings } from '../../../shared/settings/global-settings-types'

export function applyWindowCloseBehaviorUpdate(
  updates: Partial<GlobalSettings>,
  sanitizedUpdates: Partial<GlobalSettings>
): void {
  const cb = updates.windowCloseBehavior
  if (cb === 'ask' || cb === 'tray' || cb === 'quit') {
    sanitizedUpdates.windowCloseBehavior = cb
    sanitizedUpdates.minimizeToTrayOnClose = cb === 'tray'
  } else if ('minimizeToTrayOnClose' in updates) {
    const minimizeToTray = updates.minimizeToTrayOnClose === true
    sanitizedUpdates.minimizeToTrayOnClose = minimizeToTray
    sanitizedUpdates.windowCloseBehavior = minimizeToTray ? 'tray' : 'quit'
  }
}
