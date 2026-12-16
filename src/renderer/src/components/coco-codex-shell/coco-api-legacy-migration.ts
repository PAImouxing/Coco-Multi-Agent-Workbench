import {
  isCustomApiTokenProvider,
  sanitizeDisplayBaseUrlForNotice,
  type CustomApiTokenSummary,
  type LegacyLocalCustomApiToken,
  type LegacyMigrationSkippedItem,
  type MigrateLegacyCustomApiTokensResult
} from '../../../../shared/api-tokens/custom-api-tokens'

export const LEGACY_API_TOKENS_STORAGE_KEY = 'coco:custom-api-tokens:v1'

export type LegacyStorageReadResult = {
  hasRawStorage: boolean
  rawItems: unknown[]
  candidates: { rawIndex: number; entry: LegacyLocalCustomApiToken }[]
  invalidItems: LegacyMigrationSkippedItem[]
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

export function readLegacyTokensFromStorage(): LegacyStorageReadResult {
  if (typeof window === 'undefined') {
    return { hasRawStorage: false, rawItems: [], candidates: [], invalidItems: [] }
  }
  try {
    const raw = window.localStorage.getItem(LEGACY_API_TOKENS_STORAGE_KEY)
    if (!raw) {
      return { hasRawStorage: false, rawItems: [], candidates: [], invalidItems: [] }
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return {
        hasRawStorage: true,
        rawItems: [],
        candidates: [],
        invalidItems: [
          {
            index: 0,
            name: '旧版令牌存储',
            provider: 'unknown',
            baseUrl: '',
            reason: '旧版存储格式非数组，已保留原始数据待确认。'
          }
        ]
      }
    }
    const candidates: { rawIndex: number; entry: LegacyLocalCustomApiToken }[] = []
    const invalidItems: LegacyMigrationSkippedItem[] = []
    for (let rawIndex = 0; rawIndex < parsed.length; rawIndex += 1) {
      const item = parsed[rawIndex]
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        invalidItems.push({
          index: rawIndex,
          name: `旧配置 #${rawIndex + 1}`,
          provider: 'unknown',
          baseUrl: '',
          reason: '旧配置条目结构损坏。'
        })
        continue
      }
      const m = new Map<string, unknown>(Object.entries(item))
      const [name, apiKey, provider] = [m.get('name'), m.get('apiKey'), m.get('provider')]
      const [id, baseUrl, defaultModel, models, enabled] = [
        m.get('id'),
        m.get('baseUrl'),
        m.get('defaultModel'),
        m.get('models'),
        m.get('enabled')
      ]
      const safeDisplayUrl =
        typeof baseUrl === 'string' ? sanitizeDisplayBaseUrlForNotice(baseUrl) : ''
      const pushInvalid = (reason: string): void => {
        invalidItems.push({
          index: rawIndex,
          ...(typeof id === 'string' && id.trim() ? { id: id.trim() } : {}),
          name: typeof name === 'string' && name.trim() ? name.trim() : `旧配置 #${rawIndex + 1}`,
          provider: typeof provider === 'string' ? provider : 'unknown',
          baseUrl: safeDisplayUrl,
          reason
        })
      }

      if (
        typeof name !== 'string' ||
        typeof apiKey !== 'string' ||
        !isCustomApiTokenProvider(provider)
      ) {
        pushInvalid('旧配置缺少名称、密钥或协议类型不受支持。')
        continue
      }
      if (id !== undefined && typeof id !== 'string') {
        pushInvalid('旧配置 ID 字段类型损坏，已保留原记录待确认。')
        continue
      }
      if (baseUrl !== undefined && typeof baseUrl !== 'string') {
        pushInvalid('旧配置地址字段类型损坏，无法确认密钥归属已保留原记录。')
        continue
      }
      if (enabled !== undefined && typeof enabled !== 'boolean') {
        pushInvalid('旧配置启用状态字段类型损坏，为防误启用已保留原记录。')
        continue
      }
      if (defaultModel !== undefined && typeof defaultModel !== 'string') {
        pushInvalid('旧配置默认模型字段类型损坏，已保留原记录。')
        continue
      }
      if (models !== undefined && !isStringArray(models)) {
        pushInvalid('旧配置模型列表字段类型损坏，已保留原记录。')
        continue
      }
      candidates.push({
        rawIndex,
        entry: {
          ...(id !== undefined ? { id } : {}),
          name,
          provider,
          baseUrl: baseUrl ?? '',
          apiKey,
          ...(defaultModel !== undefined ? { defaultModel } : {}),
          ...(models !== undefined ? { models } : {}),
          ...(enabled !== undefined ? { enabled } : {})
        }
      })
    }
    return { hasRawStorage: true, rawItems: parsed, candidates, invalidItems }
  } catch {
    return {
      hasRawStorage: true,
      rawItems: [],
      candidates: [],
      invalidItems: [
        {
          index: 0,
          name: '旧版令牌存储',
          provider: 'unknown',
          baseUrl: '',
          reason: '旧版存储 JSON 解析失败，已保留原始数据以防丢失。'
        }
      ]
    }
  }
}

export function normalizeMigrationResponse(
  raw: MigrateLegacyCustomApiTokensResult | CustomApiTokenSummary[],
  candidateCount: number
): MigrateLegacyCustomApiTokensResult {
  if (Array.isArray(raw)) {
    // 旧数组格式无法逐项确认迁入结果，绝不猜测全部成功或清理本地原始记录
    return {
      summaries: raw,
      migratedIds: [],
      migratedIndexes: [],
      skipped: Array.from({ length: candidateCount }, (_, idx) => ({
        index: idx,
        name: `旧配置 #${idx + 1}`,
        provider: 'unknown',
        baseUrl: '',
        reason: '主进程未返回逐项迁移确认，已保留旧记录防止数据丢失。'
      }))
    }
  }
  return raw
}

export function reconcileLegacyStorageAfterMigration(
  legacy: LegacyStorageReadResult,
  res: MigrateLegacyCustomApiTokensResult
): LegacyMigrationSkippedItem[] {
  const migratedRawIndexes = new Set<number>()
  for (const candidateIdx of res.migratedIndexes) {
    const matched = legacy.candidates[candidateIdx]
    if (matched) {
      migratedRawIndexes.add(matched.rawIndex)
    }
  }
  const remainingRaw = legacy.rawItems.filter((_item, rawIdx) => !migratedRawIndexes.has(rawIdx))
  const allSkipped = [...legacy.invalidItems, ...res.skipped]
  try {
    if (remainingRaw.length === 0 && allSkipped.length === 0) {
      window.localStorage.removeItem(LEGACY_API_TOKENS_STORAGE_KEY)
    } else if (legacy.rawItems.length > 0) {
      // 仅剔除已安全迁入加密库的记录，保留不合规旧项供用户修正，严防数据丢失与已迁密钥明文残留
      window.localStorage.setItem(LEGACY_API_TOKENS_STORAGE_KEY, JSON.stringify(remainingRaw))
    }
  } catch {
    /* 忽略存储写入异常 */
  }
  return allSkipped
}

export function clearLegacyStorageTokens(): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.removeItem(LEGACY_API_TOKENS_STORAGE_KEY)
  } catch {
    /* 忽略清理异常 */
  }
}
