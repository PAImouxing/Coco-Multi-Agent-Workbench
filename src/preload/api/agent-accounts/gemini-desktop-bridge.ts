import { ipcRenderer } from 'electron'
import {
  isForbiddenGeminiCardActionName,
  type GeminiDesktopBridgeEvent,
  type GeminiDesktopCardActionResult,
  type GeminiDesktopControlActionResult,
  type GeminiDesktopHealthReport,
  type GeminiDesktopOfficialUsageRefreshResult,
  type GeminiDesktopOfficialUsageSnapshot,
  type GeminiDesktopSendResult,
  type GeminiDesktopSessionAnchor,
  type GeminiDesktopStatusSnapshot,
  type GeminiDesktopUiMode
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
  expectedUiMode?: GeminiDesktopUiMode
  attachments?: string[]
}

export type GeminiDesktopSelectModelParams = {
  expectedProcessInstanceId?: string
  modelLabel?: string
  modelTier?: string
  thinkingLevel?: string
}

export type GeminiDesktopToggleDeepResearchParams = {
  expectedProcessInstanceId?: string
  desiredEnabled?: boolean
}

export type GeminiDesktopSetModeParams = {
  expectedProcessInstanceId?: string
  mode: GeminiDesktopUiMode
}

export type GeminiDesktopClickCardActionParams = {
  expectedProcessInstanceId: string
  expectedCardFingerprint: string
  buttonName: string
  sessionId?: string
  customInputText?: string
}

