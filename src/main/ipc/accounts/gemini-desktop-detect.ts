import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopSessionAnchor
} from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { isPlainRecord } from '../../gemini/web/ws-protocol'
import { GeminiWebIpcAdapter } from './gemini-web-ipc-adapter'

export const GEMINI_DESKTOP_EVENT_CHANNEL = 'geminiDesktop:event'

let sharedAdapter: GeminiWebIpcAdapter | null = null

function broadcastBridgeEvent(event: GeminiDesktopBridgeEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      try {
        win.webContents.send(GEMINI_DESKTOP_EVENT_CHANNEL, event)
      } catch {
        // Ignore closed renderer webContents during shutdown.
      }
    }
  }
}

function getDefaultAdapter(): GeminiWebIpcAdapter {
  if (!sharedAdapter) {
    sharedAdapter = new GeminiWebIpcAdapter({
      userDataDir: app.getPath('userData'),
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      onEvent: broadcastBridgeEvent
    })
    if (typeof app?.once === 'function') {
      app.once('before-quit', () => {
        const target = sharedAdapter
        sharedAdapter = null
        void target?.dispose()
      })
    }
  }
  return sharedAdapter
}

function isSenderWindowVisible(event: IpcMainInvokeEvent): boolean {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win || win.isDestroyed()) {
    return false
  }
  return win.isVisible() && !win.isMinimized()
}

function parseAttachments(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  const paths = raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
  return paths.length > 0 ? paths : undefined
}

function parseExpectedAnchor(raw: unknown): GeminiDesktopSessionAnchor | null | undefined {
  if (raw === null) {
    return null
  }
  if (!isPlainRecord(raw)) {
    return undefined
  }
  const processInstanceId =
    typeof raw.processInstanceId === 'string' ? raw.processInstanceId.trim() : ''
  const transcriptFingerprint =
    typeof raw.transcriptFingerprint === 'string' ? raw.transcriptFingerprint.trim() : ''
  if (!processInstanceId && !transcriptFingerprint) {
    return null
  }
  return {
    processInstanceId,
    transcriptFingerprint,
    boundAt: typeof raw.boundAt === 'number' && Number.isFinite(raw.boundAt) ? raw.boundAt : 0
  }
}

export function registerGeminiDesktopDetectHandlers(
  ipc: IpcHandleRegistrar = ipcMain,
  adapterFactory: () => GeminiWebIpcAdapter = getDefaultAdapter
): void {
  ipc.handle('geminiDesktop:detectInstalled', () => adapterFactory().detectInstalled())

  ipc.handle('geminiDesktop:openOfficialApp', () => adapterFactory().openOfficialApp())

  ipc.handle('geminiDesktop:getStatus', () => adapterFactory().getStatus())

  ipc.handle('geminiDesktop:runHealthCheck', (_event, rawOptions: unknown) => {
    const clearCircuit = isPlainRecord(rawOptions) && rawOptions.clearCircuit === true
    return adapterFactory().runHealthCheck({ clearCircuit })
  })

  ipc.handle('geminiDesktop:acceptConsent', () => adapterFactory().acceptConsent())

  ipc.handle('geminiDesktop:revokeConsent', () => adapterFactory().revokeConsent())

  ipc.handle('geminiDesktop:issueHumanGestureToken', (event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    return adapterFactory().issueHumanGestureToken({
      sessionId: typeof record.sessionId === 'string' ? record.sessionId : '',
      textDigest: typeof record.textDigest === 'string' ? record.textDigest : '',
      windowVisible: isSenderWindowVisible(event),
      senderId: event.sender.id
    })
  })

  ipc.handle('geminiDesktop:sendMessage', (event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    const expectedUiMode =
      record.expectedUiMode === 'task'
        ? 'task'
        : record.expectedUiMode === 'chat'
          ? 'chat'
          : undefined
    const expectedAnchor = parseExpectedAnchor(record.expectedAnchor)
    const attachments = parseAttachments(record.attachments)
    return adapterFactory().sendMessage({
      sessionId: typeof record.sessionId === 'string' ? record.sessionId : '',
      text: typeof record.text === 'string' ? record.text : '',
      gestureToken: typeof record.gestureToken === 'string' ? record.gestureToken : '',
      windowVisible: isSenderWindowVisible(event),
      senderId: event.sender.id,
      ...(expectedAnchor !== undefined ? { expectedAnchor } : {}),
      ...(expectedUiMode ? { expectedUiMode } : {}),
      ...(attachments ? { attachments } : {})
    })
  })

  ipc.handle('geminiDesktop:stopGeneration', (_event, rawParams: unknown) => {
    const sessionId =
      isPlainRecord(rawParams) && typeof rawParams.sessionId === 'string' ? rawParams.sessionId : ''
    return adapterFactory().stopGeneration(sessionId)
  })

  ipc.handle('geminiDesktop:cancelSessionWait', (_event, rawParams: unknown) => {
    const sessionId =
      isPlainRecord(rawParams) && typeof rawParams.sessionId === 'string' ? rawParams.sessionId : ''
    return adapterFactory().cancelSessionWait(sessionId)
  })

  ipc.handle('geminiDesktop:listControls', () => adapterFactory().listControls())

  ipc.handle('geminiDesktop:selectModel', (_event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    return adapterFactory().selectModel({
      ...(typeof record.modelLabel === 'string' ? { modelLabel: record.modelLabel } : {}),
      ...(typeof record.modelTier === 'string' ? { modelTier: record.modelTier } : {}),
      ...(typeof record.thinkingLevel === 'string' ? { thinkingLevel: record.thinkingLevel } : {})
    })
  })

  ipc.handle('geminiDesktop:toggleDeepResearch', (_event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    return adapterFactory().toggleDeepResearch(
      typeof record.desiredEnabled === 'boolean' ? { desiredEnabled: record.desiredEnabled } : {}
    )
  })

  ipc.handle('geminiDesktop:setMode', (_event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    const mode = record.mode === 'task' ? 'task' : record.mode === 'chat' ? 'chat' : null
    if (!mode) {
      return {
        ok: false,
        code: 'invalid_mode_request',
        message: '目标模式必须为对话模式或工作模式。'
      }
    }
    return adapterFactory().setMode({ mode })
  })

  ipc.handle('geminiDesktop:clickCardAction', (event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    const sessionId =
      typeof record.sessionId === 'string' && record.sessionId.trim()
        ? record.sessionId.trim()
        : undefined
    return adapterFactory().clickCardAction({
      expectedCardFingerprint:
        typeof record.expectedCardFingerprint === 'string' ? record.expectedCardFingerprint : '',
      buttonName: typeof record.buttonName === 'string' ? record.buttonName : '',
      ...(sessionId ? { sessionId } : {}),
      ...(typeof record.customInputText === 'string'
        ? { customInputText: record.customInputText }
        : {}),
      windowVisible: isSenderWindowVisible(event)
    })
  })

  ipc.handle('geminiDesktop:getOfficialUsage', () => adapterFactory().getOfficialUsage())

  ipc.handle('geminiDesktop:openUsagePopover', () => adapterFactory().openUsagePopover())

  ipc.handle('geminiDesktop:refreshOfficialUsage', () => adapterFactory().refreshOfficialUsage())

  ipc.handle('geminiDesktop:checkRecovery', () => adapterFactory().checkRecovery())
}
