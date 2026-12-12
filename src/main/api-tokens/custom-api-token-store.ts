import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { guardedSafeStorage } from '../host/safe-storage-availability'
import { enqueuePathWrite, isErrnoCode } from '../storage/coco-async-file-io'
import { writeSecureFile, isUnreadableError } from '../../shared/secure-storage/secure-file'
import {
  isCustomApiTokenProvider,
  maskCustomApiKey,
  normalizeCustomApiTokenModels,
  resolveEffectiveBaseUrl,
  type CustomApiTokenProvider,
  type CustomApiTokenSummary,
  type LegacyLocalCustomApiToken,
  type ResolvedCustomApiToken,
  type SaveCustomApiTokenInput
} from '../../shared/api-tokens/custom-api-tokens'

const STORE_DIR_NAME = 'coco-api-tokens'
const STORE_FILE_NAME = 'custom-api-tokens.json.enc'
const MAX_STORE_BYTES = 2 * 1024 * 1024

type PersistedTokenRecord = {
  id: string
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  apiKeyCiphertext: string
  maskedApiKey: string
  defaultModel: string
  models: string[]
  enabled: boolean
  updatedAt: number
}

type PersistedTokensFile = {
  version: 1
  format: 'coco-custom-api-tokens-safe-storage-v1'
  entries: PersistedTokenRecord[]
}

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

const emptyFile = (): PersistedTokensFile => ({
  version: 1,
  format: 'coco-custom-api-tokens-safe-storage-v1',
  entries: []
})

const toSummary = (r: PersistedTokenRecord): CustomApiTokenSummary => ({
  id: r.id,
  name: r.name,
  provider: r.provider,
  baseUrl: r.baseUrl,
  maskedApiKey: r.maskedApiKey,
  defaultModel: r.defaultModel,
  models: [...r.models],
  enabled: r.enabled,
  updatedAt: r.updatedAt
})

export class CustomApiTokenStore {
  private readonly filePath: string
  private readonly crypto: CustomApiTokenCrypto

  constructor(baseDir: string, crypto: CustomApiTokenCrypto = defaultCrypto) {
    this.filePath = join(baseDir, STORE_DIR_NAME, STORE_FILE_NAME)
    this.crypto = crypto
  }

  private async readFile(): Promise<PersistedTokensFile> {
    try {
      const fileStat = await stat(this.filePath)
      if (fileStat.size > MAX_STORE_BYTES) {
        return emptyFile()
      }
      const parsed: PersistedTokensFile = JSON.parse(await readFile(this.filePath, 'utf8'))
      if (
        parsed?.version === 1 &&
        parsed.format === 'coco-custom-api-tokens-safe-storage-v1' &&
        Array.isArray(parsed.entries)
      ) {
        return {
          ...parsed,
          entries: parsed.entries.filter(
            (i) =>
              i &&
              typeof i.id === 'string' &&
              typeof i.name === 'string' &&
              isCustomApiTokenProvider(i.provider) &&
              typeof i.apiKeyCiphertext === 'string'
          )
        }
      }
    } catch (error) {
      if (isErrnoCode(error, 'ENOENT')) {
        return emptyFile()
      }
      if (isUnreadableError(error)) {
        throw new Error('自定义 API 令牌加密库不可读，已拒绝覆盖以保护现有密钥。')
      }
    }
    return emptyFile()
  }

  private writeFile(data: PersistedTokensFile): void {
    const serialized = JSON.stringify(data, null, 2)
    if (Buffer.byteLength(serialized, 'utf8') > MAX_STORE_BYTES) {
      throw new Error('自定义 API 令牌库体积超出限制。')
    }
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
    if (!apiKey) {
      return null
    }
    return {
      id: entry.id,
      name: entry.name,
      provider: entry.provider,
      baseUrl: entry.baseUrl,
      apiKey,
      defaultModel: entry.defaultModel,
      models: [...entry.models],
      enabled: entry.enabled,
      updatedAt: entry.updatedAt
    }
  }

  async listSummaries(): Promise<CustomApiTokenSummary[]> {
    return (await this.readFile()).entries.map(toSummary)
  }

  async listResolvedEnabled(): Promise<ResolvedCustomApiToken[]> {
    return (await this.readFile()).entries
      .filter((e) => e.enabled)
      .map((e) => this.toResolved(e))
      .filter((item): item is ResolvedCustomApiToken => Boolean(item))
  }

  async resolveById(id: string): Promise<ResolvedCustomApiToken | null> {
    const entry = (await this.readFile()).entries.find((item) => item.id === id)
    return entry ? this.toResolved(entry) : null
  }

