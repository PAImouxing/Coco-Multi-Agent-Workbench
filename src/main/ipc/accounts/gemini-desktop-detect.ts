import { app, BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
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

  ipc.handle('geminiDesktop:openOfficialApp', async () => {
    const probe = await detectWindowsGeminiDesktopInstalled()
    if (!probe.installed || !probe.detectedPath) {
      return {
        ok: false,
        message: '未检测到本机官方 Gemini 桌面端，请先从开始菜单启动或切到桌面 2 打开。'
      }
    }
    try {
      const err = await shell.openPath(probe.detectedPath)
      return err ? { ok: false, message: `无法打开官方 Gemini 桌面端：${err}` } : { ok: true }
    } catch {
      return { ok: false, message: '打开官方 Gemini 桌面端失败，请手动从开始菜单或桌面 2 打开。' }
    }
  })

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
    const expectedUiMode =
      record.expectedUiMode === 'task'
        ? 'task'
        : record.expectedUiMode === 'chat'
          ? 'chat'
          : undefined
    return engineFactory().sendMessage({
      sessionId,
      text,
      gestureToken,
      windowVisible: isSenderWindowVisible(event),
      senderId: event.sender.id,
      expectedAnchor,
      ...(expectedUiMode ? { expectedUiMode } : {})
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

  ipc.handle('geminiDesktop:listControls', (_event, rawParams: unknown) => {
    const expectedProcessInstanceId =
      isPlainRecord(rawParams) && typeof rawParams.expectedProcessInstanceId === 'string'
        ? rawParams.expectedProcessInstanceId
        : undefined
    return engineFactory().listControls(expectedProcessInstanceId)
  })

  ipc.handle('geminiDesktop:selectModel', (_event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    return engineFactory().selectModel({
      ...(typeof record.expectedProcessInstanceId === 'string'
        ? { expectedProcessInstanceId: record.expectedProcessInstanceId }
        : {}),
      ...(typeof record.modelLabel === 'string' ? { modelLabel: record.modelLabel } : {}),
      ...(typeof record.modelTier === 'string' ? { modelTier: record.modelTier } : {}),
      ...(typeof record.thinkingLevel === 'string' ? { thinkingLevel: record.thinkingLevel } : {})
    })
  })

  ipc.handle('geminiDesktop:toggleDeepResearch', (_event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    return engineFactory().toggleDeepResearch({
      ...(typeof record.expectedProcessInstanceId === 'string'
        ? { expectedProcessInstanceId: record.expectedProcessInstanceId }
        : {}),
      ...(typeof record.desiredEnabled === 'boolean'
        ? { desiredEnabled: record.desiredEnabled }
        : {})
    })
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
    return engineFactory().setMode({
      ...(typeof record.expectedProcessInstanceId === 'string'
        ? { expectedProcessInstanceId: record.expectedProcessInstanceId }
        : {}),
      mode
    })
  })

  ipc.handle('geminiDesktop:clickCardAction', (event, rawParams: unknown) => {
    const record = isPlainRecord(rawParams) ? rawParams : {}
    const sessionId =
      typeof record.sessionId === 'string' && record.sessionId.trim()
        ? record.sessionId.trim()
        : undefined
    return engineFactory().clickCardAction({
      expectedProcessInstanceId:
        typeof record.expectedProcessInstanceId === 'string'
          ? record.expectedProcessInstanceId
          : '',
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
}
