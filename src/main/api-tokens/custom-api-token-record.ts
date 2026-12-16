import {
  isCustomApiTokenProvider,
  isSameApiEndpoint,
  normalizeCustomApiTokenModels,
  resolveEffectiveBaseUrl,
  sanitizeSummaryBaseUrl,
  validateCustomApiBaseUrl,
  type CustomApiTokenSummary,
  type ResolvedCustomApiToken,
  type SaveCustomApiTokenInput,
  type SyncCustomApiModelsInput,
  type SyncCustomApiModelsResult
} from '../../shared/api-tokens/custom-api-tokens'

export type PersistedTokenRecord = {
  id: string
  name: string
  provider: CustomApiTokenSummary['provider']
  baseUrl: string
  apiKeyCiphertext: string
  maskedApiKey: string
  defaultModel: string
  models: string[]
  manualModels?: string[]
  enabled: boolean
  updatedAt: number
}

export type PersistedTokensFile = {
  version: 1
  format: 'coco-custom-api-tokens-safe-storage-v1'
  entries: PersistedTokenRecord[]
}

export const TOKENS_FILE_FORMAT = 'coco-custom-api-tokens-safe-storage-v1' as const
export const MAX_TOKEN_UPDATED_AT = Number.MAX_SAFE_INTEGER - 1

export const createEmptyTokensFile = (): PersistedTokensFile => ({
  version: 1,
  format: TOKENS_FILE_FORMAT,
  entries: []
})

export const nextTokenUpdatedAt = (prevUpdatedAt = 0, now = Date.now()): number => {
  if (
    !Number.isSafeInteger(prevUpdatedAt) ||
    prevUpdatedAt < 0 ||
    prevUpdatedAt > MAX_TOKEN_UPDATED_AT
  ) {
    throw new Error('自定义 API 令牌版本时间戳超出安全递增范围，已拒绝写入以防并发覆盖。')
  }
  const candidateNow = Number.isSafeInteger(Math.trunc(now)) ? Math.trunc(now) : 0
  const next = Math.max(candidateNow, prevUpdatedAt + 1, 1)
  if (!Number.isSafeInteger(next) || next <= prevUpdatedAt || next > MAX_TOKEN_UPDATED_AT) {
    throw new Error('自定义 API 令牌版本时间戳超出安全递增范围，已拒绝写入以防并发覆盖。')
  }
  return next
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isStringArray = (raw: unknown): raw is string[] =>
  Array.isArray(raw) && raw.every((item) => typeof item === 'string')

/** 仅允许显式白名单字段流出至渲染进程，禁止磁盘扩展字段与非法敏感地址外泄。 */
export function toTokenSummary(record: PersistedTokenRecord): CustomApiTokenSummary {
  const { defaultModel, models } = normalizeCustomApiTokenModels(record.models, record.defaultModel)
  const manualModels =
    record.manualModels !== undefined
      ? normalizeCustomApiTokenModels(record.manualModels).models
      : undefined
  return {
    id: record.id,
    name: record.name,
    provider: record.provider,
    baseUrl: sanitizeSummaryBaseUrl(record.baseUrl),
    maskedApiKey: record.maskedApiKey,
    defaultModel,
    models,
    ...(manualModels !== undefined ? { manualModels } : {}),
    enabled: record.enabled === true,
    updatedAt: Number.isFinite(record.updatedAt) ? record.updatedAt : 0
  }
}

export function toResolvedToken(
  record: PersistedTokenRecord,
  apiKey: string
): ResolvedCustomApiToken {
  const summary = toTokenSummary(record)
  return {
    id: summary.id,
    name: summary.name,
    provider: summary.provider,
    baseUrl: summary.baseUrl,
    apiKey,
    defaultModel: summary.defaultModel,
    models: summary.models,
    enabled: summary.enabled,
    updatedAt: summary.updatedAt
  }
}

export function parsePersistedTokensFileStrict(rawJson: string): PersistedTokensFile {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    throw new Error('自定义 API 令牌加密库 JSON 损坏，已拒绝覆盖以保护现有密钥。')
  }
  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    parsed.format !== TOKENS_FILE_FORMAT ||
    !Array.isArray(parsed.entries)
  ) {
    throw new Error('自定义 API 令牌加密库格式或版本不受支持，已拒绝覆盖以保护现有密钥。')
  }
  const seenIds = new Set<string>()
  const entries: PersistedTokenRecord[] = []
  for (const raw of parsed.entries) {
    if (
      !isRecord(raw) ||
      typeof raw.id !== 'string' ||
      !raw.id.trim() ||
      typeof raw.name !== 'string' ||
      !raw.name.trim() ||
      !isCustomApiTokenProvider(raw.provider) ||
      typeof raw.apiKeyCiphertext !== 'string' ||
      !raw.apiKeyCiphertext.trim()
    ) {
      throw new Error('自定义 API 令牌加密库存在损坏条目，已拒绝覆盖以保护现有密钥。')
    }
    const id = raw.id.trim()
    if (seenIds.has(id)) {
      throw new Error('自定义 API 令牌加密库存在重复条目 ID，已拒绝覆盖以保护现有密钥。')
    }
    seenIds.add(id)
    if (typeof raw.enabled !== 'boolean') {
      throw new Error('自定义 API 令牌加密库授权启用状态损坏，已拒绝加载与覆盖以保护现有密钥。')
    }
    if (typeof raw.baseUrl !== 'string') {
      throw new Error('自定义 API 令牌加密库地址字段损坏，已拒绝覆盖以保护现有密钥。')
    }
    const rawBaseUrl = raw.baseUrl.trim()
    let normalizedBaseUrl = ''
    if (rawBaseUrl) {
      const urlCheck = validateCustomApiBaseUrl(rawBaseUrl)
      if (!urlCheck.ok) {
        throw new Error(
          `自定义 API 令牌加密库存在不合规或损坏地址字段（${urlCheck.error}），已拒绝覆盖以保护现有密钥。`
        )
      }
      normalizedBaseUrl = urlCheck.normalizedUrl
    }
    if (raw.defaultModel !== undefined && typeof raw.defaultModel !== 'string') {
      throw new Error('自定义 API 令牌加密库默认模型字段损坏，已拒绝覆盖以保护现有密钥。')
    }
    if (raw.maskedApiKey !== undefined && typeof raw.maskedApiKey !== 'string') {
      throw new Error('自定义 API 令牌加密库脱敏展示字段损坏，已拒绝覆盖以保护现有密钥。')
    }
    if (raw.models !== undefined && !isStringArray(raw.models)) {
      throw new Error('自定义 API 令牌加密库模型列表字段损坏，已拒绝覆盖以保护现有密钥。')
    }
    if (raw.manualModels !== undefined && !isStringArray(raw.manualModels)) {
      throw new Error('自定义 API 令牌加密库手工模型字段损坏，已拒绝覆盖以保护现有密钥。')
    }
    if (
      typeof raw.updatedAt !== 'number' ||
      !Number.isSafeInteger(raw.updatedAt) ||
      raw.updatedAt < 0 ||
      raw.updatedAt > MAX_TOKEN_UPDATED_AT
    ) {
      throw new Error(
        '自定义 API 令牌加密库版本时间戳损坏或超出安全范围，已拒绝覆盖以保护现有密钥。'
      )
    }
    const { defaultModel, models } = normalizeCustomApiTokenModels(
      raw.models ?? [],
      raw.defaultModel
    )
    const manualModels =
      raw.manualModels !== undefined
        ? normalizeCustomApiTokenModels(raw.manualModels).models
        : undefined
    entries.push({
      id,
      name: raw.name.trim(),
      provider: raw.provider,
      baseUrl: normalizedBaseUrl,
      apiKeyCiphertext: raw.apiKeyCiphertext,
      maskedApiKey: raw.maskedApiKey ?? '••••••••',
      defaultModel,
      models,
      ...(manualModels !== undefined ? { manualModels } : {}),
      enabled: raw.enabled,
      updatedAt: raw.updatedAt
    })
  }
  return { version: 1, format: TOKENS_FILE_FORMAT, entries }
}

