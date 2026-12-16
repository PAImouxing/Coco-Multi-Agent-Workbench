import { randomUUID } from 'node:crypto'
import {
  MIN_CUSTOM_API_KEY_LENGTH,
  isCustomApiTokenProvider,
  maskCustomApiKey,
  normalizeCustomApiTokenModels,
  resolveEffectiveBaseUrl,
  sanitizeDisplayBaseUrlForNotice,
  validateCustomApiBaseUrl,
  type LegacyLocalCustomApiToken,
  type LegacyMigrationSkippedItem,
  type MigrateLegacyCustomApiTokensResult
} from '../../shared/api-tokens/custom-api-tokens'
import {
  nextTokenUpdatedAt,
  toTokenSummary,
  type PersistedTokenRecord,
  type PersistedTokensFile
} from './custom-api-token-record'

const areStringArraysEqual = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((item, idx) => item === b[idx])

function isEquivalentMigratedEntry(
  existing: PersistedTokenRecord,
  candidate: {
    name: string
    provider: PersistedTokenRecord['provider']
    baseUrl: string
    apiKey: string
    defaultModel: string
    models: readonly string[]
    manualModels: readonly string[]
    enabled: boolean
  },
  unsealApiKey: (ciphertext: string) => string | null
): boolean {
  const existingKey = unsealApiKey(existing.apiKeyCiphertext)
  const existingManual = existing.manualModels ?? existing.models
  return (
    existingKey !== null &&
    existingKey === candidate.apiKey &&
    existing.name === candidate.name &&
    existing.provider === candidate.provider &&
    existing.baseUrl === candidate.baseUrl &&
    existing.defaultModel === candidate.defaultModel &&
    areStringArraysEqual(existing.models, candidate.models) &&
    areStringArraysEqual(existingManual, candidate.manualModels) &&
    existing.enabled === candidate.enabled
  )
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

export function applyLegacyTokensMigration(
  file: PersistedTokensFile,
  entries: readonly LegacyLocalCustomApiToken[],
  cryptoOps: {
    sealApiKey: (plainKey: string) => string
    unsealApiKey: (ciphertext: string) => string | null
  }
): { changed: boolean; result: MigrateLegacyCustomApiTokensResult } {
  const existingById = new Map<string, PersistedTokenRecord>(
    file.entries.map((item) => [item.id, item])
  )
  const migratedIds: string[] = []
  const migratedIndexes: number[] = []
  const skipped: LegacyMigrationSkippedItem[] = []
  let changed = false

  for (let index = 0; index < entries.length; index += 1) {
    const raw: unknown = entries[index]
    const rec = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : null
    const rawId = rec ? Reflect.get(rec, 'id') : undefined
    const rawName = rec ? Reflect.get(rec, 'name') : undefined
    const rawApiKey = rec ? Reflect.get(rec, 'apiKey') : undefined
    const rawProvider = rec ? Reflect.get(rec, 'provider') : undefined
    const rawBaseUrlField = rec ? Reflect.get(rec, 'baseUrl') : undefined
    const rawEnabled = rec ? Reflect.get(rec, 'enabled') : undefined
    const rawDefaultModel = rec ? Reflect.get(rec, 'defaultModel') : undefined
    const rawModels = rec ? Reflect.get(rec, 'models') : undefined

    const name = typeof rawName === 'string' ? rawName.trim() : ''
    const apiKey = typeof rawApiKey === 'string' ? rawApiKey.trim() : ''
    const safeDisplayUrl =
      typeof rawBaseUrlField === 'string' ? sanitizeDisplayBaseUrlForNotice(rawBaseUrlField) : ''
    const pushSkipped = (reason: string): void => {
      skipped.push({
        index,
        ...(typeof rawId === 'string' && rawId.trim() ? { id: rawId.trim() } : {}),
        name: name || `未命名配置 #${index + 1}`,
        provider: typeof rawProvider === 'string' ? rawProvider : 'unknown',
        baseUrl: safeDisplayUrl,
        reason
      })
    }

    if (!name || !apiKey || !isCustomApiTokenProvider(rawProvider)) {
      pushSkipped('旧配置缺少名称、密钥或协议类型无效。')
      continue
    }
    if (rawId !== undefined && typeof rawId !== 'string') {
      pushSkipped('旧配置 ID 字段类型损坏，已保留原记录待确认。')
      continue
    }
    if (rawBaseUrlField !== undefined && typeof rawBaseUrlField !== 'string') {
      pushSkipped('旧配置地址字段类型损坏，无法确认密钥归属已保留原记录。')
      continue
    }
    if (rawEnabled !== undefined && typeof rawEnabled !== 'boolean') {
      pushSkipped('旧配置启用状态字段类型损坏，为防误启用已保留原记录。')
      continue
    }
    if (rawDefaultModel !== undefined && typeof rawDefaultModel !== 'string') {
      pushSkipped('旧配置默认模型字段类型损坏，已保留原记录。')
      continue
    }
    if (rawModels !== undefined && !isStringArray(rawModels)) {
      pushSkipped('旧配置模型列表字段类型损坏，已保留原记录。')
      continue
    }
    if (apiKey.length < MIN_CUSTOM_API_KEY_LENGTH) {
      pushSkipped(`API 令牌长度不足 ${MIN_CUSTOM_API_KEY_LENGTH} 个字符，需重新配置。`)
      continue
    }

    const effectiveRawBaseUrl = resolveEffectiveBaseUrl(rawProvider, rawBaseUrlField ?? '')
    let baseUrl = ''
    if (effectiveRawBaseUrl) {
      const validated = validateCustomApiBaseUrl(effectiveRawBaseUrl)
      if (!validated.ok) {
        pushSkipped(validated.error)
        continue
      }
      baseUrl = validated.normalizedUrl
    }

    const enabled = rawEnabled ?? true
    const id = rawId?.trim() || randomUUID()
    const { defaultModel, models } = normalizeCustomApiTokenModels(rawModels, rawDefaultModel)
    const existing = existingById.get(id)
    if (existing) {
      if (
        isEquivalentMigratedEntry(
          existing,
          {
            name,
            provider: rawProvider,
            baseUrl,
            apiKey,
            defaultModel,
            models,
            manualModels: models,
            enabled
          },
          cryptoOps.unsealApiKey
        )
      ) {
        migratedIds.push(id)
        migratedIndexes.push(index)
      } else {
        pushSkipped('检测到重复 ID 但密钥或服务配置与已存记录不一致，已保留旧记录防止数据丢失。')
      }
      continue
    }

    const nextRecord: PersistedTokenRecord = {
      id,
      name,
      provider: rawProvider,
      baseUrl,
      apiKeyCiphertext: cryptoOps.sealApiKey(apiKey),
      maskedApiKey: maskCustomApiKey(apiKey),
      defaultModel,
      models,
      manualModels: models,
      enabled,
      updatedAt: nextTokenUpdatedAt(0)
    }
    file.entries.push(nextRecord)
    existingById.set(id, nextRecord)
    migratedIds.push(id)
    migratedIndexes.push(index)
    changed = true
  }

  return {
    changed,
    result: {
      summaries: file.entries.map(toTokenSummary),
      migratedIds,
      migratedIndexes,
      skipped
    }
  }
}
