import { ipcRenderer } from 'electron'
import type { AntigravityAccountSelectionChange } from '../../../shared/agent-accounts/antigravity/antigravity-account-types'
import type {
  AntigravityOrchestratorSettingsPatch,
  AntigravityOrchestratorSettingsSnapshot
} from '../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import type { AntigravityAccountsApi } from './agent-account-api'

export const antigravityAccountsApi = {
  onSelectedElsewhere: (callback: (change: AntigravityAccountSelectionChange) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      change: AntigravityAccountSelectionChange
    ) => callback(change)
    ipcRenderer.on('antigravityAccounts:selectedElsewhere', listener)
    return () => ipcRenderer.removeListener('antigravityAccounts:selectedElsewhere', listener)
  },
  readOrchestratorSettings: (): Promise<AntigravityOrchestratorSettingsSnapshot> =>
    ipcRenderer.invoke('antigravityOrchestratorSettings:read'),
  updateOrchestratorSettings: (
    patch: AntigravityOrchestratorSettingsPatch
  ): Promise<AntigravityOrchestratorSettingsSnapshot> =>
    ipcRenderer.invoke('antigravityOrchestratorSettings:update', patch)
} satisfies AntigravityAccountsApi
