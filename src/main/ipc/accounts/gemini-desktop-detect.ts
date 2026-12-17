import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { detectWindowsGeminiDesktopInstalled } from '../../gemini/gemini-cli-proxy-and-diagnostics'

export function registerGeminiDesktopDetectHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('geminiDesktop:detectInstalled', () => detectWindowsGeminiDesktopInstalled())
}
