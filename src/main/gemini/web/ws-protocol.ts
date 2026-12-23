import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { RawData } from 'ws'

const EXTENSION_ORIGIN_RE = /^chrome-extension:\/\/[a-z0-9_-]+\/?$/i

export type GeminiWebEnvelope<TPayload = Record<string, unknown>> = {
  requestId: string
  sessionId: string
  seq: number
  type: string
  payload: TPayload
}

export type GeminiWebWsServerOptions = {
  host?: string
  idleTtlMs?: number
  heartbeatIntervalMs?: number
  onIdleTimeout?: () => void
  onEvent?: (envelope: GeminiWebEnvelope) => void
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeExtensionOrigin(raw: string): string | null {
  const trimmed = raw.trim()
  return EXTENSION_ORIGIN_RE.test(trimmed) ? trimmed.replace(/\/+$/, '').toLowerCase() : null
}

export function safeTokenEqual(provided: string, expected: string | null): boolean {
  if (!expected || provided.length === 0) {
    return false
  }
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

export const generateToken256 = (): string => randomBytes(32).toString('hex')

export function parseWsEnvelope(raw: RawData): GeminiWebEnvelope | null {
  try {
    const text =
      typeof raw === 'string' ? raw : Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw)
    const parsed: unknown = JSON.parse(text)
    if (!isPlainRecord(parsed) || typeof parsed.type !== 'string') {
      return null
    }
    return {
      requestId: typeof parsed.requestId === 'string' ? parsed.requestId : '',
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : '',
      seq: typeof parsed.seq === 'number' ? parsed.seq : 0,
      type: parsed.type,
      payload: isPlainRecord(parsed.payload) ? parsed.payload : {}
    }
  } catch {
    return null
  }
}
