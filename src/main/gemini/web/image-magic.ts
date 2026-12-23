const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const

export const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json'
}

export type DetectedImageMagic = {
  ext: 'png' | 'jpg' | 'webp' | 'gif'
  mimeType: string
}

function matchesBytes(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  if (bytes.byteLength < offset + expected.length) {
    return false
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (bytes[offset + index] !== expected[index]) {
      return false
    }
  }
  return true
}

/** Identifies supported raster image formats strictly by binary header to block SVG/HTML spoofing. */
export function detectImageMagic(bytes: Uint8Array): DetectedImageMagic | null {
  if (matchesBytes(bytes, 0, PNG_MAGIC)) {
    return { ext: 'png', mimeType: 'image/png' }
  }
  if (matchesBytes(bytes, 0, [0xff, 0xd8, 0xff])) {
    return { ext: 'jpg', mimeType: 'image/jpeg' }
  }
  if (
    matchesBytes(bytes, 0, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    matchesBytes(bytes, 0, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return { ext: 'gif', mimeType: 'image/gif' }
  }
  if (
    matchesBytes(bytes, 0, [0x52, 0x49, 0x46, 0x46]) &&
    matchesBytes(bytes, 8, [0x57, 0x45, 0x42, 0x50])
  ) {
    return { ext: 'webp', mimeType: 'image/webp' }
  }
  return null
}
