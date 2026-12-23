import { createHash, randomUUID } from 'node:crypto'
import { access, constants, open, readFile, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { atomicWriteFile, enqueuePathWrite, pathExists } from '../../storage/coco-async-file-io'
import { GEMINI_IMAGE_PREFIX } from './gemini-image-protocol'
import { detectImageMagic, MIME_BY_EXT, type DetectedImageMagic } from './image-magic'
import type { GeminiWebTransport } from './web-engine-types'
import type { GeminiWebEnvelope } from './ws-protocol'

export { detectImageMagic, type DetectedImageMagic }

export const ATTACHMENT_CHUNK_BYTES = 512 * 1024
export const ATTACHMENT_MAX_INFLIGHT = 4
export const MAX_SINGLE_FILE_BYTES = 100 * 1024 * 1024
export const MAX_TURN_TOTAL_BYTES = 200 * 1024 * 1024
export const MAX_GENERATED_IMAGE_BYTES = 20 * 1024 * 1024

const GENERATED_IMAGE_ID_RE = /^[0-9a-f]{64}\.(png|jpg|webp|gif)$/

export type GeminiWebAttachmentStoreOptions = {
  userDataDir: string
  chunkBytes?: number
  maxInflight?: number
  openFile?: typeof open
}
export type UploadLocalFilesParams = {
  sessionId: string
  requestId: string
  filePaths: readonly string[]
  transport: GeminiWebTransport
  timeoutMs?: number
  expectedTabId?: number
  expectedConversationId?: string
  requireNewConversation?: boolean
  forbiddenConversationIds?: readonly string[]
}
export type UploadedAttachmentRecord = {
  uploadId: string
  fileName: string
  sizeBytes: number
  mimeType: string
}
export type AttachmentUploadErrorCode =
  | 'attachment_too_large'
  | 'attachment_unreadable'
  | 'attachment_upload_failed'
export type UploadLocalFilesResult =
  | { ok: true; uploads: UploadedAttachmentRecord[]; tabId?: number }
  | { ok: false; code: AttachmentUploadErrorCode; detail: string }
export type SavedGeneratedImage = {
  imageId: string
  protocolUrl: string
  mimeType: string
  sizeBytes: number
}
export type ReadGeneratedImageResult = { data: Uint8Array; mimeType: string }

type ValidatedLocalFile = {
  filePath: string
  fileName: string
  sizeBytes: number
  mimeType: string
}
type UploadFailure = { ok: false; code: AttachmentUploadErrorCode; detail: string }

function failUpload(code: AttachmentUploadErrorCode, detail: string): UploadFailure {
  return { ok: false, code, detail }
}

function getAckError(envelope: GeminiWebEnvelope): string | null {
  if (envelope.type !== 'ERROR' && envelope.payload.ok !== false) {
    return null
  }
  const reason = envelope.payload.message ?? envelope.payload.error ?? envelope.type
  return typeof reason === 'string' && reason.length > 0 ? reason : 'Upload request rejected'
}

export class GeminiWebAttachmentStore {
  private readonly generatedImagesDir: string
  private readonly chunkBytes: number
  private readonly maxInflight: number
  private readonly openFile: typeof open

  constructor(options: GeminiWebAttachmentStoreOptions) {
    this.generatedImagesDir = join(options.userDataDir, 'gemini-web', 'generated-images')
    this.chunkBytes = Math.max(1, Math.floor(options.chunkBytes ?? ATTACHMENT_CHUNK_BYTES))
    this.maxInflight = Math.max(1, Math.floor(options.maxInflight ?? ATTACHMENT_MAX_INFLIGHT))
    this.openFile = options.openFile ?? open
  }

  async uploadLocalFiles(params: UploadLocalFilesParams): Promise<UploadLocalFilesResult> {
    const validated = await this.validateLocalFiles(params.filePaths)
    if (!validated.ok) {
      return validated
    }
    if (validated.files.length === 0) {
      return { ok: true, uploads: [] }
    }
    if (!params.transport.isConnected()) {
      return failUpload('attachment_upload_failed', 'Transport is not connected')
    }
    const uploads: UploadedAttachmentRecord[] = []
    let tabId = params.expectedTabId
    for (const file of validated.files) {
      const nextParams = tabId !== undefined ? { ...params, expectedTabId: tabId } : params
      const result = await this.uploadSingleFile(file, nextParams)
      if (!result.ok) {
        return result
      }
      uploads.push(result.record)
      if (tabId === undefined && result.tabId !== undefined) {
        tabId = result.tabId
      }
    }
    return { ok: true, uploads, ...(tabId !== undefined ? { tabId } : {}) }
  }

  async saveGeneratedImage(bytes: Uint8Array): Promise<SavedGeneratedImage> {
    if (bytes.byteLength === 0) {
      throw new Error('Generated image payload is empty')
    }
    if (bytes.byteLength > MAX_GENERATED_IMAGE_BYTES) {
      throw new Error(`Generated image exceeds limit of ${MAX_GENERATED_IMAGE_BYTES} bytes`)
    }
    const detected = detectImageMagic(bytes)
    if (!detected) {
      throw new Error('Unsupported or invalid generated image header')
    }
    const imageId = `${createHash('sha256').update(bytes).digest('hex')}.${detected.ext}`
    const targetPath = join(this.generatedImagesDir, imageId)
    // Serialize per-hash atomic write so duplicate saves remain idempotent on Windows.
    await enqueuePathWrite(targetPath, async () => {
      if (!(await pathExists(targetPath))) {
        await atomicWriteFile(targetPath, bytes)
      }
    })
    return {
      imageId,
      protocolUrl: `${GEMINI_IMAGE_PREFIX}${imageId}`,
      mimeType: detected.mimeType,
      sizeBytes: bytes.byteLength
    }
  }

  async readGeneratedImage(imageId: string): Promise<ReadGeneratedImageResult | null> {
    if (!GENERATED_IMAGE_ID_RE.test(imageId)) {
      return null
    }
    let raw: Buffer
    try {
      raw = await readFile(join(this.generatedImagesDir, imageId))
    } catch {
      return null
    }
    const data = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
    const detected = detectImageMagic(data)
    return detected ? { data, mimeType: detected.mimeType } : null
  }

  private async validateLocalFiles(
    filePaths: readonly string[]
  ): Promise<{ ok: true; files: ValidatedLocalFile[] } | UploadFailure> {
    const files: ValidatedLocalFile[] = []
    let turnTotalBytes = 0
    for (const filePath of filePaths) {
      const fileName = basename(filePath)
      let sizeBytes = 0
      try {
        const info = await stat(filePath)
        if (!info.isFile()) {
          return failUpload('attachment_unreadable', `Not a regular file: ${fileName}`)
        }
        await access(filePath, constants.R_OK)
        sizeBytes = info.size
      } catch (error) {
        return failUpload(
          'attachment_unreadable',
          `Cannot read attachment: ${error instanceof Error ? error.message : String(error)}`
        )
      }
      if (sizeBytes <= 0) {
        return failUpload('attachment_unreadable', `Attachment is empty: ${fileName}`)
      }
      if (sizeBytes > MAX_SINGLE_FILE_BYTES) {
        return failUpload(
          'attachment_too_large',
          `${fileName} exceeds ${MAX_SINGLE_FILE_BYTES} bytes`
        )
      }
      turnTotalBytes += sizeBytes
      if (turnTotalBytes > MAX_TURN_TOTAL_BYTES) {
        return failUpload(
          'attachment_too_large',
          `Turn attachments exceed ${MAX_TURN_TOTAL_BYTES} bytes`
        )
      }
      const mimeType = MIME_BY_EXT[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
      files.push({ filePath, fileName, sizeBytes, mimeType })
    }
    return { ok: true, files }
  }

  private async uploadSingleFile(
    file: ValidatedLocalFile,
    params: UploadLocalFilesParams
  ): Promise<{ ok: true; record: UploadedAttachmentRecord; tabId?: number } | UploadFailure> {
    const uploadId = randomUUID()
    const totalChunks = Math.ceil(file.sizeBytes / this.chunkBytes)
    const { expectedConversationId: cid, forbiddenConversationIds: fids } = params
    let lockedTabId = typeof params.expectedTabId === 'number' ? params.expectedTabId : undefined
    const meta: Record<string, unknown> = {
      sessionId: params.sessionId,
      requestId: params.requestId,
      uploadId,
      fileName: file.fileName,
      mimeType: file.mimeType,
      totalBytes: file.sizeBytes,
      totalChunks,
      ...(lockedTabId !== undefined ? { expectedTabId: lockedTabId } : {}),
      ...(cid ? { expectedConversationId: cid } : {}),
      ...(params.requireNewConversation ? { requireNewConversation: true } : {}),
      ...(fids?.length ? { forbiddenConversationIds: [...fids] } : {})
    }
    let handle: Awaited<ReturnType<typeof open>>
    try {
      handle = await this.openFile(file.filePath, 'r')
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return failUpload('attachment_unreadable', `Cannot open attachment: ${msg}`)
    }
    const inflight = new Set<Promise<void>>()
    const chunkFailure: { error: Error | null } = { error: null }
    let readError: Error | null = null

    try {
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
        while (inflight.size >= this.maxInflight) {
          await Promise.race(inflight)
        }
        if (chunkFailure.error || readError) {
          break
        }
        const offset = chunkIndex * this.chunkBytes
        const length = Math.min(this.chunkBytes, file.sizeBytes - offset)
        const buffer = Buffer.allocUnsafe(length)
        let bytesRead = 0
        try {
          ;({ bytesRead } = await handle.read(buffer, 0, length, offset))
        } catch (error) {
          readError = error instanceof Error ? error : new Error(String(error))
          break
        }
        if (bytesRead !== length) {
          readError = new Error(`Unexpected EOF reading ${file.fileName} at chunk ${chunkIndex}`)
          break
        }
        const sendChunk = params.transport
          .sendRequest(
            'UPLOAD_CHUNK',
            { ...meta, chunkIndex, dataBase64: buffer.toString('base64') },
            params.timeoutMs
          )
          .then((ack) => {
            const ackError = getAckError(ack)
            if (ackError) {
              throw new Error(ackError)
            }
            if (lockedTabId === undefined && typeof ack.payload.tabId === 'number') {
              lockedTabId = ack.payload.tabId
              meta.expectedTabId = lockedTabId
            }
          })
          .catch((error: unknown) => {
            if (!chunkFailure.error) {
              chunkFailure.error = error instanceof Error ? error : new Error(String(error))
            }
          })
        // Wait for chunk 0 to bind a tab before fanning out concurrent chunks.
        if (chunkIndex === 0 && lockedTabId === undefined) {
          await sendChunk
          if (chunkFailure.error) {
            break
          }
          continue
        }
        const task = sendChunk.finally(() => {
          inflight.delete(task)
        })
        inflight.add(task)
      }
    } finally {
      await Promise.allSettled(inflight)
      await handle.close().catch(() => undefined)
    }

    if (readError) {
      return failUpload('attachment_unreadable', readError.message)
    }
    if (chunkFailure.error) {
      return failUpload('attachment_upload_failed', chunkFailure.error.message)
    }
    try {
      const commitRes = await params.transport.sendRequest('UPLOAD_COMMIT', meta, params.timeoutMs)
      const commitError = getAckError(commitRes)
      if (commitError) {
        return failUpload('attachment_upload_failed', commitError)
      }
      const rawTab = commitRes.payload.tabId
      const tabId = typeof rawTab === 'number' ? rawTab : lockedTabId
      const { fileName, sizeBytes, mimeType } = file
      const record: UploadedAttachmentRecord = { uploadId, fileName, sizeBytes, mimeType }
      return { ok: true, record, ...(tabId !== undefined ? { tabId } : {}) }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return failUpload('attachment_upload_failed', msg)
    }
  }
}
