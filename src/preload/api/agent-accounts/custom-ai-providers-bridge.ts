import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'
import type {
  CustomAiConnectivityTestRequest,
  CustomAiConnectivityTestResult,
  CustomAiProviderConfig,
  CustomAiProviderInput
} from '../../../shared/agent-accounts/custom-ai-providers'

export const customAiProvidersApi = {
  list: (): Promise<CustomAiProviderConfig[]> => ipcRenderer.invoke('customAiProviders:list'),
  upsert: (provider: CustomAiProviderInput): Promise<CustomAiProviderConfig[]> =>
    ipcRenderer.invoke('customAiProviders:upsert', provider),
  remove: (id: string): Promise<CustomAiProviderConfig[]> =>
    ipcRenderer.invoke('customAiProviders:remove', id),
  testConnection: (
    request: CustomAiConnectivityTestRequest
  ): Promise<CustomAiConnectivityTestResult> =>
    ipcRenderer.invoke('customAiProviders:testConnection', request)
} satisfies PreloadApi['customAiProviders']
