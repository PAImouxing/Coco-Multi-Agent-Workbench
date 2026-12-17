import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { sanitizeAntigravityOrchestratorPatch } from '../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import { antigravityUserHome } from '../../antigravity/antigravity-chat-user-skills'
import {
  readAntigravityOrchestratorSettings,
  updateAntigravityOrchestratorSettings
} from '../../antigravity/antigravity-cli-settings'

export function registerAntigravityOrchestratorSettingsHandlers(
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle('antigravityOrchestratorSettings:read', () =>
    readAntigravityOrchestratorSettings(antigravityUserHome(process.env))
  )
  ipc.handle('antigravityOrchestratorSettings:update', (_event, patch: unknown) =>
    updateAntigravityOrchestratorSettings(
      antigravityUserHome(process.env),
      sanitizeAntigravityOrchestratorPatch(patch)
    )
  )
}
