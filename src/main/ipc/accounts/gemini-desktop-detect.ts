import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopSessionAnchor
} from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { detectWindowsGeminiDesktopInstalled } from '../../gemini/gemini-cli-proxy-and-diagnostics'
import { GeminiDesktopBridgeEngine } from '../../gemini/coco-gemini-bridge-engine'
import { isPlainRecord } from '../../gemini/coco-gemini-bridge-state-schema'

export const GEMINI_DESKTOP_EVENT_CHANNEL = 'geminiDesktop:event'

let sharedEngine: GeminiDesktopBridgeEngine | null = null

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

function getSharedGeminiDesktopBridgeEngine(): GeminiDesktopBridgeEngine {
  if (!sharedEngine) {
    sharedEngine = new GeminiDesktopBridgeEngine({
      userDataDir: app.getPath('userData'),
      onEvent: broadcastBridgeEvent
    })
    if (typeof app?.once === 'function') {
      app.once('before-quit', () => {
        sharedEngine?.dispose()
      })
    }
  }
  return sharedEngine
}

function isSenderWindowVisible(event: IpcMainInvokeEvent): boolean {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win || win.isDestroyed()) {
    return false
  }
  return win.isVisible() && !win.isMinimized()
}

export function registerGeminiDesktopDetectHandlers(
  ipc: IpcHandleRegistrar = ipcMain,
  engineFactory: () => GeminiDesktopBridgeEngine = getSharedGeminiDesktopBridgeEngine
): void {
  ipc.handle('geminiDesktop:detectInstalled', () => detectWindowsGeminiDesktopInstalled())

  ipc.handle('geminiDesktop:getStatus', () => engineFactory().getStatus())

  ipc.handle('geminiDesktop:runHealthCheck', (_event, rawOptions: unknown) => {
    const clearCircuit = isPlainRecord(rawOptions) && rawOptions.clearCircuit === true
    return engineFactory().runHealthCheck({ clearCircuit })
  })

  ipc.handle('geminiDesktop:acceptConsent', () => engineFactory().acceptConsent())

  ipc.handle('geminiDesktop:revokeConsent', () => engineFactory().revokeConsent())

  ipc.handle('geminiDesktop:issueHumanGestureToken', (event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    const sessionId = typeof record.sessionId === 'string' ? record.sessionId : ''
    const textDigest = typeof record.textDigest === 'string' ? record.textDigest : ''
    return engineFactory().issueHumanGestureToken({
      sessionId,
      textDigest,
      windowVisible: isSenderWindowVisible(event),
      senderId: event.sender.id
    })
  })

  ipc.handle('geminiDesktop:sendMessage', (event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    const sessionId = typeof record.sessionId === 'string' ? record.sessionId : ''
    const text = typeof record.text === 'string' ? record.text : ''
    const gestureToken = typeof record.gestureToken === 'string' ? record.gestureToken : ''
    const rawAnchor = record.expectedAnchor
    const expectedAnchor: GeminiDesktopSessionAnchor | null =
      isPlainRecord(rawAnchor) &&
      typeof rawAnchor.processInstanceId === 'string' &&
      typeof rawAnchor.transcriptFingerprint === 'string' &&
      typeof rawAnchor.boundAt === 'number'
        ? {
            processInstanceId: rawAnchor.processInstanceId,
            transcriptFingerprint: rawAnchor.transcriptFingerprint,
            boundAt: rawAnchor.boundAt
          }
        : null
    return engineFactory().sendMessage({
      sessionId,
      text,
      gestureToken,
      windowVisible: isSenderWindowVisible(event),
      senderId: event.sender.id,
      expectedAnchor
    })
  })

  ipc.handle('geminiDesktop:stopGeneration', (_event, rawParams: unknown) => {
    const sessionId =
      isPlainRecord(rawParams) && typeof rawParams.sessionId === 'string' ? rawParams.sessionId : ''
    return engineFactory().stopGeneration(sessionId)
  })

  ipc.handle('geminiDesktop:cancelSessionWait', (_event, rawParams: unknown) => {
    const sessionId =
      isPlainRecord(rawParams) && typeof rawParams.sessionId === 'string' ? rawParams.sessionId : ''
    return engineFactory().cancelSessionWait(sessionId)
  })
}
