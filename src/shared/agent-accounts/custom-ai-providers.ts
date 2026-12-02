export type CustomAiAuthMode = 'api-key' | 'custom-header' | 'none'

export type CustomAiProviderConfig = {
  id: string
  name: string
  baseUrl: string
  authMode: CustomAiAuthMode
  apiKey: string
  customHeaderName?: string
  model?: string
  updatedAt: number
}

export type CustomAiProviderInput = Omit<CustomAiProviderConfig, 'updatedAt'>

export type CustomAiConnectivityTestRequest = {
  name?: string
  baseUrl: string
  authMode: CustomAiAuthMode
  apiKey: string
  customHeaderName?: string
  model?: string
}

export type CustomAiConnectivityTestResult = {
  ok: boolean
  status?: number
  latencyMs: number
  endpoint?: string
  modelCount?: number
  message: string
  checkedAt: number
}

export type CustomAiProvidersApi = {
  list: () => Promise<CustomAiProviderConfig[]>
  upsert: (provider: CustomAiProviderInput) => Promise<CustomAiProviderConfig[]>
  remove: (id: string) => Promise<CustomAiProviderConfig[]>
  testConnection: (
    request: CustomAiConnectivityTestRequest
  ) => Promise<CustomAiConnectivityTestResult>
}
