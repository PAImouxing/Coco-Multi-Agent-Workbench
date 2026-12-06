export type MarketplaceSkillFetchResult = {
  ok: boolean
  status: number
  text: string
}

const SKILL_FETCH_TIMEOUT_MS = 15_000
const MAX_REMOTE_SKILL_BYTES = 512 * 1024

async function readBoundedResponseText(response: Response): Promise<string> {
  const contentLength = Number(response.headers.get('content-length') ?? '0')
  if (Number.isFinite(contentLength) && contentLength > MAX_REMOTE_SKILL_BYTES) {
    throw new Error(`Skill 文件体积超出上限（${MAX_REMOTE_SKILL_BYTES} 字节）`)
  }
  const text = await response.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_REMOTE_SKILL_BYTES) {
    throw new Error(`Skill 文件体积超出上限（${MAX_REMOTE_SKILL_BYTES} 字节）`)
  }
  return text
}

export async function fetchRemoteSkillText(
  rawSkillUrl: string
): Promise<MarketplaceSkillFetchResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SKILL_FETCH_TIMEOUT_MS)
  try {
    try {
      const electron = await import('electron')
      if (electron.net && typeof electron.net.fetch === 'function') {
        const response = await electron.net.fetch(rawSkillUrl, {
          headers: { 'User-Agent': 'Coco-Marketplace/1.0' },
          signal: controller.signal
        })
        const text = response.ok ? await readBoundedResponseText(response) : ''
        return { ok: response.ok, status: response.status, text }
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('体积超出上限')) {
        throw error
      }
      // Fallback to global fetch in pure Node / Vitest environments.
    }
    const response = await fetch(rawSkillUrl, {
      headers: { 'User-Agent': 'Coco-Marketplace/1.0' },
      signal: controller.signal
    })
    const text = response.ok ? await readBoundedResponseText(response) : ''
    return { ok: response.ok, status: response.status, text }
  } finally {
    clearTimeout(timer)
  }
}
