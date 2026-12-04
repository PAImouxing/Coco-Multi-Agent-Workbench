import { describe, expect, it } from 'vitest'
import { resolveUpdateReminderModalState } from './update-reminder-modal-model'

describe('resolveUpdateReminderModalState', () => {
  it('shows modal on launch when a newer version is available and hides when already latest', () => {
    const available = resolveUpdateReminderModalState(
      { state: 'available', version: '1.0.1', changelog: null },
      null
    )
    expect(available.visible).toBe(true)
    expect(available.phase).toBe('available')
    expect(available.version).toBe('1.0.1')

    const latest = resolveUpdateReminderModalState({ state: 'not-available' }, null)
    expect(latest.visible).toBe(false)
  })

  it('snoozes only the matching version in the current session and re-shows on fresh launch', () => {
    const snoozed = resolveUpdateReminderModalState(
      { state: 'available', version: '1.0.1', changelog: null },
      '1.0.1'
    )
    expect(snoozed.visible).toBe(false)

    // Fresh launch resets in-memory snooze to null, so the modal pops up again.
    const nextLaunch = resolveUpdateReminderModalState(
      { state: 'available', version: '1.0.1', changelog: null },
      null
    )
    expect(nextLaunch.visible).toBe(true)

    // Even within the same session, an even newer version re-triggers the modal.
    const newer = resolveUpdateReminderModalState(
      { state: 'available', version: '1.0.2', changelog: null },
      '1.0.1'
    )
    expect(newer.visible).toBe(true)
  })

  it('tracks downloading progress and downloaded install state', () => {
    const downloading = resolveUpdateReminderModalState(
      { state: 'downloading', version: '1.0.1', percent: 42.6 },
      null
    )
    expect(downloading.visible).toBe(true)
    expect(downloading.phase).toBe('downloading')
    expect(downloading.percent).toBe(43)

    const downloaded = resolveUpdateReminderModalState(
      { state: 'downloaded', version: '1.0.1', installing: false },
      null
    )
    expect(downloaded.visible).toBe(true)
    expect(downloaded.phase).toBe('downloaded')
  })
})
