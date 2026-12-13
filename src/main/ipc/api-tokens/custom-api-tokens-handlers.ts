import {
  bindScheduledKeyStore,
  inspectScheduledApiKeyStatus
} from '../../automations/coco-scheduled-api'
import { ipcMain } from 'electron'
import { getCustomApiTokenStore } from '../../api-tokens/custom-api-token-store'
import type {
  LegacyLocalCustomApiToken,
  SaveCustomApiTokenInput
} from '../../../shared/api-tokens/custom-api-tokens'

export function registerCustomApiTokenHandlers(): void {
  bindScheduledKeyStore(getCustomApiTokenStore)
  ipcMain.handle('customApiTokens:list', () => getCustomApiTokenStore().listSummaries())
  ipcMain.handle('customApiTokens:save', (_event, input: SaveCustomApiTokenInput) =>
    getCustomApiTokenStore().save(input)
  )
  ipcMain.handle('customApiTokens:toggle', (_event, args: { id: string; enabled: boolean }) =>
    getCustomApiTokenStore().toggle(args.id, args.enabled)
  )
  ipcMain.handle('customApiTokens:delete', (_event, id: string) =>
    getCustomApiTokenStore().delete(id)
  )
  ipcMain.handle(
    'customApiTokens:migrateLegacy',
    (_event, entries: readonly LegacyLocalCustomApiToken[]) =>
      getCustomApiTokenStore().migrateLegacy(entries)
  )
  ipcMain.handle('customApiTokens:inspectScheduledKey', (_event, agentId: unknown) => {
    let store: ReturnType<typeof getCustomApiTokenStore> | null = null
    try {
      store = getCustomApiTokenStore()
    } catch {
      store = null
    }
    return inspectScheduledApiKeyStatus(agentId, process.env, store)
  })
}
