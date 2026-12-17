import { ipcRenderer } from 'electron'

export type GeminiDesktopInstallProbeResult = {
  installed: boolean
  detectedPath?: string
  platform: string
}

export type GeminiDesktopApi = {
  detectInstalled: () => Promise<GeminiDesktopInstallProbeResult>
}

export const geminiDesktopApi: GeminiDesktopApi = {
  detectInstalled: () => ipcRenderer.invoke('geminiDesktop:detectInstalled')
}
