import { describe, expect, it } from 'vitest'
import { isUpdateCardVisible } from './update-card-visibility'
import { appUpdateNotice } from '../../status-bar/attention/attention-update-notices'
import type { Translate } from '@/i18n/use-translate'

const stubTranslate: Translate = ((_key: string, defaultValue?: string) =>
  defaultValue ?? '') as Translate

describe('isUpdateCardVisible', () => {
  it('hides available card when collapsed to status bar', () => {
    const status = { state: 'available', version: '1.0.2', changelog: null } as const
    expect(
      isUpdateCardVisible({
        status,
        dismissedVersion: null,
        cachedVersion: '1.0.2',
        updateUserInitiatedCycle: false,
        collapsed: false
      })
    ).toBe(true)

    expect(
      isUpdateCardVisible({
        status,
        dismissedVersion: null,
        cachedVersion: '1.0.2',
        updateUserInitiatedCycle: false,
        collapsed: true
      })
    ).toBe(false)
  })

  it('hides downloading and downloaded cards when collapsed', () => {
    expect(
      isUpdateCardVisible({
        status: { state: 'downloading', version: '1.0.2', percent: 42 },
        dismissedVersion: null,
        cachedVersion: '1.0.2',
        updateUserInitiatedCycle: false,
        collapsed: true
      })
    ).toBe(false)

    expect(
      isUpdateCardVisible({
        status: { state: 'downloaded', version: '1.0.2' },
        dismissedVersion: null,
        cachedVersion: '1.0.2',
        updateUserInitiatedCycle: false,
        collapsed: true
      })
    ).toBe(false)
  })
})

describe('appUpdateNotice', () => {
  it('surfaces available Coco update in the status bar when not auto-downloading', () => {
    const notice = appUpdateNotice(
      { state: 'available', version: '1.0.2', changelog: null },
      stubTranslate
    )
    expect(notice).not.toBeNull()
    expect(notice?.name).toBe('Coco')
    expect(notice?.status).toBe('v1.0.2')
    expect(notice?.attention).toBe(true)

    expect(
      appUpdateNotice(
        { state: 'available', version: '1.0.2', changelog: null, automaticDownload: true },
        stubTranslate
      )
    ).toBeNull()
  })
})