export function validateSaveTokenFields(input: SaveCustomApiTokenInput): {
  name: string
  baseUrl: string
  defaultModel: string
  models: string[]
  manualModels?: string[]
} {
  const name = input.name.trim()
  if (!name) {
    throw new Error('请填写配置名称')
  }
  if (!isCustomApiTokenProvider(input.provider)) {
    throw new Error('不支持的 API 令牌提供方协议')
  }
  const rawBaseUrl = resolveEffectiveBaseUrl(input.provider, input.baseUrl)
  let baseUrl = ''
  if (rawBaseUrl) {
    const validated = validateCustomApiBaseUrl(rawBaseUrl)
    if (!validated.ok) {
      throw new Error(validated.error)
    }
    baseUrl = validated.normalizedUrl
  }
  const manualModels =
    input.manualModels !== undefined
      ? normalizeCustomApiTokenModels(input.manualModels).models
      : undefined
  const { defaultModel, models } = normalizeCustomApiTokenModels(
    [...(input.models ?? []), ...(manualModels ?? [])],
    input.defaultModel
  )
  return { name, baseUrl, defaultModel, models, manualModels }
}

export function applySyncDiscoveredModels(
  file: PersistedTokensFile,
  input: SyncCustomApiModelsInput
): SyncCustomApiModelsResult {
  const cleanId = input.id.trim()
  const idx = file.entries.findIndex((item) => item.id === cleanId)
  if (idx === -1) {
    return {
      updated: false,
      reason: 'not_found',
      summary: null,
      summaries: file.entries.map(toTokenSummary)
    }
  }
  const existing = file.entries[idx]
  if (!existing.enabled) {
    return {
      updated: false,
      reason: 'disabled',
      summary: toTokenSummary(existing),
      summaries: file.entries.map(toTokenSummary)
    }
  }
  if (
    existing.updatedAt !== input.expectedUpdatedAt ||
    !isSameApiEndpoint(
      existing.provider,
      existing.baseUrl,
      input.expectedProvider,
      input.expectedBaseUrl
    )
  ) {
    return {
      updated: false,
      reason: 'stale',
      summary: toTokenSummary(existing),
      summaries: file.entries.map(toTokenSummary)
    }
  }
  // 首次同步缺少 manualModels 的旧版记录时，按旧版手工填写语义保留原模型并显式落盘来源
  const preservedManual = normalizeCustomApiTokenModels(
    existing.manualModels ?? existing.models
  ).models
  const nextCatalog = normalizeCustomApiTokenModels([...input.discoveredModels, ...preservedManual])
  const nextDefault =
    existing.defaultModel && nextCatalog.models.includes(existing.defaultModel)
      ? existing.defaultModel
      : nextCatalog.defaultModel
  const nextRecord: PersistedTokenRecord = {
    ...existing,
    models: nextCatalog.models,
    manualModels: preservedManual,
    defaultModel: nextDefault,
    updatedAt: nextTokenUpdatedAt(existing.updatedAt)
  }
  file.entries[idx] = nextRecord
  return {
    updated: true,
    summary: toTokenSummary(nextRecord),
    summaries: file.entries.map(toTokenSummary)
  }
}
