// @vitest-environment happy-dom
import { useSyncExternalStore } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateStatus } from '../../../../../shared/updater/update-status-types'
import { UpdateCard } from './UpdateCard'
import {
  clearIgnoredUpdateVersion,
  clearPendingUpdateInstall,
  readIgnoredUpdateVersion,
  readPendingUpdateInstall,
  recordPendingUpdateInstall,
  usePendingUpdateInstallVerification,
  verifyPendingUpdateInstall
} from './update-version-verification'

type MockStoreState = {
  updateStatus: UpdateStatus
  setUpdateStatus: (status: UpdateStatus) => void
  updateChangelog: null
  updateUserInitiatedCycle: boolean
  dismissedUpdateVersion: string | null
  clearDismissedUpdateVersion: () => void
  dismissUpdate: ReturnType<typeof vi.fn>
  updateCardCollapsed: boolean
  setUpdateCardCollapsed: (collapsed: boolean) => void
  updateReassuranceSeen: boolean
  markUpdateReassuranceSeen: ReturnType<typeof vi.fn>
  retainedUpdateTarget: { version: string; source: UpdateStatus['source'] } | null
}

let mockState: MockStoreState
const mockListeners = new Set<() => void>()
const notifyMockListeners = (): void => {
  for (const listener of mockListeners) {
    listener()
  }
}

vi.mock('../../../store/index', () => {
  const useAppStore = Object.assign(
    (selector: (state: MockStoreState) => unknown) =>
      useSyncExternalStore(
        (listener) => {
          mockListeners.add(listener)
          return () => mockListeners.delete(listener)
        },
        () => selector(mockState)
      ),
    {
      getState: () => mockState
    }
  )
  return { useAppStore }
})

vi.mock('@/hooks/theme/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => true
}))

