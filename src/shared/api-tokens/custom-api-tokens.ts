export type CustomApiTokenProvider = 'openai' | 'anthropic' | 'google' | 'openai-compatible'

export const CUSTOM_API_TOKEN_PROVIDERS: readonly CustomApiTokenProvider[] = [
  'openai',
  'anthropic',
  'google',
  'openai-compatible'
] as const

export const CUSTOM_API_TOKEN_DEFAULT_BASE_URL: Readonly<Record<CustomApiTokenProvider, string>> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  google: 'https://generativelanguage.googleapis.com',
  'openai-compatible': ''
}

export const CUSTOM_API_TOKEN_PROVIDER_LABELS: Readonly<Record<CustomApiTokenProvider, string>> = {
  openai: 'OpenAI 官方 API',
  anthropic: 'Anthropic 官方 API',
  google: 'Google Gemini 官方 API',
  'openai-compatible': 'OpenAI 兼容官方端点'
}

/** 渲染进程可见的脱敏令牌摘要（严禁回传明文 apiKey） */
export type CustomApiTokenSummary = {
  id: string
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  maskedApiKey: string
  defaultModel: string
  models: string[]
  enabled: boolean
  updatedAt: number
}

export type ScheduledApiKeySource = 'token_store' | 'env' | 'none'

/** 定时任务官方 API Key 只读就绪态（严禁包含任何密钥明文或令牌 ID） */
export type ScheduledApiKeyStatus = {
  configured: boolean
  source: ScheduledApiKeySource
  provider: CustomApiTokenProvider | null
}

/** 主进程内部解密后的完整令牌记录 */
export type ResolvedCustomApiToken = {
  id: string
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  apiKey: string
  defaultModel: string
  models: string[]
  enabled: boolean
  updatedAt: number
}

export type SaveCustomApiTokenInput = {
  id?: string
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  /** 编辑已有配置时允许留空表示保留原加密令牌 */
  apiKey?: string
  defaultModel?: string
  models?: string[]
  enabled?: boolean
}

export type LegacyLocalCustomApiToken = {
  id?: string
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  apiKey: string
  defaultModel?: string
  models?: string[]
  enabled?: boolean
}

export function isCustomApiTokenProvider(value: unknown): value is CustomApiTokenProvider {
  return (
    value === 'openai' ||
    value === 'anthropic' ||
    value === 'google' ||
    value === 'openai-compatible'
  )
}

export function maskCustomApiKey(key: string): string {
  const trimmed = key.trim()
  if (!trimmed) {
    return '未配置'
  }
  if (trimmed.length <= 8) {
    return '••••••••'
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`
}

export function normalizeCustomApiTokenModels(
  models?: readonly string[] | string | null,
  defaultModel?: string | null
): { defaultModel: string; models: string[] } {
  const rawList = Array.isArray(models)
    ? models
    : typeof models === 'string'
      ? models.split(/[\n,，]+/)
      : []

  const deduped: string[] = []
  const seen = new Set<string>()
  const pushModel = (candidate: unknown): void => {
    if (typeof candidate !== 'string') {
      return
    }
    const clean = candidate.trim()
    if (!clean || seen.has(clean)) {
      return
    }
    seen.add(clean)
    deduped.push(clean)
  }

  pushModel(defaultModel)
  for (const item of rawList) {
    pushModel(item)
  }

  return {
    defaultModel: deduped[0] ?? '',
    models: deduped
  }
}

export function resolveEffectiveBaseUrl(
  provider: CustomApiTokenProvider,
  baseUrl?: string | null
): string {
  const trimmed = (baseUrl ?? '').trim().replace(/\/+$/, '')
  if (trimmed) {
    return trimmed
  }
  return CUSTOM_API_TOKEN_DEFAULT_BASE_URL[provider]
}
