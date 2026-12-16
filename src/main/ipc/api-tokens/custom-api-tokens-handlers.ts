import {
  bindScheduledKeyStore,
  inspectScheduledApiKeyStatus
} from '../../automations/coco-scheduled-api'
import { app, BrowserWindow, ipcMain } from 'electron'
import { getCustomApiTokenStore } from '../../api-tokens/custom-api-token-store'
import { probeCustomApiModels } from '../../api-tokens/custom-api-models-probe'
import { CustomApiDirectChatService } from '../../api-tokens/custom-api-direct-chat'
import type {
  CustomApiTokenSummary,
  LegacyLocalCustomApiToken,
  ProbeCustomApiModelsInput,
  SaveCustomApiTokenInput,
  StartCustomApiChatStreamInput,
  SyncCustomApiModelsInput
} from '../../../shared/api-tokens/custom-api-tokens'

const CUSTOM_API_TOKENS_CHANGED_CHANNEL = 'customApiTokens:changed'

function broadcastTokensChanged(summaries: readonly CustomApiTokenSummary[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(CUSTOM_API_TOKENS_CHANGED_CHANNEL, summaries)
    }
  }
}

export function registerCustomApiTokenHandlers(): void {
  bindScheduledKeyStore(getCustomApiTokenStore)
  const directChat = new CustomApiDirectChatService({
    tokenStore: {
      resolveById: (id) => getCustomApiTokenStore().resolveById(id)
    }
  })

  ipcMain.handle('customApiTokens:list', () => getCustomApiTokenStore().listSummaries())
  ipcMain.handle('customApiTokens:save', async (_event, input: SaveCustomApiTokenInput) => {
    const store = getCustomApiTokenStore()
    const saved = await store.save(input)
    broadcastTokensChanged(await store.listSummaries())
    return saved
  })
  ipcMain.handle(
    'customApiTokens:toggle',
    async (_event, args: { id: string; enabled: boolean }) => {
      const summaries = await getCustomApiTokenStore().toggle(args.id, args.enabled)
      broadcastTokensChanged(summaries)
      return summaries
    }
  )
  ipcMain.handle('customApiTokens:delete', async (_event, id: string) => {
    const summaries = await getCustomApiTokenStore().delete(id)
    broadcastTokensChanged(summaries)
    return summaries
  })
  ipcMain.handle(
    'customApiTokens:migrateLegacy',
    async (_event, entries: readonly LegacyLocalCustomApiToken[]) => {
      const result = await getCustomApiTokenStore().migrateLegacy(entries)
      broadcastTokensChanged(result.summaries)
      return result
    }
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
  ipcMain.handle('customApiTokens:probeModels', (_event, input: ProbeCustomApiModelsInput) =>
    probeCustomApiModels(input, { tokenStore: getCustomApiTokenStore() })
  )
  ipcMain.handle('customApiTokens:syncModels', async (_event, input: SyncCustomApiModelsInput) => {
    const res = await getCustomApiTokenStore().syncDiscoveredModels(input)
    if (res.updated) {
      broadcastTokensChanged(res.summaries)
    }
    return res
  })
  ipcMain.handle('customApiTokens:startChatStream', (event, input: StartCustomApiChatStreamInput) =>
    directChat.startStream(input, event.sender)
  )
  ipcMain.handle('customApiTokens:cancelChatStream', (_event, requestId: string) =>
    directChat.cancelStream(requestId)
  )

  app.once('will-quit', () => directChat.disposeAll())
}
