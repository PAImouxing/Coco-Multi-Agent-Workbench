import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { GeminiWebAttachmentStore } from './attachment-store'

export type GeminiImageReader = Pick<GeminiWebAttachmentStore, 'readGeneratedImage'>

export const GEMINI_IMAGE_SCHEME = 'coco-gemini-image'
export const GEMINI_IMAGE_PREFIX = `${GEMINI_IMAGE_SCHEME}://img/`

const GENERATED_IMAGE_ID_RE = /^[0-9a-f]{64}\.(png|jpg|webp|gif)$/

export const GEMINI_IMAGE_CUSTOM_SCHEME: Electron.CustomScheme = {
  scheme: GEMINI_IMAGE_SCHEME,
  privileges: { standard: true, secure: true }
}

/** Extracts a strictly validated generated-image ID, rejecting traversal, query, or foreign hosts. */
export function extractGeminiImageId(requestUrl: string): string | null {
  if (!requestUrl.startsWith(GEMINI_IMAGE_PREFIX)) {
    return null
  }
  const candidate = requestUrl.slice(GEMINI_IMAGE_PREFIX.length)
  return GENERATED_IMAGE_ID_RE.test(candidate) ? candidate : null
}

export async function handleGeminiImageRequest(
  request: Request,
  reader: GeminiImageReader
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405 })
  }
  const imageId = extractGeminiImageId(request.url)
  if (!imageId) {
    return new Response(null, { status: 404 })
  }
  const image = await reader.readGeneratedImage(imageId).catch(() => null)
  if (!image) {
    return new Response(null, { status: 404 })
  }
  return new Response(request.method === 'HEAD' ? null : new Uint8Array(image.data), {
    status: 200,
    headers: {
      'Content-Type': image.mimeType,
      'Content-Length': String(image.data.byteLength),
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff'
    }
  })
}

let registeredReader: GeminiImageReader | null = null
let fallbackReader: GeminiImageReader | null = null
let fallbackUserDataDir: string | null = null

export function registerGeminiImageReader(reader: GeminiImageReader): void {
  registeredReader = reader
}

export function resetGeminiImageReader(): void {
  registeredReader = null
  fallbackReader = null
  fallbackUserDataDir = null
}

async function resolveGeminiImageReader(): Promise<GeminiImageReader | null> {
  if (registeredReader) {
    return registeredReader
  }
  let userDataDir: string
  try {
    userDataDir = getAppEnvironment().getPath('userData')
  } catch {
    return null
  }
  if (!userDataDir) {
    return null
  }
  if (!fallbackReader || fallbackUserDataDir !== userDataDir) {
    // Dynamic import keeps protocol scheme registration free of eager attachment-store dependencies.
    const { GeminiWebAttachmentStore } = await import('./attachment-store')
    fallbackReader = new GeminiWebAttachmentStore({ userDataDir })
    fallbackUserDataDir = userDataDir
  }
  return fallbackReader
}

export async function handleRegisteredGeminiImageRequest(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405 })
  }
  if (!extractGeminiImageId(request.url)) {
    return new Response(null, { status: 404 })
  }
  const reader = await resolveGeminiImageReader()
  if (!reader) {
    return new Response(null, { status: 404 })
  }
  return handleGeminiImageRequest(request, reader)
}
