import { ipcRenderer } from 'electron'
import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopHealthReport,
  GeminiDesktopSendResult,
  GeminiDesktopSessionAnchor,
  GeminiDesktopStatusSnapshot
} from '../../../shared/agent-accounts/gemini-desktop-bridge-types'

export type GeminiDesktopInstallProbeResult = {
  installed: boolean
  detectedPath?: string
  platform: string
}

export type GeminiDesktopSendParams = {
  sessionId: string
  text: string
  expectedAnchor?: GeminiDesktopSessionAnchor | null
}

export type GeminiDesktopApi = {
  detectInstalled: () => Promise<GeminiDesktopInstallProbeResult>
  getStatus: () => Promise<GeminiDesktopStatusSnapshot>
  runHealthCheck: (options?: { clearCircuit?: boolean }) => Promise<GeminiDesktopHealthReport>
  acceptConsent: () => Promise<GeminiDesktopStatusSnapshot>
  revokeConsent: () => Promise<GeminiDesktopStatusSnapshot>
  sendMessage: (params: GeminiDesktopSendParams) => Promise<GeminiDesktopSendResult>
  stopGeneration: (sessionId: string) => Promise<{ ok: boolean; stopped: boolean }>
  cancelSessionWait: (sessionId: string) => Promise<{ ok: true; cancelledActiveRun: boolean }>
  onBridgeEvent: (listener: (event: GeminiDesktopBridgeEvent) => void) => () => void
}

const TRUSTED_GESTURE_WINDOW_MS = 5_000
const GEMINI_DESKTOP_EVENT_CHANNEL = 'geminiDesktop:event'

async function computeSha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

let lastTrustedGestureSeq = 0
let consumedGestureSeq = 0
let lastTrustedGestureAt = 0
let gestureListenersInstalled = false

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isExplicitSendButtonTarget(target: unknown): boolean {
  if (!isRecordObject(target) || typeof target.closest !== 'function') {
    return false
  }
  const btn: unknown = target.closest('button')
  if (!isRecordObject(btn)) {
    return false
  }
  const classList = btn.classList
  const hasClass = (cls: string): boolean =>
    isRecordObject(classList) &&
    typeof classList.contains === 'function' &&
    Boolean(classList.contains(cls))
  if (hasClass('coco-v2-send-btn-stop')) {
    return false
  }
  return hasClass('coco-v2-send-btn')
}

function isExplicitSendKeyEvent(event: Event): boolean {
  if (!('key' in event) || event.key !== 'Enter') {
    return false
  }
  if (
    ('shiftKey' in event && Boolean(event.shiftKey)) ||
    ('isComposing' in event && Boolean(event.isComposing))
  ) {
    return false
  }
  const target: unknown = event.target
  if (!isRecordObject(target)) {
    return false
  }
  const classList = target.classList
  const hasComposerClass =
    isRecordObject(classList) &&
    typeof classList.contains === 'function' &&
    Boolean(classList.contains('coco-v2-composer-textarea'))
  return hasComposerClass
}

function recordTrustedSendGesture(): void {
  lastTrustedGestureSeq += 1
  lastTrustedGestureAt = Date.now()
}

function ensureTrustedGestureListeners(): void {
  if (
    gestureListenersInstalled ||
    typeof window === 'undefined' ||
    typeof window.addEventListener !== 'function'
  ) {
    return
  }
  gestureListenersInstalled = true
  const onClick = (event: Event): void => {
    if (event.isTrusted && isExplicitSendButtonTarget(event.target)) {
      recordTrustedSendGesture()
    }
  }
  const onKeyDown = (event: Event): void => {
    if (event.isTrusted && isExplicitSendKeyEvent(event)) {
      recordTrustedSendGesture()
    }
  }
  window.addEventListener('click', onClick, { capture: true, passive: true })
  window.addEventListener('keydown', onKeyDown, { capture: true, passive: true })
}

ensureTrustedGestureListeners()

function consumeFreshHumanSendGesture(): boolean {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return false
  }
  // Never accept ambient navigator.userActivation; require an unconsumed explicit trusted send gesture.
  if (lastTrustedGestureSeq <= consumedGestureSeq || lastTrustedGestureAt <= 0) {
    return false
  }
  if (Date.now() - lastTrustedGestureAt > TRUSTED_GESTURE_WINDOW_MS) {
    consumedGestureSeq = lastTrustedGestureSeq
    lastTrustedGestureAt = 0
    return false
  }
  // Atomically consume synchronously before any await so concurrent calls cannot reuse one gesture.
  consumedGestureSeq = lastTrustedGestureSeq
  lastTrustedGestureAt = 0
  return true
}

export const geminiDesktopApi: GeminiDesktopApi = {
  detectInstalled: () => ipcRenderer.invoke('geminiDesktop:detectInstalled'),
  getStatus: () => ipcRenderer.invoke('geminiDesktop:getStatus'),
  runHealthCheck: (options) =>
    ipcRenderer.invoke('geminiDesktop:runHealthCheck', {
      clearCircuit: Boolean(options?.clearCircuit)
    }),
  acceptConsent: () => ipcRenderer.invoke('geminiDesktop:acceptConsent'),
  revokeConsent: () => ipcRenderer.invoke('geminiDesktop:revokeConsent'),
  sendMessage: async (params) => {
    ensureTrustedGestureListeners()
    if (!consumeFreshHumanSendGesture()) {
      const status: GeminiDesktopStatusSnapshot =
        await ipcRenderer.invoke('geminiDesktop:getStatus')
      return {
        ok: false,
        code: 'gesture_token_invalid',
        message: '仅允许在可见窗口内通过真实人工点击发送按钮或按回车提交桌面端桥接消息。',
        preserveDraft: true,
        quota: status.quota
      }
    }

    const textDigest = await computeSha256Hex(params.text)
    const tokenRes: { ok: true; token: string } | { ok: false; message: string } =
      await ipcRenderer.invoke('geminiDesktop:issueHumanGestureToken', {
        sessionId: params.sessionId,
        textDigest
      })

    if (!tokenRes || !tokenRes.ok) {
      const status: GeminiDesktopStatusSnapshot =
        await ipcRenderer.invoke('geminiDesktop:getStatus')
      return {
        ok: false,
        code: 'gesture_token_invalid',
        message: tokenRes?.message || '签发人工手势一次性凭证失败，已拦截发送。',
        preserveDraft: true,
        quota: status.quota
      }
    }

    return await ipcRenderer.invoke('geminiDesktop:sendMessage', {
      sessionId: params.sessionId,
      text: params.text,
      gestureToken: tokenRes.token,
      expectedAnchor: params.expectedAnchor ?? null
    })
  },
  stopGeneration: (sessionId) => ipcRenderer.invoke('geminiDesktop:stopGeneration', { sessionId }),
  cancelSessionWait: (sessionId) =>
    ipcRenderer.invoke('geminiDesktop:cancelSessionWait', { sessionId }),
  onBridgeEvent: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: GeminiDesktopBridgeEvent
    ): void => {
      listener(payload)
    }
    ipcRenderer.on(GEMINI_DESKTOP_EVENT_CHANNEL, handler)
    return () => {
      ipcRenderer.removeListener(GEMINI_DESKTOP_EVENT_CHANNEL, handler)
    }
  }
}