describe('UpdateCard single-card lifecycle & verification', () => {
  const downloadMock = vi.fn().mockResolvedValue(undefined)
  const quitAndInstallMock = vi.fn().mockResolvedValue(undefined)

  beforeEach(() => {
    clearIgnoredUpdateVersion()
    clearPendingUpdateInstall()
    downloadMock.mockClear()
    quitAndInstallMock.mockClear()
    mockState = {
      updateStatus: { state: 'available', version: '1.2.35', changelog: null },
      setUpdateStatus: (status: UpdateStatus) => {
        const prev = mockState.updateStatus
        const prevVersion = 'version' in prev ? prev.version : undefined
        const nextVersion = 'version' in status ? status.version : undefined
        const versionChanged = nextVersion !== undefined && nextVersion !== prevVersion
        const errorChanged =
          status.state === 'error' && prev.state === 'error' && status.message !== prev.message
        mockState = {
          ...mockState,
          updateStatus: status,
          ...(status.state !== prev.state || versionChanged || errorChanged
            ? { updateCardCollapsed: false }
            : {})
        }
        notifyMockListeners()
      },
      updateChangelog: null,
      updateUserInitiatedCycle: false,
      dismissedUpdateVersion: null,
      clearDismissedUpdateVersion: () => {
        mockState = { ...mockState, dismissedUpdateVersion: null }
        notifyMockListeners()
      },
      dismissUpdate: vi.fn((versionOverride?: string) => {
        const current = mockState.updateStatus
        const isRequired =
          (current.state === 'downloaded' &&
            Boolean(current.requiredByTeam || current.requiredByOrca || current.teamRestart)) ||
          (current.state === 'error' && Boolean(current.requiredByTeam || current.requiredByOrca))
        if (isRequired) {
          return
        }
        const dismissedUpdateVersion =
          versionOverride ?? ('version' in current ? (current.version ?? null) : null)
        const shouldCollapseCurrent = current.state === 'downloaded' || current.state === 'error'
        mockState = {
          ...mockState,
          dismissedUpdateVersion,
          updateUserInitiatedCycle: false,
          ...(shouldCollapseCurrent ? { updateCardCollapsed: true } : {})
        }
        notifyMockListeners()
      }),
      updateCardCollapsed: false,
      setUpdateCardCollapsed: (collapsed: boolean) => {
        mockState = { ...mockState, updateCardCollapsed: collapsed }
        notifyMockListeners()
      },
      updateReassuranceSeen: false,
      markUpdateReassuranceSeen: vi.fn(),
      retainedUpdateTarget: { version: '1.2.35', source: undefined }
    }
    Object.defineProperty(window, 'api', {
      configurable: true,
      writable: true,
      value: {
        updater: {
          download: downloadMock,
          quitAndInstall: quitAndInstallMock,
          check: vi.fn().mockResolvedValue(undefined)
        },
        settings: { set: vi.fn().mockResolvedValue(undefined) },
        app: { relaunch: vi.fn(), quit: vi.fn().mockResolvedValue(undefined) },
        shell: { openUrl: vi.fn().mockResolvedValue(undefined) }
      }
    })
  })

  afterEach(() => {
    cleanup()
    clearIgnoredUpdateVersion()
    clearPendingUpdateInstall()
  })

  it('renders a single card without extra reassurance card or minimize/X icons', () => {
    const { container } = render(<UpdateCard />)
    expect(container.querySelectorAll('[data-slot="card"]')).toHaveLength(1)
    expect(screen.queryByLabelText('Minimize to status bar')).toBeNull()
    expect(screen.queryByLabelText('Dismiss update')).toBeNull()
    expect(screen.queryByLabelText('Dismiss tip')).toBeNull()
    expect(screen.getByRole('button', { name: '立即更新' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '稍后提醒' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '忽略此版本' })).toBeTruthy()
  })

  it('persists ignored version until a newer version or user-initiated check arrives', () => {
    const { unmount } = render(<UpdateCard />)
    fireEvent.click(screen.getByRole('button', { name: '忽略此版本' }))
    expect(readIgnoredUpdateVersion()).toBe('1.2.35')
    expect(mockState.dismissUpdate).toHaveBeenCalledWith('1.2.35')
    unmount()

    // Same version stays hidden on relaunch.
    const hiddenRender = render(<UpdateCard />)
    expect(hiddenRender.container.querySelector('[data-slot="card"]')).toBeNull()
    hiddenRender.unmount()

    // Newer version automatically resurfaces.
    mockState.updateStatus = { state: 'available', version: '1.2.36', changelog: null }
    const newerRender = render(<UpdateCard />)
    expect(newerRender.container.querySelector('[data-slot="card"]')).not.toBeNull()
    newerRender.unmount()

    // Manual update check clears ignored state and shows the version again.
    mockState.updateStatus = { state: 'available', version: '1.2.35', changelog: null }
    mockState.updateUserInitiatedCycle = true
    const manualRender = render(<UpdateCard />)
    expect(manualRender.container.querySelector('[data-slot="card"]')).not.toBeNull()
  })

  it('transitions in-place from downloading to ready-to-install and records pending version on restart', () => {
    mockState.updateStatus = { state: 'downloading', version: '1.2.35', percent: 60 }
    const { rerender, container } = render(<UpdateCard />)
    expect(container.querySelectorAll('[data-slot="card"]')).toHaveLength(1)
    expect(screen.queryByLabelText('Minimize to status bar')).toBeNull()

    mockState.updateStatus = { state: 'downloaded', version: '1.2.35' }
    rerender(<UpdateCard />)
    expect(screen.getByRole('button', { name: '立即重启更新' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '稍后提醒' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '立即重启更新' }))
    expect(quitAndInstallMock).toHaveBeenCalledTimes(1)
    expect(readPendingUpdateInstall()?.targetVersion).toBe('1.2.35')
  })

  it('preserves required update policy without defer button', () => {
    mockState.updateStatus = { state: 'downloaded', version: '1.2.35', requiredByTeam: true }
    render(<UpdateCard />)
    expect(screen.getByRole('button', { name: '立即重启更新' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '稍后提醒' })).toBeNull()
  })

  it('verifies real installed version after restart, turns mismatch into actionable error, and keeps pending record on read error', async () => {
    const onVerified = vi.fn()
    const onMismatch = vi.fn()
    recordPendingUpdateInstall('v1.2.35', 100_000)
    const matched = await verifyPendingUpdateInstall({
      getCurrentVersion: async () => '1.2.35',
      onVerified,
      onMismatch,
      now: 105_000
    })
    expect(matched).toBe('verified')
    expect(onVerified).toHaveBeenCalledWith('1.2.35')
    expect(onMismatch).not.toHaveBeenCalled()
    expect(readPendingUpdateInstall()).toBeNull()

    // Version read failure keeps pending record so a later attempt can retry.
    onVerified.mockClear()
    recordPendingUpdateInstall('1.2.35', 150_000)
    const readError = await verifyPendingUpdateInstall({
      getCurrentVersion: async () => {
        throw new Error('ipc unavailable')
      },
      onVerified,
      onMismatch,
      now: 155_000
    })
    expect(readError).toBe('read-error')
    expect(readPendingUpdateInstall()?.targetVersion).toBe('1.2.35')
    expect(onMismatch).not.toHaveBeenCalled()

    // Deferred mismatch (e.g. startup still checking) keeps pending record until UI can handle it.
    const deferred = await verifyPendingUpdateInstall({
      getCurrentVersion: async () => '1.2.34',
      onVerified,
      onMismatch: () => false,
      now: 158_000
    })
    expect(deferred).toBe('deferred')
    expect(readPendingUpdateInstall()?.targetVersion).toBe('1.2.35')

    // Real mismatch clears pending record once handled and reports details for actionable error card.
    const mismatched = await verifyPendingUpdateInstall({
      getCurrentVersion: async () => '1.2.34',
      onVerified,
      onMismatch,
      now: 160_000
    })
    expect(mismatched).toBe('mismatch')
    expect(onVerified).not.toHaveBeenCalled()
    expect(onMismatch).toHaveBeenCalledWith({
      targetVersion: '1.2.35',
      currentVersion: '1.2.34'
    })
    expect(readPendingUpdateInstall()).toBeNull()
  })

  it('keeps pending verification record during checking and surfaces mismatch error once state returns to idle', async () => {
    const getVersion = vi.fn().mockResolvedValue('1.2.34')
    Object.defineProperty(window, 'api', {
      configurable: true,
      writable: true,
      value: {
        ...window.api,
        updater: {
          ...window.api.updater,
          getVersion
        }
      }
    })
    const readUpdateStatus = (): UpdateStatus => mockState.updateStatus
    recordPendingUpdateInstall('1.2.35', Date.now())
    mockState.setUpdateStatus({ state: 'checking', userInitiated: false })

    function Harness(): null {
      usePendingUpdateInstallVerification()
      return null
    }

    render(<Harness />)
    await waitFor(() => {
      expect(getVersion).toHaveBeenCalledTimes(1)
    })
    expect(readPendingUpdateInstall()?.targetVersion).toBe('1.2.35')
    expect(readUpdateStatus().state).toBe('checking')

    act(() => {
      mockState.setUpdateStatus({ state: 'idle' })
    })
    await waitFor(() => {
      expect(readUpdateStatus().state).toBe('error')
    })
    const finalStatus = readUpdateStatus()
    expect(finalStatus.state === 'error' ? finalStatus.messageCode : '').toBe(
      'install-verification-mismatch'
    )
    expect(readPendingUpdateInstall()).toBeNull()
  })

  it('allows deferring available, downloaded, and error cards and immediately reopens them from status bar global actions', () => {
    // 1. Available card: defer -> hidden -> status bar reopen -> visible immediately.
    const { container } = render(<UpdateCard />)
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '稍后提醒' }))
    expect(container.querySelector('[data-slot="card"]')).toBeNull()

    act(() => {
      mockState.clearDismissedUpdateVersion()
      mockState.setUpdateCardCollapsed(false)
    })
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()

    // 2. Downloaded card: defer -> collapsed -> status bar reopen -> visible; newer version also resurfaces.
    act(() => {
      mockState.setUpdateStatus({ state: 'downloaded', version: '1.2.35' })
    })
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '稍后提醒' }))
    expect(mockState.updateCardCollapsed).toBe(true)
    expect(container.querySelector('[data-slot="card"]')).toBeNull()

    act(() => {
      mockState.clearDismissedUpdateVersion()
      mockState.setUpdateCardCollapsed(false)
    })
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '稍后提醒' }))
    expect(container.querySelector('[data-slot="card"]')).toBeNull()
    act(() => {
      mockState.setUpdateStatus({ state: 'downloaded', version: '1.2.36' })
    })
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()

    // 3. Error card: defer -> collapsed -> status bar reopen -> visible; different error also resurfaces.
    act(() => {
      mockState.setUpdateStatus({
        state: 'error',
        version: '1.2.36',
        message: 'Network timeout',
        retryable: true,
        userInitiated: true
      })
    })
    fireEvent.click(screen.getByRole('button', { name: '稍后处理' }))
    expect(mockState.updateCardCollapsed).toBe(true)
    expect(container.querySelector('[data-slot="card"]')).toBeNull()

    act(() => {
      mockState.clearDismissedUpdateVersion()
      mockState.setUpdateCardCollapsed(false)
    })
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '稍后处理' }))
    expect(container.querySelector('[data-slot="card"]')).toBeNull()
    act(() => {
      mockState.setUpdateStatus({
        state: 'error',
        version: '1.2.36',
        message: 'Installer verification failed',
        messageCode: 'install-verification-mismatch',
        retryable: true,
        userInitiated: true
      })
    })
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: '重新检查更新' })).toBeTruthy()
  })

  it('keeps ignored version persisted when user ignores from a manual check cycle until a fresh manual check begins', () => {
    mockState.updateStatus = { state: 'available', version: '1.2.35', changelog: null }
    mockState.updateUserInitiatedCycle = true
    const { rerender, container } = render(<UpdateCard />)
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '忽略此版本' }))
    expect(readIgnoredUpdateVersion()).toBe('1.2.35')
    expect(container.querySelector('[data-slot="card"]')).toBeNull()

    // Ending manual cycle keeps the ignored version persisted.
    mockState.updateUserInitiatedCycle = false
    rerender(<UpdateCard />)
    expect(readIgnoredUpdateVersion()).toBe('1.2.35')
    expect(container.querySelector('[data-slot="card"]')).toBeNull()

    // Starting a brand-new manual check clears the prior ignored version and shows the card.
    mockState.updateUserInitiatedCycle = true
    rerender(<UpdateCard />)
    expect(readIgnoredUpdateVersion()).toBeNull()
    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()
  })
})