  async hasEnabledOfficialProvider(provider: CustomApiTokenProvider): Promise<boolean> {
    return (await this.readFile()).entries.some(
      (entry) => entry.enabled && entry.provider === provider
    )
  }

  async save(input: SaveCustomApiTokenInput): Promise<CustomApiTokenSummary> {
    const name = input.name.trim()
    if (!name) {
      throw new Error('请填写配置名称')
    }
    if (!isCustomApiTokenProvider(input.provider)) {
      throw new Error('不支持的 API 令牌提供方协议')
    }
    const baseUrl = resolveEffectiveBaseUrl(input.provider, input.baseUrl)
    const { defaultModel, models } = normalizeCustomApiTokenModels(input.models, input.defaultModel)

    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      const now = Date.now()
      const idx = input.id ? file.entries.findIndex((item) => item.id === input.id) : -1

      if (idx !== -1) {
        const existing = file.entries[idx]
        const trimmedKey = input.apiKey?.trim() ?? ''
        const nextRecord: PersistedTokenRecord = {
          ...existing,
          name,
          provider: input.provider,
          baseUrl,
          apiKeyCiphertext: trimmedKey ? this.sealApiKey(trimmedKey) : existing.apiKeyCiphertext,
          maskedApiKey: trimmedKey ? maskCustomApiKey(trimmedKey) : existing.maskedApiKey,
          defaultModel,
          models,
          enabled: input.enabled ?? existing.enabled,
          updatedAt: now
        }
        file.entries[idx] = nextRecord
        this.writeFile(file)
        return toSummary(nextRecord)
      }

      const plainKey = input.apiKey?.trim() ?? ''
      if (!plainKey) {
        throw new Error('请填写 API 令牌')
      }
      const record: PersistedTokenRecord = {
        id: input.id?.trim() || randomUUID(),
        name,
        provider: input.provider,
        baseUrl,
        apiKeyCiphertext: this.sealApiKey(plainKey),
        maskedApiKey: maskCustomApiKey(plainKey),
        defaultModel,
        models,
        enabled: input.enabled ?? true,
        updatedAt: now
      }
      file.entries.push(record)
      this.writeFile(file)
      return toSummary(record)
    })
  }

  async toggle(id: string, enabled: boolean): Promise<CustomApiTokenSummary[]> {
    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      let changed = false
      for (const entry of file.entries) {
        if (entry.id === id) {
          entry.enabled = enabled
          entry.updatedAt = Date.now()
          changed = true
        }
      }
      if (changed) {
        this.writeFile(file)
      }
      return file.entries.map(toSummary)
    })
  }

  async delete(id: string): Promise<CustomApiTokenSummary[]> {
    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      const next = file.entries.filter((item) => item.id !== id)
      if (next.length !== file.entries.length) {
        file.entries = next
        this.writeFile(file)
      }
      return file.entries.map(toSummary)
    })
  }

  async migrateLegacy(
    entries: readonly LegacyLocalCustomApiToken[]
  ): Promise<CustomApiTokenSummary[]> {
    if (!Array.isArray(entries) || entries.length === 0) {
      return this.listSummaries()
    }
    return enqueuePathWrite(this.filePath, async () => {
      const file = await this.readFile()
      const existingIds = new Set(file.entries.map((item) => item.id))
      let changed = false
      for (const raw of entries) {
        const name = typeof raw?.name === 'string' ? raw.name.trim() : ''
        const apiKey = typeof raw?.apiKey === 'string' ? raw.apiKey.trim() : ''
        if (!name || !apiKey || !isCustomApiTokenProvider(raw?.provider)) {
          continue
        }
        const id = raw.id?.trim() || randomUUID()
        if (existingIds.has(id)) {
          continue
        }
        const { defaultModel, models } = normalizeCustomApiTokenModels(raw.models, raw.defaultModel)
        file.entries.push({
          id,
          name,
          provider: raw.provider,
          baseUrl: resolveEffectiveBaseUrl(raw.provider, raw.baseUrl),
          apiKeyCiphertext: this.sealApiKey(apiKey),
          maskedApiKey: maskCustomApiKey(apiKey),
          defaultModel,
          models,
          enabled: raw.enabled ?? true,
          updatedAt: Date.now()
        })
        existingIds.add(id)
        changed = true
      }
      if (changed) {
        this.writeFile(file)
      }
      return file.entries.map(toSummary)
    })
  }
}

let sharedStore: CustomApiTokenStore | null = null

export function getCustomApiTokenStore(): CustomApiTokenStore {
  sharedStore ??= new CustomApiTokenStore(app.getPath('userData'))
  return sharedStore
}