export type GeminiDesktopApi = {
  detectInstalled: () => Promise<GeminiDesktopInstallProbeResult>
  openOfficialApp?: () => Promise<{ ok: boolean; message?: string }>
  getStatus: () => Promise<GeminiDesktopStatusSnapshot>
  runHealthCheck: (options?: { clearCircuit?: boolean }) => Promise<GeminiDesktopHealthReport>
  acceptConsent: () => Promise<GeminiDesktopStatusSnapshot>
  revokeConsent: () => Promise<GeminiDesktopStatusSnapshot>
  sendMessage: (params: GeminiDesktopSendParams) => Promise<GeminiDesktopSendResult>
  stopGeneration: (sessionId: string) => Promise<{ ok: boolean; stopped: boolean }>
  cancelSessionWait: (sessionId: string) => Promise<{ ok: true; cancelledActiveRun: boolean }>
  listControls: (params?: {
    expectedProcessInstanceId?: string
  }) => Promise<GeminiDesktopControlActionResult>
  selectModel: (params: GeminiDesktopSelectModelParams) => Promise<GeminiDesktopControlActionResult>
  toggleDeepResearch: (
    params?: GeminiDesktopToggleDeepResearchParams
  ) => Promise<GeminiDesktopControlActionResult>
  setMode?: (params: GeminiDesktopSetModeParams) => Promise<GeminiDesktopControlActionResult>
  clickCardAction: (
    params: GeminiDesktopClickCardActionParams
  ) => Promise<GeminiDesktopCardActionResult>
  getOfficialUsage: () => Promise<GeminiDesktopOfficialUsageSnapshot | null>
  openUsagePopover: () => Promise<GeminiDesktopOfficialUsageSnapshot | null>
  refreshOfficialUsage: () => Promise<GeminiDesktopOfficialUsageRefreshResult>
  checkRecovery: () => Promise<{
    ok: boolean
    status: string
    autoHidden?: boolean
    detail?: string
  }>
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
let lastTrustedCardClickSeq = 0
let consumedCardClickSeq = 0
let lastTrustedCardClickAt = 0
let gestureListenersInstalled = false

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function hasTargetButtonClass(target: unknown, className: string, excludeClass?: string): boolean {
  if (!isRecordObject(target) || typeof target.closest !== 'function') {
    return false
  }
  const btn: unknown = target.closest('button')
  if (!isRecordObject(btn) || !isRecordObject(btn.classList)) {
    return false
  }
  const cl = btn.classList
  if (typeof cl.contains !== 'function') {
    return false
  }
  if (excludeClass && Boolean(cl.contains(excludeClass))) {
    return false
  }
  return Boolean(cl.contains(className))
}

function isExplicitSendButtonTarget(target: unknown): boolean {
  return hasTargetButtonClass(target, 'coco-v2-send-btn', 'coco-v2-send-btn-stop')
}

function isExplicitSendKeyEvent(event: Event): boolean {
  if (
    !('key' in event) ||
    event.key !== 'Enter' ||
    ('shiftKey' in event && Boolean(event.shiftKey)) ||
    ('isComposing' in event && Boolean(event.isComposing))
  ) {
    return false
  }
  const target: unknown = event.target
  if (!isRecordObject(target) || !isRecordObject(target.classList)) {
    return false
  }
  return (
    typeof target.classList.contains === 'function' &&
    Boolean(target.classList.contains('coco-v2-composer-textarea'))
  )
}

function isExplicitCardActionButtonTarget(target: unknown): boolean {
  return hasTargetButtonClass(target, 'coco-v2-gemini-card-action-btn')
}

function recordTrustedSendGesture(): void {
  lastTrustedGestureSeq += 1
  lastTrustedGestureAt = Date.now()
}

function recordTrustedCardClickGesture(): void {
  lastTrustedCardClickSeq += 1
  lastTrustedCardClickAt = Date.now()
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
    if (!event.isTrusted) {
      return
    }
    if (isExplicitSendButtonTarget(event.target)) {
      recordTrustedSendGesture()
    }
    if (isExplicitCardActionButtonTarget(event.target)) {
      recordTrustedCardClickGesture()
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

function consumeFreshHumanCardClickGesture(): boolean {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return false
  }
  if (lastTrustedCardClickSeq <= consumedCardClickSeq || lastTrustedCardClickAt <= 0) {
    return false
  }
  if (Date.now() - lastTrustedCardClickAt > TRUSTED_GESTURE_WINDOW_MS) {
    consumedCardClickSeq = lastTrustedCardClickSeq
    lastTrustedCardClickAt = 0
    return false
  }
  consumedCardClickSeq = lastTrustedCardClickSeq
  lastTrustedCardClickAt = 0
  return true
}

export const geminiDesktopApi: GeminiDesktopApi = {
  detectInstalled: () => ipcRenderer.invoke('geminiDesktop:detectInstalled'),
  openOfficialApp: () => ipcRenderer.invoke('geminiDesktop:openOfficialApp'),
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
      expectedAnchor: params.expectedAnchor ?? null,
      ...(params.expectedUiMode ? { expectedUiMode: params.expectedUiMode } : {}),
      ...(params.attachments && params.attachments.length > 0
        ? { attachments: params.attachments }
        : {})
    })
  },
  stopGeneration: (sessionId) => ipcRenderer.invoke('geminiDesktop:stopGeneration', { sessionId }),
  cancelSessionWait: (sessionId) =>
    ipcRenderer.invoke('geminiDesktop:cancelSessionWait', { sessionId }),
  listControls: (params) => ipcRenderer.invoke('geminiDesktop:listControls', params ?? {}),
  selectModel: (params) => ipcRenderer.invoke('geminiDesktop:selectModel', params),
  toggleDeepResearch: (params) =>
    ipcRenderer.invoke('geminiDesktop:toggleDeepResearch', params ?? {}),
  setMode: (params) => ipcRenderer.invoke('geminiDesktop:setMode', params),
  clickCardAction: async (params) => {
    ensureTrustedGestureListeners()
    if (!consumeFreshHumanCardClickGesture()) {
      return {
        ok: false,
        code: 'gesture_token_invalid',
        message: '仅允许在可见窗口内由用户亲自点击镜面卡片按钮触发操作。'
      }
    }
    if (isForbiddenGeminiCardActionName(params.buttonName)) {
      return {
        ok: false,
        code: 'forbidden_action',
        message: '禁止通过桥接点击「始终允许 / 记住选择」类持久授权按钮。'
      }
    }
    return await ipcRenderer.invoke('geminiDesktop:clickCardAction', params)
  },
  getOfficialUsage: () => ipcRenderer.invoke('geminiDesktop:getOfficialUsage'),
  openUsagePopover: () => ipcRenderer.invoke('geminiDesktop:openUsagePopover'),
  refreshOfficialUsage: () => ipcRenderer.invoke('geminiDesktop:refreshOfficialUsage'),
  checkRecovery: () => ipcRenderer.invoke('geminiDesktop:checkRecovery'),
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
