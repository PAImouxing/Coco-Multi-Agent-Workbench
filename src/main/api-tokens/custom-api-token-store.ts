import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { guardedSafeStorage } from '../host/safe-storage-availability'
import { enqueuePathWrite, isErrnoCode } from '../storage/coco-async-file-io'
import { writeSecureFile, isUnreadableError } from '../../shared/secure-storage/secure-file'
import {
  MIN_CUSTOM_API_KEY_LENGTH,
  isSameApiEndpoint,
  maskCustomApiKey,
  type CustomApiTokenProvider,
  type CustomApiTokenSummary,
  type LegacyLocalCustomApiToken,
  type MigrateLegacyCustomApiTokensResult,
  type ResolvedCustomApiToken,
  type SaveCustomApiTokenInput,
  type SyncCustomApiModelsInput,
  type SyncCustomApiModelsResult
} from '../../shared/api-tokens/custom-api-tokens'
import { applyLegacyTokensMigration } from './custom-api-token-migration'
import {
  applySyncDiscoveredModels,
  createEmptyTokensFile,
  nextTokenUpdatedAt,
  parsePersistedTokensFileStrict,
  toResolvedToken,
  toTokenSummary,
  validateSaveTokenFields,
  type PersistedTokenRecord,
  type PersistedTokensFile
} from './custom-api-token-record'

const STORE_DIR_NAME = 'coco-api-tokens'
const STORE_FILE_NAME = 'custom-api-tokens.json.enc'
const MAX_STORE_BYTES = 2 * 1024 * 1024

export type CustomApiTokenCrypto = {
  isEncryptionAvailable: () => boolean
  encryptString: (plainText: string) => Buffer
  decryptString: (cipherText: Buffer) => string
}

const defaultCrypto: CustomApiTokenCrypto = {
  isEncryptionAvailable: () => guardedSafeStorage.isEncryptionAvailable(),
  encryptString: (plainText) => guardedSafeStorage.encryptString(plainText),
  decryptString: (cipherText) => guardedSafeStorage.decryptString(cipherText)
}

export class CustomApiTokenStore {
  private readonly filePath: string
  private readonly crypto: CustomApiTokenCrypto

  constructor(baseDir: string, crypto: CustomApiTokenCrypto = defaultCrypto) {
    this.filePath = join(baseDir, STORE_DIR_NAME, STORE_FILE_NAME)
    this.crypto = crypto
  }

  private async readFile(): Promise<PersistedTokensFile> {
    let fileStat: Awaited<ReturnType<typeof stat>>
    try {
      fileStat = await stat(this.filePath)
    } catch (error) {
      if (isErrnoCode(error, 'ENOENT')) {
        return createEmptyTokensFile()
      }
      if (isUnreadableError(error)) {
        throw new Error('自定义 API 令牌加密库不可读，已拒绝覆盖以保护现有密钥。')
      }
      throw new Error('读取自定义 API 令牌加密库失败，已拒绝覆盖以保护现有密钥。')
    }
    if (fileStat.size > MAX_STORE_BYTES) {
      throw new Error('自定义 API 令牌加密库体积超限，已拒绝覆盖以保护现有密钥。')
    }
    let raw: string
    try {
      raw = await readFile(this.filePath, 'utf8')
    } catch {
      throw new Error('自定义 API 令牌加密库不可读，已拒绝覆盖以保护现有密钥。')
    }
    return parsePersistedTokensFileStrict(raw)
  }

  private writeFile(data: PersistedTokensFile): void {
    const serialized = JSON.stringify(data, null, 2)
    if (Buffer.byteLength(serialized, 'utf8') > MAX_STORE_BYTES) {
      throw new Error('自定义 API 令牌库体积超出限制。')
    }
    // 写入前强制跑严格解析自检，保证任意成功落盘的数据下次必定可读
    parsePersistedTokensFileStrict(serialized)
    writeSecureFile(this.filePath, serialized)
  }

  private sealApiKey(plainKey: string): string {
    if (!this.crypto.isEncryptionAvailable()) {
      throw new Error('当前系统加密服务不可用，为保护密钥安全已拒绝明文落盘。')
    }
    return this.crypto.encryptString(plainKey).toString('base64')
  }

  private unsealApiKey(ciphertext: string): string | null {
    if (!ciphertext || !this.crypto.isEncryptionAvailable()) {
      return null
    }
    try {
      return this.crypto.decryptString(Buffer.from(ciphertext, 'base64'))
    } catch {
      return null
    }
  }

  private toResolved(entry: PersistedTokenRecord): ResolvedCustomApiToken | null {
    const apiKey = this.unsealApiKey(entry.apiKeyCiphertext)
    return apiKey ? toResolvedToken(entry, apiKey) : null
  }

  async listSummaries(): Promise<CustomApiTokenSummary[]> {
    return (await this.readFile()).entries.map(toTokenSummary)
  }

  async listResolvedEnabled(): Promise<ResolvedCustomApiToken[]> {
    return (await this.readFile()).entries
      .filter((e) => e.enabled)
      .map((e) => this.toResolved(e))
      .filter((item): item is ResolvedCustomApiToken => Boolean(item))
  }

  async resolveById(id: string): Promise<ResolvedCustomApiToken | null> {
    const cleanId = id.trim()
    const entry = cleanId
      ? (await this.readFile()).entries.find((item) => item.id === cleanId)
      : undefined
    return entry ? this.toResolved(entry) : null
  }

