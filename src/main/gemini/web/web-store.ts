import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteFile, enqueuePathWrite, isErrnoCode } from '../../storage/coco-async-file-io'
import { isGeminiWebErrorCode, type GeminiWebErrorCode } from './web-errors'
import { isPlainRecord } from './ws-protocol'

export const GEMINI_WEB_CONSENT_VERSION = 'web-v1'
export const GEMINI_WEB_COOLDOWN_MS = 2_000
export const DEFAULT_SINGLE_FLIGHT_LOCK_TTL_MS = 120_000

export type GeminiWebWalStage = 'prepared' | 'dispatched' | 'confirmed'
export type GeminiWebConsentState = {
  accepted: boolean
  version: string
  acceptedAt?: number
  revokedAt?: number
}
export type GeminiWebWalEntry = {
  requestId: string
  sessionId: string
  textDigest: string
  stage: GeminiWebWalStage
  createdAt: number
  updatedAt: number
}
export type GeminiWebUnknownSendEntry = {
  requestId: string
  textDigest: string
  detectedAt: number
  reason: string
}
export type GeminiWebCircuitState = {
  tripped: boolean
  reasonCode?: GeminiWebErrorCode
  message?: string
  trippedAt?: number
}
export type GeminiWebSessionBinding = {
  webUrl?: string
  conversationId?: string
  title?: string
  boundAt: number
}
export type GeminiWebPersistedState = {
  schemaVersion: 1
  consent: GeminiWebConsentState
  lastSendAt: number | null
  activeWal: GeminiWebWalEntry | null
  unknownSendSessions: Record<string, GeminiWebUnknownSendEntry>
  circuit: GeminiWebCircuitState
  sessions: Record<string, GeminiWebSessionBinding>
}
export type GeminiWebStateStoreOptions = {
  userDataDir: string
  now?: () => number
  lockTtlMs?: number
}

const optStr = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const optNum = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined
const isWalStage = (v: unknown): v is GeminiWebWalStage =>
  v === 'prepared' || v === 'dispatched' || v === 'confirmed'
const defaultState = (): GeminiWebPersistedState => ({
  schemaVersion: 1,
  consent: { accepted: false, version: GEMINI_WEB_CONSENT_VERSION },
  lastSendAt: null,
  activeWal: null,
  unknownSendSessions: {},
  circuit: { tripped: false },
  sessions: {}
})

async function readJsonFile(filePath: string): Promise<unknown> {
  try {
    const parsed: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    return parsed
  } catch {
    return null
  }
}

function normalizeState(raw: unknown): GeminiWebPersistedState {
  const s = defaultState()
  if (!isPlainRecord(raw)) {
    return s
  }
  const c = raw.consent
  if (isPlainRecord(c)) {
    s.consent = {
      accepted: c.accepted === true,
      version: optStr(c.version) ?? '',
      acceptedAt: optNum(c.acceptedAt),
      revokedAt: optNum(c.revokedAt)
    }
  }
  s.lastSendAt = optNum(raw.lastSendAt) ?? null
  const w = raw.activeWal
  if (
    isPlainRecord(w) &&
    typeof w.requestId === 'string' &&
    typeof w.sessionId === 'string' &&
    typeof w.textDigest === 'string' &&
    isWalStage(w.stage)
  ) {
    s.activeWal = {
      requestId: w.requestId,
      sessionId: w.sessionId,
      textDigest: w.textDigest,
      stage: w.stage,
      createdAt: optNum(w.createdAt) ?? 0,
      updatedAt: optNum(w.updatedAt) ?? 0
    }
  }
  if (isPlainRecord(raw.unknownSendSessions)) {
    for (const [sid, v] of Object.entries(raw.unknownSendSessions)) {
      if (isPlainRecord(v) && typeof v.requestId === 'string') {
        s.unknownSendSessions[sid] = {
          requestId: v.requestId,
          textDigest: optStr(v.textDigest) ?? '',
          detectedAt: optNum(v.detectedAt) ?? 0,
          reason: optStr(v.reason) ?? 'unknown'
        }
      }
    }
  }
  const ci = raw.circuit
  if (isPlainRecord(ci)) {
    s.circuit = {
      tripped: ci.tripped === true,
      reasonCode: isGeminiWebErrorCode(ci.reasonCode) ? ci.reasonCode : undefined,
      message: optStr(ci.message),
      trippedAt: optNum(ci.trippedAt)
    }
  }
  if (isPlainRecord(raw.sessions)) {
    for (const [sid, v] of Object.entries(raw.sessions)) {
      const boundAt = isPlainRecord(v) ? optNum(v.boundAt) : undefined
      if (isPlainRecord(v) && boundAt !== undefined) {
        s.sessions[sid] = {
          webUrl: optStr(v.webUrl),
          conversationId: optStr(v.conversationId),
          title: optStr(v.title),
          boundAt
        }
      }
    }
  }
  return s
}

export class GeminiWebStateStore {
  readonly statePath: string
  readonly lockDir: string
  private readonly now: () => number
  private readonly lockTtlMs: number
  private state: GeminiWebPersistedState = defaultState()
  private loaded = false

  constructor(options: GeminiWebStateStoreOptions) {
    const baseDir = join(options.userDataDir, 'gemini-web')
    this.statePath = join(baseDir, 'state.json')
    this.lockDir = join(baseDir, 'single-flight.lock')
    this.now = options.now ?? (() => Date.now())
    this.lockTtlMs = options.lockTtlMs ?? DEFAULT_SINGLE_FLIGHT_LOCK_TTL_MS
  }

