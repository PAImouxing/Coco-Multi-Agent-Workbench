import { validateCustomApiBaseUrl } from './custom-api-url-policy'

export {
  API_ENDPOINT_FINGERPRINT_PREFIX,
  buildApiEndpointFingerprint,
  isBlockedRemoteTargetIp,
  isIpLiteralHostname,
  isLoopbackHostname,
  sanitizeDisplayBaseUrlForNotice,
  sanitizeSummaryBaseUrl,
  validateCustomApiBaseUrl,
  validateCustomApiRequestUrl,
  type ValidateBaseUrlResult
} from './custom-api-url-policy'

export {
  clampApiReasoningEffort,
  resolveApiModelReasoningEfforts,
  supportsOpenAiXhighReasoningEffort
} from './api-reasoning-effort'

export const MIN_CUSTOM_API_KEY_LENGTH = 4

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
  manualModels?: string[]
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
  manualModels?: string[]
  enabled?: boolean
}

export type SyncCustomApiModelsInput = {
  id: string
  expectedProvider: CustomApiTokenProvider
  expectedBaseUrl: string
  expectedUpdatedAt: number
  discoveredModels: readonly string[]
}

export type SyncCustomApiModelsResult = {
  updated: boolean
  reason?: 'stale' | 'not_found' | 'disabled'
  summary: CustomApiTokenSummary | null
  summaries: CustomApiTokenSummary[]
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

export type LegacyMigrationSkippedItem = {
  index: number
  id?: string
  name: string
  provider: string
  baseUrl: string
  reason: string
}

export type MigrateLegacyCustomApiTokensResult = {
  summaries: CustomApiTokenSummary[]
  migratedIds: string[]
  migratedIndexes: number[]
  skipped: LegacyMigrationSkippedItem[]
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
  const rawTrimmed = (baseUrl ?? '').trim()
  if (!rawTrimmed) {
    return CUSTOM_API_TOKEN_DEFAULT_BASE_URL[provider]
  }
  // 非空地址先校验再规范化，防止仅含斜杠等损坏值被剥空后静默回退默认官方服务
  const validated = validateCustomApiBaseUrl(rawTrimmed)
  return validated.ok ? validated.normalizedUrl : rawTrimmed
}

export function resolveEffectiveApiEndpoint(
  provider: CustomApiTokenProvider,
  baseUrl?: string | null
): string | null {
  const effective = resolveEffectiveBaseUrl(provider, baseUrl)
  if (!effective) {
    return null
  }
  const validated = validateCustomApiBaseUrl(effective)
  return validated.ok ? validated.normalizedUrl : null
}

export function isSameApiEndpoint(
  providerA: CustomApiTokenProvider,
  baseUrlA: string | null | undefined,
  providerB: CustomApiTokenProvider,
  baseUrlB: string | null | undefined
): boolean {
  if (providerA !== providerB) {
    return false
  }
  const targetA = resolveEffectiveApiEndpoint(providerA, baseUrlA)
  const targetB = resolveEffectiveApiEndpoint(providerB, baseUrlB)
  return targetA !== null && targetA === targetB
}

export type ProbeCustomApiModelsInput = {
  provider: CustomApiTokenProvider
  baseUrl: string
  apiKey?: string
  tokenId?: string
}

export type ProbeCustomApiModelsResult = {
  ok: boolean
  models: string[]
  endpoint: string
  status?: number
  error?: string
}

export type ApiDirectChatMessage = {
  role: 'user' | 'assistant'
  content: string
}

export type ApiReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh'

/** Normalize UI or wire reasoning depth labels to canonical API reasoning effort levels. */
export function normalizeApiReasoningEffort(raw?: string | null): ApiReasoningEffort | undefined {
  const clean = (raw ?? '').trim().toLowerCase()
  if (!clean || clean === 'auto' || clean === 'none' || clean === 'off' || clean === 'default') {
    return undefined
  }
  if (clean === 'low' || clean === 'minimal' || clean === '低') {
    return 'low'
  }
  if (clean === 'medium' || clean === 'normal' || clean === '中') {
    return 'medium'
  }
  if (clean === 'high' || clean === '高') {
    return 'high'
  }
  if (clean === 'xhigh' || clean === 'max' || clean === '超高') {
    return 'xhigh'
  }
  return undefined
}

export type StartCustomApiChatStreamInput = {
  requestId: string
  tokenId: string
  model: string
  expectedEndpointFingerprint: string
  messages: readonly ApiDirectChatMessage[]
  systemPrompt?: string
  reasoningEffort?: string
}

export type StartCustomApiChatStreamResult = {
  accepted: boolean
  requestId: string
  error?: string
}

export type CustomApiChatStreamEvent =
  | { type: 'delta'; requestId: string; text: string }
  | { type: 'reasoning'; requestId: string; text: string }
  | { type: 'done'; requestId: string }
  | { type: 'aborted'; requestId: string }
  | { type: 'error'; requestId: string; error: string; status?: number }