  async hasEnabledOfficialProvider(provider: CustomApiTokenProvider): Promise<boolean> {
    return (await this.readFile()).entries.some(
      (entry) => entry.enabled && entry.provider === provider
    )
  }

  async save(input: SaveCustomApiTokenInput): Promise<CustomApiTokenSummary> {
    if (input.enabled !== undefined && typeof input.enabled !== 'boolean') {
      throw new Error('API 令牌启用状态参数无效。')
    }
    const { name, baseUrl, defaultModel, models, manualModels } = validateSaveTokenFields(input)

    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      const now = Date.now()
      const normalizedId = input.id?.trim() ?? ''
      const idx = normalizedId ? file.entries.findIndex((item) => item.id === normalizedId) : -1

      if (idx !== -1) {
        const existing = file.entries[idx]
        const trimmedKey = input.apiKey?.trim() ?? ''
        if (trimmedKey && trimmedKey.length < MIN_CUSTOM_API_KEY_LENGTH) {
          throw new Error(
            `API 令牌长度过短（至少 ${MIN_CUSTOM_API_KEY_LENGTH} 个字符），请填写有效密钥。`
          )
        }
        // 换协议、域名或服务路径时禁止复用旧密文，防止密钥被重放发送到新服务
        if (
          !trimmedKey &&
          !isSameApiEndpoint(existing.provider, existing.baseUrl, input.provider, baseUrl)
        ) {
          throw new Error(
            '修改接口协议、域名或服务路径时，为防止密钥发往新服务，请重新填写 API 令牌。'
          )
        }
        const nextManual = manualModels !== undefined ? manualModels : existing.manualModels
        const nextRecord: PersistedTokenRecord = {
          id: existing.id,
          name,
          provider: input.provider,
          baseUrl,
          apiKeyCiphertext: trimmedKey ? this.sealApiKey(trimmedKey) : existing.apiKeyCiphertext,
          maskedApiKey: trimmedKey ? maskCustomApiKey(trimmedKey) : existing.maskedApiKey,
          defaultModel,
          models,
          ...(nextManual !== undefined ? { manualModels: nextManual } : {}),
          enabled: input.enabled ?? existing.enabled,
          updatedAt: nextTokenUpdatedAt(existing.updatedAt, now)
        }
        file.entries[idx] = nextRecord
        this.writeFile(file)
        return toTokenSummary(nextRecord)
      }

      const plainKey = input.apiKey?.trim() ?? ''
      if (!plainKey) {
        throw new Error('请填写 API 令牌')
      }
      if (plainKey.length < MIN_CUSTOM_API_KEY_LENGTH) {
        throw new Error(
          `API 令牌长度过短（至少 ${MIN_CUSTOM_API_KEY_LENGTH} 个字符），请填写有效密钥。`
        )
      }
      const record: PersistedTokenRecord = {
        id: normalizedId || randomUUID(),
        name,
        provider: input.provider,
        baseUrl,
        apiKeyCiphertext: this.sealApiKey(plainKey),
        maskedApiKey: maskCustomApiKey(plainKey),
        defaultModel,
        models,
        ...(manualModels !== undefined ? { manualModels } : {}),
        enabled: input.enabled ?? true,
        updatedAt: nextTokenUpdatedAt(0, now)
      }
      file.entries.push(record)
      this.writeFile(file)
      return toTokenSummary(record)
    })
  }

  /** 原子刷新模型目录：在写入锁内重读最新记录并校验版本/协议/域名/启用态，仅替换探测集合并保留手工模型。 */
  async syncDiscoveredModels(input: SyncCustomApiModelsInput): Promise<SyncCustomApiModelsResult> {
    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      const res = applySyncDiscoveredModels(file, input)
      if (res.updated) {
        this.writeFile(file)
      }
      return res
    })
  }

  async toggle(id: string, enabled: boolean): Promise<CustomApiTokenSummary[]> {
    if (typeof enabled !== 'boolean') {
      throw new Error('API 令牌启用状态参数无效。')
    }
    const cleanId = id.trim()
    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      let changed = false
      for (const entry of file.entries) {
        if (entry.id === cleanId) {
          entry.enabled = enabled
          entry.updatedAt = nextTokenUpdatedAt(entry.updatedAt)
          changed = true
        }
      }
      if (changed) {
        this.writeFile(file)
      }
      return file.entries.map(toTokenSummary)
    })
  }

  async delete(id: string): Promise<CustomApiTokenSummary[]> {
    const cleanId = id.trim()
    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      const next = file.entries.filter((item) => item.id !== cleanId)
      if (next.length !== file.entries.length) {
        file.entries = next
        this.writeFile(file)
      }
      return file.entries.map(toTokenSummary)
    })
  }

  async migrateLegacy(
    entries: readonly LegacyLocalCustomApiToken[]
  ): Promise<MigrateLegacyCustomApiTokensResult> {
    if (!Array.isArray(entries) || entries.length === 0) {
      return {
        summaries: await this.listSummaries(),
        migratedIds: [],
        migratedIndexes: [],
        skipped: []
      }
    }
    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      const { changed, result } = applyLegacyTokensMigration(file, entries, {
        sealApiKey: (key) => this.sealApiKey(key),
        unsealApiKey: (ciphertext) => this.unsealApiKey(ciphertext)
      })
      if (changed) {
        this.writeFile(file)
      }
      return result
    })
  }
}

let sharedStore: CustomApiTokenStore | null = null

export function getCustomApiTokenStore(): CustomApiTokenStore {
  sharedStore ??= new CustomApiTokenStore(app.getPath('userData'))
  return sharedStore
}
