import type {
  CustomApiTokenSummary,
  LegacyLocalCustomApiToken,
  SaveCustomApiTokenInput,
  ScheduledApiKeyStatus
} from '../../../shared/api-tokens/custom-api-tokens'

export type CustomApiTokensApi = {
  list: () => Promise<CustomApiTokenSummary[]>
  save: (input: SaveCustomApiTokenInput) => Promise<CustomApiTokenSummary>
  toggle: (id: string, enabled: boolean) => Promise<CustomApiTokenSummary[]>
  delete: (id: string) => Promise<CustomApiTokenSummary[]>
  migrateLegacy: (entries: readonly LegacyLocalCustomApiToken[]) => Promise<CustomApiTokenSummary[]>
  inspectScheduledKey?: (agentId: string) => Promise<ScheduledApiKeyStatus>
}
