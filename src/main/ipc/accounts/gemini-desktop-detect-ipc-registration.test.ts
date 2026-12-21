import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IpcHandleListener } from '../lazy-ipc-handle-group'

const { handlers, fakeEngine } = vi.hoisted(() => {
  return {
    handlers: new Map<string, IpcHandleListener>(),
    fakeEngine: {
      getStatus: vi.fn(() => ({ platform: 'win32' })),
      runHealthCheck: vi.fn(async () => ({ allPassed: true })),
      acceptConsent: vi.fn(async () => ({ platform: 'win32' })),
      revokeConsent: vi.fn(async () => ({ platform: 'win32' })),
      issueHumanGestureToken: vi.fn(() => ({ ok: true })),
      sendMessage: vi.fn(async () => ({ ok: true })),
      stopGeneration: vi.fn(async () => ({ ok: true })),
      cancelSessionWait: vi.fn(async () => ({ ok: true })),
      listControls: vi.fn(async (expectedProcessInstanceId?: string) => ({
        ok: true,
        echoedPid: expectedProcessInstanceId
      })),
      selectModel: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      toggleDeepResearch: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      setMode: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      clickCardAction: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      dispose: vi.fn()
    }
  }
})

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/coco-test', once: vi.fn(), isPackaged: false },
  shell: { openPath: vi.fn(async () => '') },
  BrowserWindow: {
    getAllWindows: () => [],
    fromWebContents: () => ({
      isDestroyed: () => false,
      isVisible: () => true,
      isMinimized: () => false
    })
  },
  ipcMain: {
    handle: (channel: string, listener: IpcHandleListener) => {
      if (handlers.has(channel)) {
        throw new Error(`Attempted to register a second handler for '${channel}'`)
      }
      handlers.set(channel, listener)
    },
    removeHandler: (channel: string) => handlers.delete(channel)
  }
}))

vi.mock('../../gemini/gemini-cli-proxy-and-diagnostics', () => ({
  detectWindowsGeminiDesktopInstalled: vi.fn(async () => ({
    installed: true,
    platform: 'win32',
    detectedPath: 'C:\\Gemini\\Gemini.exe'
  }))
}))

import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import { GEMINI_DESKTOP_DETECT_CHANNELS } from '../register-core-handlers/lazy-account-and-diagnostic-ipc-handlers'
import { registerGeminiDesktopDetectHandlers } from './gemini-desktop-detect'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline unit test double providing minimal sender.id for IpcMainInvokeEvent
const fakeEvent = {
  sender: { id: 7 }
} as Parameters<IpcHandleListener>[0]

describe('Gemini desktop IPC lazy registration parity (#4)', () => {
  beforeEach(() => {
    handlers.clear()
    vi.clearAllMocks()
  })

  it('matches all 15 channels between GEMINI_DESKTOP_DETECT_CHANNELS and registerGeminiDesktopDetectHandlers', () => {
    const registered: string[] = []
    registerGeminiDesktopDetectHandlers(
      {
        handle: (channel) => {
          registered.push(channel)
        }
      },
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double verifying channel registration only
      () => fakeEngine as never
    )

    expect(GEMINI_DESKTOP_DETECT_CHANNELS).toHaveLength(15)
    expect([...registered].sort()).toEqual([...GEMINI_DESKTOP_DETECT_CHANNELS].sort())
  })

  it('serves all 6 newly added control/mode/card/open channels via registerLazyIpcHandleGroup without No handler registered', async () => {
    registerLazyIpcHandleGroup(GEMINI_DESKTOP_DETECT_CHANNELS, async (ipc) => {
      registerGeminiDesktopDetectHandlers(
        ipc,
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline unit test double for bridge engine
        () => fakeEngine as never
      )
    })

    const addedChannels = [
      'geminiDesktop:openOfficialApp',
      'geminiDesktop:listControls',
      'geminiDesktop:selectModel',
      'geminiDesktop:toggleDeepResearch',
      'geminiDesktop:setMode',
      'geminiDesktop:clickCardAction'
    ] as const

    for (const channel of addedChannels) {
      expect(handlers.has(channel)).toBe(true)
    }

    await expect(handlers.get('geminiDesktop:openOfficialApp')!(fakeEvent)).resolves.toEqual({
      ok: true
    })
    await expect(
      handlers.get('geminiDesktop:listControls')!(fakeEvent, {
        expectedProcessInstanceId: '2026:100'
      })
    ).resolves.toEqual({ ok: true, echoedPid: '2026:100' })
    await expect(
      handlers.get('geminiDesktop:selectModel')!(fakeEvent, {
        expectedProcessInstanceId: '2026:100',
        modelTier: 'carbon',
        thinkingLevel: 'High'
      })
    ).resolves.toEqual({
      ok: true,
      echoed: {
        expectedProcessInstanceId: '2026:100',
        modelTier: 'carbon',
        thinkingLevel: 'High'
      }
    })
    await expect(
      handlers.get('geminiDesktop:toggleDeepResearch')!(fakeEvent, {
        expectedProcessInstanceId: '2026:100',
        desiredEnabled: true
      })
    ).resolves.toEqual({
      ok: true,
      echoed: { expectedProcessInstanceId: '2026:100', desiredEnabled: true }
    })
    await expect(
      handlers.get('geminiDesktop:setMode')!(fakeEvent, {
        expectedProcessInstanceId: '2026:100',
        mode: 'task'
      })
    ).resolves.toEqual({
      ok: true,
      echoed: { expectedProcessInstanceId: '2026:100', mode: 'task' }
    })
    await expect(
      Promise.resolve(
        handlers.get('geminiDesktop:setMode')!(fakeEvent, {
          mode: 'invalid'
        })
      )
    ).resolves.toEqual({
      ok: false,
      code: 'invalid_mode_request',
      message: '目标模式必须为对话模式或工作模式。'
    })
    await expect(
      handlers.get('geminiDesktop:clickCardAction')!(fakeEvent, {
        expectedProcessInstanceId: '2026:100',
        expectedCardFingerprint: 'fp-1',
        buttonName: 'Start research',
        customInputText: '补充对比'
      })
    ).resolves.toEqual({
      ok: true,
      echoed: {
        expectedProcessInstanceId: '2026:100',
        expectedCardFingerprint: 'fp-1',
        buttonName: 'Start research',
        customInputText: '补充对比',
        windowVisible: true
      }
    })
  })
})
