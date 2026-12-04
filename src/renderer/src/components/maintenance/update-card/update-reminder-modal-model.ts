import type { UpdateStatus } from '../../../../../shared/updater/update-status-types'

export type UpdateReminderModalState = {
  visible: boolean
  version: string | null
  phase: 'available' | 'downloading' | 'downloaded' | 'error' | null
  percent: number
  installing: boolean
  errorMessage: string | null
}

/**
 * Shows the centered update reminder modal on every app launch whenever a newer release
 * is available/downloading/downloaded, unless snoozed for the current in-memory session only.
 */
export function resolveUpdateReminderModalState(
  status: UpdateStatus,
  snoozedVersionInSession: string | null
): UpdateReminderModalState {
  if (
    status.state === 'available' ||
    status.state === 'downloading' ||
    status.state === 'downloaded'
  ) {
    const version = status.version?.trim() || null
    if (!version || snoozedVersionInSession === version) {
      return {
        visible: false,
        version,
        phase: null,
        percent: 0,
        installing: false,
        errorMessage: null
      }
    }
    return {
      visible: true,
      version,
      phase: status.state,
      percent:
        status.state === 'downloading'
          ? Math.max(0, Math.min(100, Math.round(status.percent)))
          : 100,
      installing: status.state === 'downloaded' && Boolean(status.installing),
      errorMessage: null
    }
  }

  if (status.state === 'error' && status.version && snoozedVersionInSession !== status.version) {
    return {
      visible: true,
      version: status.version,
      phase: 'error',
      percent: 0,
      installing: false,
      errorMessage: status.message
    }
  }

  return {
    visible: false,
    version: null,
    phase: null,
    percent: 0,
    installing: false,
    errorMessage: null
  }
}
