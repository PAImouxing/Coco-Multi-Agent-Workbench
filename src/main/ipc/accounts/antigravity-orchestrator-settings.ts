import { createHash } from 'node:crypto'
import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import {
  sanitizeAntigravityOrchestratorPatch,
  sanitizeAntigravityOrchestratorUpdateOptions,
  type AntigravityOrchestratorSettingsSnapshot
} from '../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import { antigravityUserHome } from '../../antigravity/antigravity-chat-user-skills'
import {
  readAntigravityOrchestratorSettings,
  updateAntigravityOrchestratorSettings
} from '../../antigravity/antigravity-cli-settings'

function withSnapshotRevision(
  snapshot: AntigravityOrchestratorSettingsSnapshot
): AntigravityOrchestratorSettingsSnapshot {
  const revision = createHash('sha256')
    .update(JSON.stringify({ exists: snapshot.exists, orchestrator: snapshot.orchestrator }))
    .digest('hex')
    .slice(0, 16)
  return { ...snapshot, revision }
}

export function registerAntigravityOrchestratorSettingsHandlers(
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle('antigravityOrchestratorSettings:read', async () =>
    withSnapshotRevision(
      await readAntigravityOrchestratorSettings(antigravityUserHome(process.env))
    )
  )
  ipc.handle(
    'antigravityOrchestratorSettings:update',
    async (_event, patch: unknown, options?: unknown) =>
      withSnapshotRevision(
        await updateAntigravityOrchestratorSettings(
          antigravityUserHome(process.env),
          sanitizeAntigravityOrchestratorPatch(patch),
          sanitizeAntigravityOrchestratorUpdateOptions(options)
        )
      )
  )
}
