import { ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Window } from 'happy-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IpcHandleListener } from '../lazy-ipc-handle-group'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  type GeminiDesktopBridgeEvent
} from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import {
  GeminiWebBridgeEngine,
  type GeminiWebEngineTransport,
  type GeminiWebWindowControl
} from '../../gemini/web/web-engine'
import { WindowHelperProcess } from '../../gemini/web/window-helper'
import { GeminiWebWsServer } from '../../gemini/web/ws-server'
import type { GeminiWebEnvelope } from '../../gemini/web/ws-protocol'

const { handlers, shellOpenPathMock, fakeAdapter } = vi.hoisted(() => {
  return {
    handlers: new Map<string, IpcHandleListener>(),
    shellOpenPathMock: vi.fn(async () => ''),
    fakeAdapter: {
      detectInstalled: vi.fn(async () => ({
        installed: true,
        platform: 'win32',
        detectedPath: 'C:\\Edge\\msedge.exe'
      })),
      openOfficialApp: vi.fn(async () => ({ ok: true })),
      getStatus: vi.fn(async () => ({ platform: 'win32' })),
      runHealthCheck: vi.fn(async () => ({ allPassed: true })),
      acceptConsent: vi.fn(async () => ({ platform: 'win32' })),
      revokeConsent: vi.fn(async () => ({ platform: 'win32' })),
      issueHumanGestureToken: vi.fn(() => ({ ok: true, token: 'tok', expiresAt: 999 })),
      sendMessage: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      stopGeneration: vi.fn(async () => ({ ok: true, stopped: true })),
      cancelSessionWait: vi.fn(async () => ({ ok: true, cancelledActiveRun: false })),
      listControls: vi.fn(async () => ({ ok: true })),
      selectModel: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      toggleDeepResearch: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      setMode: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      clickCardAction: vi.fn(async (params: unknown) => ({ ok: true, echoed: params })),
      getOfficialUsage: vi.fn(() => ({ status: 'ok', usedPercent: 25 })),
      openUsagePopover: vi.fn(() => ({ status: 'ok', usedPercent: 25 })),
      refreshOfficialUsage: vi.fn(async () => ({ ok: true, snapshot: { status: 'ok' } })),
      checkRecovery: vi.fn(async () => ({ ok: true, status: 'ready', autoHidden: true })),
      dispose: vi.fn(async () => undefined)
    }
  }
})

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/coco-test', once: vi.fn(), isPackaged: false },
  shell: { openPath: shellOpenPathMock },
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

import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import { GEMINI_DESKTOP_DETECT_CHANNELS } from '../register-core-handlers/lazy-account-and-diagnostic-ipc-handlers'
import { registerGeminiDesktopDetectHandlers } from './gemini-desktop-detect'
import { GeminiWebIpcAdapter } from './gemini-web-ipc-adapter'
import { mapWebSendOutcome } from './gemini-web-ipc-event-mapper'
import { mapGeminiWebError } from '../../gemini/web/web-errors'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline unit test double providing minimal sender.id for IpcMainInvokeEvent
const fakeEvent = {
  sender: { id: 7 }
} as Parameters<IpcHandleListener>[0]

const createdDirs: string[] = []
async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-web-ipc-'))
  createdDirs.push(dir)
  return dir
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