  async load(): Promise<GeminiWebPersistedState> {
    if (this.loaded) {
      return this.getSnapshot()
    }
    this.state = normalizeState(await readJsonFile(this.statePath))
    this.loaded = true
    // Unfinished dispatched WAL freezes session on startup to prevent duplicate sends.
    const wal = this.state.activeWal
    if (wal) {
      if (wal.stage === 'dispatched') {
        this.state.unknownSendSessions[wal.sessionId] = {
          requestId: wal.requestId,
          textDigest: wal.textDigest,
          detectedAt: this.now(),
          reason: 'recovered_dispatched_wal'
        }
      }
      this.state.activeWal = null
      await this.persist()
    }
    return this.getSnapshot()
  }

  getSnapshot = (): GeminiWebPersistedState => structuredClone(this.state)
  hasValidConsent = (): boolean =>
    this.state.consent.accepted && this.state.consent.version === GEMINI_WEB_CONSENT_VERSION
  getCooldownRemainingMs = (nowMs = this.now()): number =>
    this.state.lastSendAt === null
      ? 0
      : Math.max(0, GEMINI_WEB_COOLDOWN_MS - (nowMs - this.state.lastSendAt))
  isUnknownSendSession = (sid: string): boolean =>
    Object.hasOwn(this.state.unknownSendSessions, sid)
  acceptConsent = (nowMs = this.now()) => this.setConsent(true, nowMs)
  revokeConsent = (nowMs = this.now()) => this.setConsent(false, nowMs)
  recordSendTimestamp = (nowMs = this.now()) =>
    this.mutate(() => {
      this.state.lastSendAt = nowMs
    })
  clearWal = () =>
    this.mutate(() => {
      this.state.activeWal = null
    })
  clearUnknownSend = (sid: string) =>
    this.mutate(() => {
      delete this.state.unknownSendSessions[sid]
    })
  resetCircuit = () => this.mutate(() => (this.state.circuit = { tripped: false }))
  beginWal = (p: { requestId: string; sessionId: string; textDigest: string; nowMs?: number }) =>
    this.mutate(() => {
      const ts = p.nowMs ?? this.now()
      this.state.activeWal = { ...p, stage: 'prepared', createdAt: ts, updatedAt: ts }
      return { ...this.state.activeWal }
    })
  advanceWal = (stage: 'dispatched' | 'confirmed', nowMs = this.now()) =>
    this.mutate(() => {
      if (this.state.activeWal) {
        this.state.activeWal = { ...this.state.activeWal, stage, updatedAt: nowMs }
      }
    })
  markUnknownSend = (p: {
    sessionId: string
    requestId: string
    textDigest: string
    reason: string
    nowMs?: number
  }) =>
    this.mutate(() => {
      this.state.unknownSendSessions[p.sessionId] = {
        requestId: p.requestId,
        textDigest: p.textDigest,
        detectedAt: p.nowMs ?? this.now(),
        reason: p.reason
      }
      this.state.activeWal = null
    })
  tripCircuit = (reasonCode: GeminiWebErrorCode, message: string, nowMs = this.now()) =>
    this.mutate(
      () => (this.state.circuit = { tripped: true, reasonCode, message, trippedAt: nowMs })
    )
  bindSession = (sid: string, b: Omit<GeminiWebSessionBinding, 'boundAt'> & { boundAt?: number }) =>
    this.mutate(() => {
      this.state.sessions[sid] = { ...b, boundAt: b.boundAt ?? this.now() }
    })

  async acquireSingleFlightLock(ownerId: string, nowMs = this.now()): Promise<boolean> {
    await mkdir(join(this.lockDir, '..'), { recursive: true })
    for (let i = 0; i < 2; i += 1) {
      try {
        await mkdir(this.lockDir)
        const meta = JSON.stringify({ ownerId, pid: process.pid, acquiredAt: nowMs })
        await writeFile(join(this.lockDir, 'owner.json'), meta, 'utf8')
        return true
      } catch (err) {
        if (!isErrnoCode(err, 'EEXIST')) {
          throw err
        }
        if (i === 0 && (await this.isLockStale(nowMs))) {
          await rm(this.lockDir, { recursive: true, force: true }).catch(() => undefined)
          continue
        }
        return false
      }
    }
    return false
  }

  async releaseSingleFlightLock(ownerId: string): Promise<void> {
    const parsed = await readJsonFile(join(this.lockDir, 'owner.json'))
    if (isPlainRecord(parsed) && parsed.ownerId !== ownerId) {
      return
    }
    await rm(this.lockDir, { recursive: true, force: true }).catch(() => undefined)
  }

  private setConsent(accepted: boolean, nowMs: number): Promise<GeminiWebPersistedState> {
    return this.mutate(() => {
      this.state.consent = accepted
        ? { accepted: true, version: GEMINI_WEB_CONSENT_VERSION, acceptedAt: nowMs }
        : { accepted: false, version: GEMINI_WEB_CONSENT_VERSION, revokedAt: nowMs }
      return this.getSnapshot()
    })
  }

  private async isLockStale(nowMs: number): Promise<boolean> {
    const parsed = await readJsonFile(join(this.lockDir, 'owner.json'))
    if (isPlainRecord(parsed) && typeof parsed.acquiredAt === 'number') {
      return nowMs - parsed.acquiredAt > this.lockTtlMs
    }
    try {
      return nowMs - (await stat(this.lockDir)).mtimeMs > this.lockTtlMs
    } catch {
      return false
    }
  }

  private async mutate<T>(fn: () => T): Promise<T> {
    await this.load()
    const result = fn()
    await this.persist()
    return result
  }

  private persist(): Promise<void> {
    const payload = JSON.stringify(this.state, null, 2)
    return enqueuePathWrite(this.statePath, () => atomicWriteFile(this.statePath, payload))
  }
}
