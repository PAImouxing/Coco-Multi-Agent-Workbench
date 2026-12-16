import type {
  CustomApiChatStreamEvent,
  CustomApiTokenSummary,
  LegacyLocalCustomApiToken,
  MigrateLegacyCustomApiTokensResult,
  ProbeCustomApiModelsInput,
  ProbeCustomApiModelsResult,
  SaveCustomApiTokenInput,
  ScheduledApiKeyStatus,
  StartCustomApiChatStreamInput,
  StartCustomApiChatStreamResult,
  SyncCustomApiModelsInput,
  SyncCustomApiModelsResult
} from '../../../shared/api-tokens/custom-api-tokens'

export type CustomApiTokensApi = {
  list: () => Promise<CustomApiTokenSummary[]>
  save: (input: SaveCustomApiTokenInput) => Promise<CustomApiTokenSummary>
  syncModels?: (input: SyncCustomApiModelsInput) => Promise<SyncCustomApiModelsResult>
  toggle: (id: string, enabled: boolean) => Promise<CustomApiTokenSummary[]>
  delete: (id: string) => Promise<CustomApiTokenSummary[]>
  migrateLegacy: (
    entries: readonly LegacyLocalCustomApiToken[]
  ) => Promise<MigrateLegacyCustomApiTokensResult>
  inspectScheduledKey?: (agentId: string) => Promise<ScheduledApiKeyStatus>
  probeModels: (input: ProbeCustomApiModelsInput) => Promise<ProbeCustomApiModelsResult>
  startChatStream: (input: StartCustomApiChatStreamInput) => Promise<StartCustomApiChatStreamResult>
  cancelChatStream: (requestId: string) => Promise<boolean>
  onChatStreamEvent: (listener: (event: CustomApiChatStreamEvent) => void) => () => void
  onTokensChanged: (listener: (summaries: CustomApiTokenSummary[]) => void) => () => void
}