describe('Gemini Web IPC registration parity (19 channels) & adapter end-to-end', () => {
  beforeEach(() => {
    handlers.clear()
    vi.clearAllMocks()
  })

  afterEach(async () => {
    for (const dir of createdDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('matches all 19 channels between GEMINI_DESKTOP_DETECT_CHANNELS and registerGeminiDesktopDetectHandlers', () => {
    const registered: string[] = []
    registerGeminiDesktopDetectHandlers(
      {
        handle: (channel) => {
          registered.push(channel)
        }
      },
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double verifying channel registration only
      () => fakeAdapter as never
    )

    expect(GEMINI_DESKTOP_DETECT_CHANNELS).toHaveLength(19)
    expect([...registered].sort()).toEqual([...GEMINI_DESKTOP_DETECT_CHANNELS].sort())
  })

  it('serves all control, attachment, usage, and recovery channels via registerLazyIpcHandleGroup', async () => {
    registerLazyIpcHandleGroup(GEMINI_DESKTOP_DETECT_CHANNELS, async (ipc) => {
      registerGeminiDesktopDetectHandlers(
        ipc,
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline unit test double for IPC adapter
        () => fakeAdapter as never
      )
    })

    for (const channel of GEMINI_DESKTOP_DETECT_CHANNELS) {
      expect(handlers.has(channel)).toBe(true)
    }

    await expect(handlers.get('geminiDesktop:openOfficialApp')!(fakeEvent)).resolves.toEqual({
      ok: true
    })
    await expect(
      Promise.resolve(handlers.get('geminiDesktop:getOfficialUsage')!(fakeEvent))
    ).resolves.toEqual({
      status: 'ok',
      usedPercent: 25
    })
    await expect(
      Promise.resolve(handlers.get('geminiDesktop:openUsagePopover')!(fakeEvent))
    ).resolves.toEqual({
      status: 'ok',
      usedPercent: 25
    })
    await expect(handlers.get('geminiDesktop:refreshOfficialUsage')!(fakeEvent)).resolves.toEqual({
      ok: true,
      snapshot: { status: 'ok' }
    })
    await expect(handlers.get('geminiDesktop:checkRecovery')!(fakeEvent)).resolves.toEqual({
      ok: true,
      status: 'ready',
      autoHidden: true
    })
    await expect(
      Promise.resolve(handlers.get('geminiDesktop:setMode')!(fakeEvent, { mode: 'invalid' }))
    ).resolves.toEqual({
      ok: false,
      code: 'invalid_mode_request',
      message: '目标模式必须为对话模式或工作模式。'
    })
    await expect(
      handlers.get('geminiDesktop:sendMessage')!(fakeEvent, {
        sessionId: 's-1',
        text: 'hello',
        gestureToken: 'tok',
        attachments: ['C:\\tmp\\a.png']
      })
    ).resolves.toMatchObject({
      ok: true,
      echoed: {
        sessionId: 's-1',
        text: 'hello',
        gestureToken: 'tok',
        attachments: ['C:\\tmp\\a.png'],
        windowVisible: true,
        senderId: 7
      }
    })
  })

  it('registers/resets image reader, uses web-v1 consent, enforces gesture, syncs usage & handles RATE_LIMIT_BANNER without Gemini.exe', async () => {
    const userDataDir = await makeTempDir()
    let nowMs = 1_700_000_000_000
    let seq = 0
    const listeners = new Set<(env: GeminiWebEnvelope) => void>()
    const sentRequests: { type: string; payload: Record<string, unknown> }[] = []
    const showMock = vi.fn(async () => ({ ok: true }))
    const hideMock = vi.fn(async () => ({ ok: true }))
    const registerReaderMock = vi.fn()
    const resetReaderMock = vi.fn()
    const emitted: GeminiDesktopBridgeEvent[] = []

    const emitFromExt = (type: string, payload: Record<string, unknown>): void => {
      const env: GeminiWebEnvelope = {
        requestId: typeof payload.requestId === 'string' ? payload.requestId : 'evt-1',
        sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : 's-1',
        seq: ++seq,
        type,
        payload
      }
      for (const listener of listeners) {
        listener(env)
      }
    }

    const transport: GeminiWebEngineTransport = {
      isConnected: () => true,
      subscribeEvent: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      sendRequest: async (type, payload = {}) => {
        sentRequests.push({ type, payload })
        if (type === 'SEND_PROMPT') {
          const reqId = typeof payload.requestId === 'string' ? payload.requestId : 'r1'
          const sid = typeof payload.sessionId === 'string' ? payload.sessionId : 's-1'
          emitFromExt('STREAM_DELTA', {
            requestId: reqId,
            sessionId: sid,
            delta: 'Hi ',
            thoughtSummary: 'thinking'
          })
          emitFromExt('STREAM_DONE', {
            requestId: reqId,
            sessionId: sid,
            text: 'Hi world',
            thoughtSummary: 'thinking',
            sources: [{ title: 'Docs', url: 'https://example.com' }]
          })
          return {
            requestId: reqId,
            sessionId: sid,
            seq: ++seq,
            type: 'SEND_PROMPT_RESULT',
            payload: { ok: true, accepted: true }
          }
        }
        if (type === 'FETCH_USAGE') {
          return {
            requestId: 'u1',
            sessionId: 'ws',
            seq: ++seq,
            type: 'FETCH_USAGE_RESULT',
            payload: {
              ok: true,
              status: 'ok',
              sourcePath: '/usage',
              usedPercent: 30,
              remainingPercent: 70,
              items: []
            }
          }
        }
        if (type === 'PAGE_INSPECT') {
          return {
            requestId: 'ok',
            sessionId: 'ws',
            seq: ++seq,
            type: 'PAGE_INSPECT_RESULT',
            payload: { ok: true, currentMode: 'task' }
          }
        }
        return {
          requestId: 'ok',
          sessionId: 'ws',
          seq: ++seq,
          type: `${type}_RESULT`,
          payload: { ok: true }
        }
      }
    }

    const windowHelper: GeminiWebWindowControl = { show: showMock, hide: hideMock }
    const engine = new GeminiWebBridgeEngine({
      userDataDir,
      now: () => nowMs,
      transport,
      windowHelper
    })
    const adapter = new GeminiWebIpcAdapter({
      userDataDir,
      engine,
      now: () => nowMs,
      platform: 'win32',
      detectBrowser: async () => ({ kind: 'edge', executablePath: 'C:\\Edge\\msedge.exe' }),
      registerImageReader: registerReaderMock,
      resetImageReader: resetReaderMock,
      onEvent: (ev) => emitted.push(ev)
    })

    // 1. Image reader registered immediately with engine attachment store.
    expect(registerReaderMock).toHaveBeenCalledTimes(1)
    expect(registerReaderMock).toHaveBeenCalledWith(engine.getAttachmentStore())

    // 2. detectInstalled is read-only; openOfficialApp requires valid web-v1 consent before launching browser.
    expect(await adapter.detectInstalled()).toEqual({
      installed: true,
      platform: 'win32',
      detectedPath: 'C:\\Edge\\msedge.exe'
    })
    const openBeforeConsent = await adapter.openOfficialApp()
    expect(openBeforeConsent.ok).toBe(false)
    expect(showMock).not.toHaveBeenCalled()
    expect(shellOpenPathMock).not.toHaveBeenCalled()

    // 3. web-v1 consent required before send/openOfficialApp, accepted via acceptConsent().
    expect(GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION).toBe('web-v1')
    const consentStatus = await adapter.acceptConsent()
    expect(consentStatus.consent.accepted).toBe(true)
    expect(consentStatus.consent.version).toBe('web-v1')

    expect(await adapter.openOfficialApp()).toEqual({ ok: true })
    expect(showMock).toHaveBeenCalledTimes(1)
    expect(shellOpenPathMock).not.toHaveBeenCalled()

    // 4. Gesture validation: reject invalid token or hidden window, allow valid one-time token.
    const hiddenToken = adapter.issueHumanGestureToken({
      sessionId: 's-1',
      textDigest: sha256('hello'),
      windowVisible: false,
      senderId: 7
    })
    expect(hiddenToken.ok).toBe(false)

    const tokenRes = adapter.issueHumanGestureToken({
      sessionId: 's-1',
      textDigest: sha256('hello'),
      windowVisible: true,
      senderId: 7
    })
    expect(tokenRes.ok).toBe(true)
    if (!tokenRes.ok) {
      return
    }

    const sendRes = await adapter.sendMessage({
      sessionId: 's-1',
      text: 'hello',
      gestureToken: tokenRes.token,
      windowVisible: true,
      senderId: 7,
      expectedUiMode: 'task'
    })
    expect(sendRes.ok).toBe(true)

    // Wait for deferred SEND_PROMPT + recordTurnCompleted -> FETCH_USAGE snapshot commit.
    await vi.waitFor(() => {
      expect(sentRequests.some((r) => r.type === 'FETCH_USAGE')).toBe(true)
      expect(adapter.getOfficialUsage()?.usedPercent).toBe(30)
      expect(emitted.some((e) => e.type === 'completed' && e.thoughtSummary === 'thinking')).toBe(
        true
      )
    })

    // Replay of same gesture token must fail.
    nowMs += 3_000
    const replayRes = await adapter.sendMessage({
      sessionId: 's-1',
      text: 'hello',
      gestureToken: tokenRes.token,
      windowVisible: true,
      senderId: 7
    })
    expect(replayRes.ok).toBe(false)
    if (!replayRes.ok) {
      expect(replayRes.code).toBe('gesture_token_invalid')
    }

    // 5. RATE_LIMIT_BANNER updates usage service immediately and broadcasts official_usage_changed.
    emitFromExt('RATE_LIMIT_BANNER', {
      bannerText: '您已达到使用上限，请 30 分钟后再试。',
      resetText: '30 分钟后再试',
      resetsAt: nowMs + 30 * 60_000
    })
    const limitedSnap = adapter.getOfficialUsage()
    expect(limitedSnap?.status).toBe('limited')
    expect(limitedSnap?.rateLimitBannerText).toContain('使用上限')
    expect(
      emitted.some((e) => e.type === 'official_usage_changed' && e.snapshot?.status === 'limited')
    ).toBe(true)

    // 6. Dispose resets image reader.
    await adapter.dispose()
    expect(resetReaderMock).toHaveBeenCalledTimes(1)
  })

  it('guards cold launch on usage sync, auto-launches openOfficialApp, and freezes incomplete streams', async () => {
    const userDataDir = await makeTempDir()
    let nowMs = 1_700_000_000_000
    const showMock = vi.fn(async () => ({ type: 'response' as const, id: 'show', ok: true }))
    const hideMock = vi.fn(async () => ({ type: 'response' as const, id: 'hide', ok: true }))
    const shutdownMock = vi.fn(async () => undefined)
    const fakeWsServer = new GeminiWebWsServer()
    vi.spyOn(fakeWsServer, 'getStats').mockReturnValue({
      port: 0,
      authenticated: true,
      sessionId: '00000000-0000-0000-0000-000000000002',
      extensionOrigin: 'chrome-extension://test',
      lastHeartbeatAt: null,
      heartbeatCount: 0,
      lastActivityAt: null
    })
    vi.spyOn(fakeWsServer, 'sendRequest').mockImplementation(async (type: string) => ({
      requestId: 'r1',
      sessionId: 'ws',
      seq: 1,
      type: `${type}_RESULT`,
      payload: { ok: true }
    }))
    vi.spyOn(fakeWsServer, 'close').mockResolvedValue(undefined)
    const fakeWindowHelper = new WindowHelperProcess(new ChildProcess())
    vi.spyOn(fakeWindowHelper, 'show').mockImplementation(showMock)
    vi.spyOn(fakeWindowHelper, 'hide').mockImplementation(hideMock)
    const hostFactory = vi.fn(async () => ({
      ok: true as const,
      browser: { kind: 'edge' as const, executablePath: 'C:\\Edge\\msedge.exe' },
      profileDir: userDataDir,
      extensionRuntimeDir: userDataDir,
      wsServer: fakeWsServer,
      windowHelper: fakeWindowHelper,
      sessionId: 'ws-1',
      extensionOrigin: 'chrome-extension://test',
      shutdown: shutdownMock
    }))

    const engine = new GeminiWebBridgeEngine({
      userDataDir,
      now: () => nowMs,
      hostFactory
    })
    const adapter = new GeminiWebIpcAdapter({
      userDataDir,
      engine,
      now: () => nowMs,
      platform: 'win32',
      registerImageReader: vi.fn(),
      resetImageReader: vi.fn()
    })

    // (a) Without web-v1 consent, neither openUsagePopover nor refreshOfficialUsage launches browser.
    expect(adapter.openUsagePopover()).toBeNull()
    const unconsentedRefresh = await adapter.refreshOfficialUsage()
    expect(unconsentedRefresh.ok).toBe(false)
    expect(hostFactory).toHaveBeenCalledTimes(0)

    // (b) After consent, SWR openUsagePopover must NOT cold-launch when transport is disconnected.
    await adapter.acceptConsent()
    nowMs += 10 * 60_000
    adapter.openUsagePopover()
    await new Promise((r) => setTimeout(r, 15))
    expect(hostFactory).toHaveBeenCalledTimes(0)

    // (c) openOfficialApp auto-launches via hostFactory when windowHelper is absent and calls show().
    expect(await adapter.openOfficialApp()).toEqual({ ok: true })
    expect(hostFactory).toHaveBeenCalledTimes(1)
    expect(showMock).toHaveBeenCalledTimes(1)

    await adapter.dispose()
    expect(shutdownMock).toHaveBeenCalledTimes(1)

    // (d) Incomplete timeout with partialText emits error + session_frozen and flags frozen/unknown.
    const timeoutOutcome = mapWebSendOutcome(
      's-timeout',
      {
        ok: false,
        incomplete: true,
        finishReason: 'idle_timeout',
        partialText: '已生成的一半内容',
        error: mapGeminiWebError('stream_idle_timeout', 'idle timeout')
      },
      {
        hourlyUsed: 0,
        hourlyLimit: 30,
        dailyUsed: 0,
        dailyLimit: 200,
        cooldownRemainingMs: 0,
        inFlight: false
      },
      nowMs
    )
    expect(timeoutOutcome.events.map((ev) => ev.type)).toEqual(['error', 'session_frozen'])
    expect(timeoutOutcome.result.ok).toBe(false)
    if (!timeoutOutcome.result.ok) {
      expect(timeoutOutcome.result.sessionFrozen).toBe(true)
      expect(timeoutOutcome.result.unknownSendResult).toBe(true)
    }
  })

  it('覆盖 #1/#2/#3/#4/#5/#8/#10：严格渲染时序首发续聊、断流保正文、锚点模式门禁、仅切思考与重叠发送保护', async () => {
    const userDataDir = await makeTempDir()
    let nowMs = 1_800_000_000_000
    let currentPageMode: 'chat' | 'task' = 'chat'
    const holdRef: { release: (() => void) | null } = { release: null }
    let sendMode: 'fast' | 'long' | 'disconnect_partial' = 'fast'
    let usageFetches = 0
    const sendPayloads: Record<string, unknown>[] = []
    let transportListener: ((env: GeminiWebEnvelope) => void) | null = null

    const transport: GeminiWebEngineTransport = {
      isConnected: () => true,
      subscribeEvent: (listener) => {
        transportListener = listener
        return () => {
          transportListener = null
        }
      },
      sendRequest: async (type, payload = {}) => {
        if (type === 'PAGE_INSPECT') {
          return {
            requestId: 'r-inspect',
            sessionId: 'ws',
            seq: 1,
            type: 'PAGE_INSPECT_RESULT',
            payload: { ok: true, pageReady: true, currentMode: currentPageMode }
          }
        }
        if (type === 'LIST_CONTROLS') {
          return {
            requestId: 'r-ctrl',
            sessionId: 'ws',
            seq: 2,
            type: 'LIST_CONTROLS_RESULT',
            payload: {
              models: [{ id: '2.5-pro', label: 'Gemini 2.5 Pro', selected: true }],
              thinkingLevels: [{ id: 'deep', label: 'Deep', selected: true }],
              modes: ['chat', 'task'],
              deepResearchAvailable: true,
              currentModel: 'Gemini 2.5 Pro',
              currentThinkingLevel: 'Deep',
              currentMode: currentPageMode,
              deepResearchEnabled: false
            }
          }
        }
        if (type === 'SELECT_MODEL') {
          return {
            requestId: 'r-model',
            sessionId: 'ws',
            seq: 3,
            type: 'SELECT_MODEL_RESULT',
            payload: {
              ok: true,
              selectedModel: 'Gemini 2.5 Pro',
              selectedThinkingLevel: payload.thinkingLevel
            }
          }
        }
        if (type === 'FETCH_USAGE') {
          usageFetches += 1
          return {
            requestId: 'r-usage',
            sessionId: 'ws',
            seq: 4,
            type: 'FETCH_USAGE_RESULT',
            payload: { ok: true, status: 'ok', usedPercent: 10, remainingPercent: 90 }
          }
        }
        if (type === 'SEND_PROMPT') {
          sendPayloads.push(payload)
          const sid = String(payload.sessionId)
          const rid = String(payload.requestId)
          if (sendMode === 'long') {
            transportListener?.({
              requestId: rid,
              sessionId: sid,
              seq: 4,
              type: 'SEND_SUBMITTED',
              payload: { sessionId: sid, requestId: rid }
            })
            await new Promise<void>((resolve) => {
              holdRef.release = resolve
            })
            transportListener?.({
              requestId: rid,
              sessionId: sid,
              seq: 5,
              type: 'STREAM_DELTA',
              payload: { sessionId: sid, requestId: rid, delta: '长回复第一段' }
            })
            transportListener?.({
              requestId: rid,
              sessionId: sid,
              seq: 6,
              type: 'STREAM_DONE',
              payload: {
                sessionId: sid,
                requestId: rid,
                text: '长回复第一段+第二段',
                conversationId: 'conv-s1',
                webUrl: 'https://gemini.google.com/app/conv-s1'
              }
            })
            return {
              requestId: rid,
              sessionId: sid,
              seq: 7,
              type: 'SEND_PROMPT_RESULT',
              payload: {
                ok: true,
                text: '长回复第一段+第二段',
                conversationId: 'conv-s1',
                webUrl: 'https://gemini.google.com/app/conv-s1'
              }
            }
          }
          if (sendMode === 'disconnect_partial') {
            transportListener?.({
              requestId: rid,
              sessionId: sid,
              seq: 8,
              type: 'STREAM_INCOMPLETE',
              payload: {
                sessionId: sid,
                requestId: rid,
                text: '断流前已输出的正文',
                finishReason: 'idle_timeout',
                errorCode: 'stream_idle_timeout',
                incomplete: true
              }
            })
            return {
              requestId: rid,
              sessionId: sid,
              seq: 9,
              type: 'SEND_PROMPT_RESULT',
              payload: {
                ok: false,
                incomplete: true,
                finishReason: 'idle_timeout',
                errorCode: 'stream_idle_timeout',
                text: '断流前已输出的正文'
              }
            }
          }
          // fast completion: emits immediately inside SEND_PROMPT.
          transportListener?.({
            requestId: rid,
            sessionId: sid,
            seq: 10,
            type: 'STREAM_DONE',
            payload: {
              sessionId: sid,
              requestId: rid,
              text: '快速完成正文',
              conversationId: 'conv-s1',
              webUrl: 'https://gemini.google.com/app/conv-s1'
            }
          })
          return {
            requestId: rid,
            sessionId: sid,
            seq: 11,
            type: 'SEND_PROMPT_RESULT',
            payload: {
              ok: true,
              text: '快速完成正文',
              conversationId: 'conv-s1',
              webUrl: 'https://gemini.google.com/app/conv-s1'
            }
          }
        }
        return {
          requestId: 'r-other',
          sessionId: 'ws',
          seq: 12,
          type: `${type}_RESULT`,
          payload: { ok: true }
        }
      }
    }

    // Strict renderer-timing simulator: drop any stream/terminal events emitted before sendMessage returns ok.
    const registeredRequests = new Set<string>()
    const acceptedEvents: {
      type: string
      replyText?: string
      anchor?: { transcriptFingerprint?: string }
    }[] = []
    const droppedPreOkEvents: string[] = []

    const engine = new GeminiWebBridgeEngine({ userDataDir, now: () => nowMs, transport })
    const adapter = new GeminiWebIpcAdapter({
      userDataDir,
      engine,
      now: () => nowMs,
      platform: 'win32',
      registerImageReader: vi.fn(),
      resetImageReader: vi.fn(),
      onEvent: (ev) => {
        if (
          ev.type === 'reply_chunk' ||
          ev.type === 'completed' ||
          ev.type === 'error' ||
          ev.type === 'send_unknown'
        ) {
          if (ev.requestId && !registeredRequests.has(ev.requestId)) {
            droppedPreOkEvents.push(ev.type)
            return
          }
          acceptedEvents.push({
            type: ev.type,
            replyText: 'replyText' in ev ? ev.replyText : undefined,
            anchor: ev.type === 'completed' ? ev.anchor : undefined
          })
        }
      }
    })

    // #5: Unconsented control blocked.
    expect((await adapter.listControls()).ok).toBe(false)
    await adapter.acceptConsent()

    // #8: Thinking-level-only selection succeeds.
    expect((await adapter.selectModel({ thinkingLevel: 'deep' })).ok).toBe(true)

    const issueTok = (sid: string, text: string): string => {
      const t = adapter.issueHumanGestureToken({
        sessionId: sid,
        windowVisible: true,
        senderId: 1,
        textDigest: createHash('sha256').update(text).digest('hex')
      })
      if (!t.ok) {
        throw new Error('token failed')
      }
      return t.token
    }

    // #1: Fast first-send returns ok BEFORE any stream/terminal event broadcasts; real conversationId in anchor.
    const fastRes = await adapter.sendMessage({
      sessionId: 's1',
      text: '首发快速消息',
      gestureToken: issueTok('s1', '首发快速消息'),
      windowVisible: true,
      senderId: 1
    })
    expect(fastRes.ok).toBe(true)
    if (fastRes.ok) {
      registeredRequests.add(fastRes.requestId)
    }
    await vi.waitFor(() => {
      expect(
        acceptedEvents.some(
          (e) =>
            e.type === 'completed' &&
            e.replyText === '快速完成正文' &&
            e.anchor?.transcriptFingerprint === 'conv-s1'
        )
      ).toBe(true)
    })
    expect(droppedPreOkEvents).toEqual([])

    // #3: Mismatched expectedAnchor rejected before SEND_PROMPT.
    nowMs += 3_000
    const anchorFail = await adapter.sendMessage({
      sessionId: 's1',
      text: '锚点不匹配',
      gestureToken: issueTok('s1', '锚点不匹配'),
      windowVisible: true,
      senderId: 1,
      expectedAnchor: {
        processInstanceId: 'gemini-web',
        transcriptFingerprint: 'conv-other',
        boundAt: 1
      }
    })
    expect(anchorFail.ok).toBe(false)
    if (!anchorFail.ok) {
      expect(anchorFail.code).toBe('session_anchor_mismatch')
    }

    // #4: expectedUiMode mismatch rejected with ui_mode_mismatch before SEND_PROMPT.
    currentPageMode = 'task'
    const modeFail = await adapter.sendMessage({
      sessionId: 's1',
      text: '模式不匹配',
      gestureToken: issueTok('s1', '模式不匹配'),
      windowVisible: true,
      senderId: 1,
      expectedUiMode: 'chat'
    })
    expect(modeFail.ok).toBe(false)
    if (!modeFail.ok) {
      expect(modeFail.code).toBe('ui_mode_mismatch')
    }

    // #1 + #10: Long follow-up send A in-flight; concurrent send B rejected must NOT clear A's usage protection.
    currentPageMode = 'chat'
    sendMode = 'long'
    const longRes = await adapter.sendMessage({
      sessionId: 's1',
      text: '续聊长回复',
      gestureToken: issueTok('s1', '续聊长回复'),
      windowVisible: true,
      senderId: 1,
      expectedAnchor: {
        processInstanceId: 'gemini-web',
        transcriptFingerprint: 'conv-s1',
        boundAt: 1
      }
    })
    expect(longRes.ok).toBe(true)
    if (longRes.ok) {
      registeredRequests.add(longRes.requestId)
    }
    await vi.waitFor(() => {
      expect(holdRef.release).not.toBeNull()
    })
    const busyB = await adapter.sendMessage({
      sessionId: 's2',
      text: '并发被拒',
      gestureToken: issueTok('s2', '并发被拒'),
      windowVisible: true,
      senderId: 1
    })
    expect(busyB.ok).toBe(false)
    const usageBeforeRelease = usageFetches
    const blockedUsage = await adapter.refreshOfficialUsage()
    expect(blockedUsage).toMatchObject({ ok: false, reason: 'send_in_flight' })
    expect(usageFetches).toBe(usageBeforeRelease)
    holdRef.release?.()
    await vi.waitFor(() => {
      expect(
        acceptedEvents.some((e) => e.type === 'completed' && e.replyText === '长回复第一段+第二段')
      ).toBe(true)
    })

    // #2: Disconnect partial text propagates via reply_chunk + error.replyText.
    nowMs += 3_000
    sendMode = 'disconnect_partial'
    const partialRes = await adapter.sendMessage({
      sessionId: 's-partial',
      text: '断流测试',
      gestureToken: issueTok('s-partial', '断流测试'),
      windowVisible: true,
      senderId: 1
    })
    expect(partialRes.ok).toBe(true)
    if (partialRes.ok) {
      registeredRequests.add(partialRes.requestId)
    }
    await vi.waitFor(() => {
      expect(
        acceptedEvents.some((e) => e.type === 'reply_chunk' && e.replyText === '断流前已输出的正文')
      ).toBe(true)
      expect(
        acceptedEvents.some((e) => e.type === 'error' && e.replyText === '断流前已输出的正文')
      ).toBe(true)
    })

    await adapter.dispose()
  })

  it('缺陷 4 & 7(c)：未知模式拒绝、预检后模式/锚点突变保留草稿且无虚假流事件、正常提交维持先返 requestId 再推流、准备抛错归还用量计数', async () => {
    const req = createRequire(import.meta.url)
    const contentPath = resolve(process.cwd(), 'resources/gemini-web/extension/content.js')
    delete req.cache[req.resolve(contentPath)]
    const contentMod: {
      createContentBridge: (opts: Record<string, unknown>) => {
        handleContentCommand: (msg: Record<string, unknown>) => Promise<Record<string, unknown>>
      }
    } = req(contentPath)

    const dir = await makeTempDir()
    let nowMs = 1_750_000_000_000
    let seq = 0
    const listeners = new Set<(env: GeminiWebEnvelope) => void>()
    const win = new Window({ url: 'https://gemini.google.com/app' })
    const doc = win.document
    let currentUrl = 'https://gemini.google.com/app'
    let sendClicks = 0
    let usageFetches = 0

    const markVisible = (el: unknown): void => {
      Object.defineProperty(el, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({ width: 120, height: 36, top: 0, left: 0, right: 120, bottom: 36 })
      })
    }
    const editor = doc.createElement('div')
    editor.setAttribute('role', 'textbox')
    editor.setAttribute('contenteditable', 'true')
    markVisible(editor)
    const sendBtn = doc.createElement('button')
    sendBtn.setAttribute('data-test-id', 'send-button')
    markVisible(sendBtn)
    sendBtn.addEventListener('click', () => {
      sendClicks += 1
      const stopBtn = doc.createElement('button')
      stopBtn.setAttribute('data-test-id', 'stop-button')
      markVisible(stopBtn)
      doc.body.appendChild(stopBtn)
      const resp = doc.createElement('model-response')
      const md = doc.createElement('div')
      md.className = 'markdown'
      md.innerHTML = '<p>真实提交后的流式回复</p>'
      resp.appendChild(md)
      doc.body.appendChild(resp)
      setTimeout(() => {
        stopBtn.remove()
      }, 20)
    })
    doc.body.appendChild(editor)
    doc.body.appendChild(sendBtn)

    const modeChatBtn = doc.createElement('button')
    modeChatBtn.setAttribute('data-mode', 'chat')
    modeChatBtn.setAttribute('role', 'tab')
    modeChatBtn.textContent = 'Chat'
    markVisible(modeChatBtn)
    const modeTaskBtn = doc.createElement('button')
    modeTaskBtn.setAttribute('data-mode', 'task')
    modeTaskBtn.setAttribute('role', 'tab')
    modeTaskBtn.textContent = 'Task'
    markVisible(modeTaskBtn)

    const setPageMode = (mode: 'none' | 'chat' | 'task'): void => {
      modeChatBtn.remove()
      modeTaskBtn.remove()
      if (mode === 'none') {
        return
      }
      modeChatBtn.setAttribute('aria-selected', mode === 'chat' ? 'true' : 'false')
      modeTaskBtn.setAttribute('aria-selected', mode === 'task' ? 'true' : 'false')
      doc.body.appendChild(modeChatBtn)
      doc.body.appendChild(modeTaskBtn)
    }

    const emitFromExt = (type: string, payload: Record<string, unknown>): void => {
      const env: GeminiWebEnvelope = {
        requestId: `evt-${++seq}`,
        sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : 's-d4',
        seq,
        type,
        payload
      }
      for (const listener of listeners) {
        listener(env)
      }
    }

    const bridge = contentMod.createContentBridge({
      document: doc,
      window: win,
      getUrl: () => currentUrl,
      throttleMs: 10,
      stableWindowMs: 25,
      sendMessage: (msg: { type: string; payload: Record<string, unknown> }) => {
        emitFromExt(msg.type, msg.payload)
      }
    })

    let mutateBeforeSend: (() => void) | null = null
    const transport: GeminiWebEngineTransport = {
      isConnected: () => true,
      subscribeEvent: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      sendRequest: async (type, payload = {}) => {
        if (type === 'FETCH_USAGE') {
          usageFetches += 1
          return {
            requestId: 'u',
            sessionId: 'ws',
            seq: ++seq,
            type: 'FETCH_USAGE_RESULT',
            payload: { ok: true, status: 'ok', sourcePath: '/usage', usedPercent: 10, items: [] }
          }
        }
        if (type === 'SEND_PROMPT' && mutateBeforeSend) {
          const fn = mutateBeforeSend
          mutateBeforeSend = null
          fn()
        }
        const resp = await bridge.handleContentCommand({
          type,
          requestId: typeof payload.requestId === 'string' ? payload.requestId : `cmd-${++seq}`,
          sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : 's-d4',
          payload
        })
        return {
          requestId: `res-${seq}`,
          sessionId: 'ws',
          seq: ++seq,
          type: `${type}_RESULT`,
          payload: resp
        }
      }
    }

    const engine = new GeminiWebBridgeEngine({
      userDataDir: dir,
      now: () => nowMs,
      transport,
      windowHelper: { show: async () => ({ ok: true }), hide: async () => ({ ok: true }) }
    })
    const events: GeminiDesktopBridgeEvent[] = []
    const registeredRequests = new Set<string>()
    const leakedEvents: GeminiDesktopBridgeEvent[] = []
    const adapter = new GeminiWebIpcAdapter({
      userDataDir: dir,
      engine,
      now: () => nowMs,
      platform: 'win32',
      registerImageReader: vi.fn(),
      resetImageReader: vi.fn(),
      onEvent: (ev) => {
        events.push(ev)
        if (
          (ev.type === 'reply_chunk' || ev.type === 'completed' || ev.type === 'error') &&
          ev.requestId &&
          !registeredRequests.has(ev.requestId)
        ) {
          leakedEvents.push(ev)
        }
      }
    })
    await adapter.acceptConsent()
    const tok = (sid: string, text: string): string => {
      const issued = adapter.issueHumanGestureToken({
        sessionId: sid,
        textDigest: sha256(text),
        windowVisible: true,
        senderId: 1
      })
      if (!issued.ok) {
        throw new Error('gesture token failed')
      }
      return issued.token
    }

    // (a) Unknown mode (modes: []) with expectedUiMode='chat' -> rejected in precheck and content.js, 0 clicks.
    setPageMode('none')
    const unknownRes = await adapter.sendMessage({
      sessionId: 's-unknown-mode',
      text: 'unknown mode test',
      gestureToken: tok('s-unknown-mode', 'unknown mode test'),
      windowVisible: true,
      senderId: 1,
      expectedUiMode: 'chat'
    })
    expect(unknownRes.ok).toBe(false)
    if (!unknownRes.ok) {
      expect(unknownRes.preserveDraft).toBe(true)
      expect(unknownRes.code).toBe('ui_mode_mismatch')
    }
    const contentUnknown = await bridge.handleContentCommand({
      type: 'SEND_PROMPT',
      requestId: 'req-direct-unknown',
      sessionId: 's-unknown-mode',
      payload: { text: 'direct unknown', expectedMode: 'chat' }
    })
    expect(contentUnknown).toMatchObject({ ok: false, errorCode: 'mode_mismatch' })
    expect(sendClicks).toBe(0)

    // (b) Precheck sees 'chat', then page flips to 'task' before SEND_PROMPT -> rejected synchronously, preserveDraft=true, 0 leaked events.
    setPageMode('chat')
    mutateBeforeSend = () => setPageMode('task')
    const flippedRes = await adapter.sendMessage({
      sessionId: 's-flip-mode',
      text: 'mode flipped mid-flight',
      gestureToken: tok('s-flip-mode', 'mode flipped mid-flight'),
      windowVisible: true,
      senderId: 1,
      expectedUiMode: 'chat'
    })
    expect(flippedRes.ok).toBe(false)
    if (!flippedRes.ok) {
      expect(flippedRes.preserveDraft).toBe(true)
      expect(flippedRes.code).toBe('ui_mode_mismatch')
    }
    expect(sendClicks).toBe(0)
    expect(leakedEvents).toHaveLength(0)

    // (c) Normal real content.js submission -> IPC returns ok+requestId+clearDraft FIRST, then buffered stream/completed flush in order.
    nowMs += 3_000
    setPageMode('chat')
    currentUrl = 'https://gemini.google.com/app'
    const okRes = await adapter.sendMessage({
      sessionId: 's-ok-order',
      text: 'normal ordered send',
      gestureToken: tok('s-ok-order', 'normal ordered send'),
      windowVisible: true,
      senderId: 1,
      expectedUiMode: 'chat'
    })
    expect(okRes.ok).toBe(true)
    if (okRes.ok) {
      expect(okRes.clearDraft).toBe(true)
      expect(
        events.some(
          (e) =>
            (e.type === 'reply_chunk' || e.type === 'completed') && e.requestId === okRes.requestId
        )
      ).toBe(false)
      registeredRequests.add(okRes.requestId)
      await vi.waitFor(() => {
        expect(
          events.some(
            (e) =>
              e.type === 'completed' &&
              e.requestId === okRes.requestId &&
              e.replyText === '真实提交后的流式回复'
          )
        ).toBe(true)
      })
    }
    expect(leakedEvents).toHaveLength(0)

    // 7(c): startSendMessage throwing must still return usageService activeSendCount to 0 so refreshOfficialUsage is not stuck.
    nowMs += 3_000
    const throwSpy = vi
      .spyOn(engine, 'startSendMessage')
      .mockRejectedValueOnce(new Error('boom before handoff'))
    await expect(
      adapter.sendMessage({
        sessionId: 's-throw-usage',
        text: 'boom usage count',
        gestureToken: tok('s-throw-usage', 'boom usage count'),
        windowVisible: true,
        senderId: 1
      })
    ).rejects.toThrow('boom before handoff')
    throwSpy.mockRestore()

    const beforeRefresh = usageFetches
    const refreshed = await adapter.refreshOfficialUsage()
    expect(refreshed.ok).toBe(true)
    expect(usageFetches).toBeGreaterThan(beforeRefresh)

    await adapter.dispose()
    await win.close()
  })
})
