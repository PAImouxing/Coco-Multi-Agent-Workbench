import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveWindowCloseBehavior } from './window-close-behavior'

vi.mock('@/app-shell/shutdown/shutdown-checkpoint-failure-toast', () => ({
  showShutdownCheckpointFailureToast: vi.fn()
}))

import {
  dispatchWindowCloseRequest,
  setWindowCloseChoiceHandler,
  setWindowCloseRequestHandler
} from './window-close-request-coordinator'

describe('CocoWindowCloseDialog & window close choice coordinator', () => {
  afterEach(() => {
    setWindowCloseChoiceHandler(null)
    setWindowCloseRequestHandler(null)
    vi.restoreAllMocks()
  })

  it('normalizes legacy minimizeToTrayOnClose and explicit windowCloseBehavior', () => {
    expect(resolveWindowCloseBehavior(undefined)).toBe('ask')
    expect(resolveWindowCloseBehavior({ minimizeToTrayOnClose: false })).toBe('ask')
    expect(resolveWindowCloseBehavior({ minimizeToTrayOnClose: true })).toBe('tray')
    expect(
      resolveWindowCloseBehavior({ minimizeToTrayOnClose: true, windowCloseBehavior: 'quit' })
    ).toBe('quit')
    expect(
      resolveWindowCloseBehavior({ minimizeToTrayOnClose: false, windowCloseBehavior: 'ask' })
    ).toBe('ask')
  })

  it('stops close chain without calling cancel or confirm when choice handler hides to tray', async () => {
    const cancelWindowClose = vi.fn()
    const confirmWindowClose = vi.fn()
    vi.stubGlobal('window', {
      api: { ui: { cancelWindowClose, confirmWindowClose } }
    })
    const activeHandler = vi.fn()
    setWindowCloseRequestHandler(activeHandler)
    setWindowCloseChoiceHandler(async () => 'handled' as const)

    await dispatchWindowCloseRequest({ isQuitting: false })

    expect(activeHandler).not.toHaveBeenCalled()
    expect(cancelWindowClose).not.toHaveBeenCalled()
    expect(confirmWindowClose).not.toHaveBeenCalled()
  })

  it('cancels window close when user dismisses close choice dialog', async () => {
    const cancelWindowClose = vi.fn()
    const confirmWindowClose = vi.fn()
    vi.stubGlobal('window', {
      api: { ui: { cancelWindowClose, confirmWindowClose } }
    })
    const activeHandler = vi.fn()
    setWindowCloseRequestHandler(activeHandler)
    setWindowCloseChoiceHandler(async () => 'cancel' as const)

    await dispatchWindowCloseRequest({ isQuitting: false })

    expect(activeHandler).not.toHaveBeenCalled()
    expect(cancelWindowClose).toHaveBeenCalledTimes(1)
    expect(confirmWindowClose).not.toHaveBeenCalled()
  })

  it('forwards to active close handler when user chooses quit', async () => {
    const cancelWindowClose = vi.fn()
    const confirmWindowClose = vi.fn()
    vi.stubGlobal('window', {
      api: { ui: { cancelWindowClose, confirmWindowClose } }
    })
    const activeHandler = vi.fn()
    setWindowCloseRequestHandler(activeHandler)
    setWindowCloseChoiceHandler(async () => 'continue' as const)

    await dispatchWindowCloseRequest({ isQuitting: false })

    expect(activeHandler).toHaveBeenCalledWith({ isQuitting: false })
    expect(cancelWindowClose).not.toHaveBeenCalled()
  })
})
