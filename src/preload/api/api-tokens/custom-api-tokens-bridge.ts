import { ipcRenderer } from 'electron'
import type {
  CustomApiChatStreamEvent,
  CustomApiTokenSummary,
  LegacyLocalCustomApiToken,
  ProbeCustomApiModelsInput,
  SaveCustomApiTokenInput,
  StartCustomApiChatStreamInput,
  SyncCustomApiModelsInput
} from '../../../shared/api-tokens/custom-api-tokens'
import type { CustomApiTokensApi } from './custom-api-tokens-api'

const CHAT_STREAM_EVENT_CHANNEL = 'customApiTokens:chatStreamEvent'
const TOKENS_CHANGED_CHANNEL = 'customApiTokens:changed'

export const customApiTokensApi: CustomApiTokensApi = {
  list: () => ipcRenderer.invoke('customApiTokens:list'),
  save: (input: SaveCustomApiTokenInput) => ipcRenderer.invoke('customApiTokens:save', input),
  syncModels: (input: SyncCustomApiModelsInput) =>
    ipcRenderer.invoke('customApiTokens:syncModels', input),
  toggle: (id: string, enabled: boolean) =>
    ipcRenderer.invoke('customApiTokens:toggle', { id, enabled }),
  delete: (id: string) => ipcRenderer.invoke('customApiTokens:delete', id),
  migrateLegacy: (entries: readonly LegacyLocalCustomApiToken[]) =>
    ipcRenderer.invoke('customApiTokens:migrateLegacy', entries),
  inspectScheduledKey: (agentId: string) =>
    ipcRenderer.invoke('customApiTokens:inspectScheduledKey', agentId),
  probeModels: (input: ProbeCustomApiModelsInput) =>
    ipcRenderer.invoke('customApiTokens:probeModels', input),
  startChatStream: (input: StartCustomApiChatStreamInput) =>
    ipcRenderer.invoke('customApiTokens:startChatStream', input),
  cancelChatStream: (requestId: string) =>
    ipcRenderer.invoke('customApiTokens:cancelChatStream', requestId),
  onChatStreamEvent: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: CustomApiChatStreamEvent
    ): void => {
      listener(payload)
    }
    ipcRenderer.on(CHAT_STREAM_EVENT_CHANNEL, handler)
    return () => {
      ipcRenderer.removeListener(CHAT_STREAM_EVENT_CHANNEL, handler)
    }
  },
  onTokensChanged: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      summaries: CustomApiTokenSummary[]
    ): void => {
      listener(summaries)
    }
    ipcRenderer.on(TOKENS_CHANGED_CHANNEL, handler)
    return () => {
      ipcRenderer.removeListener(TOKENS_CHANGED_CHANNEL, handler)
    }
  }
}
