import { ipcRenderer } from 'electron'
import type {
  LegacyLocalCustomApiToken,
  SaveCustomApiTokenInput
} from '../../../shared/api-tokens/custom-api-tokens'
import type { CustomApiTokensApi } from './custom-api-tokens-api'

export const customApiTokensApi: CustomApiTokensApi = {
  list: () => ipcRenderer.invoke('customApiTokens:list'),
  save: (input: SaveCustomApiTokenInput) => ipcRenderer.invoke('customApiTokens:save', input),
  toggle: (id: string, enabled: boolean) =>
    ipcRenderer.invoke('customApiTokens:toggle', { id, enabled }),
  delete: (id: string) => ipcRenderer.invoke('customApiTokens:delete', id),
  migrateLegacy: (entries: readonly LegacyLocalCustomApiToken[]) =>
    ipcRenderer.invoke('customApiTokens:migrateLegacy', entries),
  inspectScheduledKey: (agentId: string) =>
    ipcRenderer.invoke('customApiTokens:inspectScheduledKey', agentId)
}
