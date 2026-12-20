import { randomBytes } from 'node:crypto'
import { link, mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  type GeminiDesktopCircuitReason,
  type GeminiDesktopCircuitState,
  type GeminiDesktopConsentState,
  type GeminiDesktopSessionAnchor
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'

export const ONE_HOUR_MS = 60 * 60 * 1000
export const ONE_DAY_MS = 24 * ONE_HOUR_MS

export type GeminiDesktopWalStatus = 'invoking' | 'streaming' | 'unknown_send_result'

export type GeminiDesktopWalEntry = {
  requestId: string
  sessionId: string
  /** SHA-256 digest of message text only; plaintext message bodies are never written to disk. */
  textDigest: string
  processInstanceId: string
  baselineFingerprint: string
  startedAt: number
  status: GeminiDesktopWalStatus
}

export type PersistedGeminiDesktopBridgeState = {
  schemaVersion: 1
  consent: GeminiDesktopConsentState
  sendTimestamps: number[]
  circuit: GeminiDesktopCircuitState
  activeWal: GeminiDesktopWalEntry | null
  unknownSendSessionIds: string[]
  sessionAnchors: Record<string, GeminiDesktopSessionAnchor>
  frozenSessions: Record<string, string>
}

export function createDefaultBridgeState(): PersistedGeminiDesktopBridgeState {
  return {
    schemaVersion: 1,
    consent: { accepted: false, version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION },
    sendTimestamps: [],
    circuit: { tripped: false },
    activeWal: null,
    unknownSendSessionIds: [],
    sessionAnchors: {},
    frozenSessions: {}
  }
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const VALID_CIRCUIT_REASONS: ReadonlySet<GeminiDesktopCircuitReason> = new Set([
  'captcha',
  'auth_wall',
  'rate_limited',
  'confirm_card',
  'minimized',
  'desktop_not_isolated',
  'ui_changed',
  'multiple_windows',
  'signature_invalid',
  'binary_unverified',
  'unknown_send_result'
])

function parseCircuitReason(value: unknown): GeminiDesktopCircuitReason | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  for (const reason of VALID_CIRCUIT_REASONS) {
    if (reason === value) {
      return reason
    }
  }
  return undefined
}

export function sanitizeBridgeConsent(raw: unknown): GeminiDesktopConsentState {
  if (!isPlainRecord(raw)) {
    return { accepted: false, version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION }
  }
  const version = typeof raw.version === 'string' ? raw.version.trim() : ''
  const revokedAt =
    typeof raw.revokedAt === 'number' && Number.isFinite(raw.revokedAt) && raw.revokedAt > 0
      ? raw.revokedAt
      : undefined
  // Strict version match: missing or outdated version never silently carries over consent.
  if (raw.accepted !== true || version !== GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION) {
    return {
      accepted: false,
      version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
      ...(revokedAt ? { revokedAt } : {})
    }
  }
  const acceptedAt =
    typeof raw.acceptedAt === 'number' && Number.isFinite(raw.acceptedAt) && raw.acceptedAt > 0
      ? raw.acceptedAt
      : undefined
  return {
    accepted: true,
    version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
    ...(acceptedAt ? { acceptedAt } : {})
  }
}

export function sanitizeBridgeCircuit(raw: unknown): GeminiDesktopCircuitState {
  if (!isPlainRecord(raw) || raw.tripped !== true) {
    return { tripped: false }
  }
  const reasonCode = parseCircuitReason(raw.reasonCode)
  return {
    tripped: true,
    ...(reasonCode ? { reasonCode } : {}),
    ...(typeof raw.message === 'string' ? { message: raw.message } : {}),
    ...(typeof raw.trippedAt === 'number' && Number.isFinite(raw.trippedAt)
      ? { trippedAt: raw.trippedAt }
      : {})
  }
}

export function sanitizeBridgeWal(raw: unknown): GeminiDesktopWalEntry | null {
  if (!isPlainRecord(raw)) {
    return null
  }
  if (
    typeof raw.requestId !== 'string' ||
    typeof raw.sessionId !== 'string' ||
    typeof raw.textDigest !== 'string' ||
    typeof raw.processInstanceId !== 'string' ||
    typeof raw.baselineFingerprint !== 'string' ||
    typeof raw.startedAt !== 'number' ||
    !Number.isFinite(raw.startedAt)
  ) {
    return null
  }
  const status =
    raw.status === 'invoking' || raw.status === 'streaming' || raw.status === 'unknown_send_result'
      ? raw.status
      : null
  if (!status) {
    return null
  }
  return {
    requestId: raw.requestId,
    sessionId: raw.sessionId,
    textDigest: raw.textDigest,
    processInstanceId: raw.processInstanceId,
    baselineFingerprint: raw.baselineFingerprint,
    startedAt: raw.startedAt,
    status
  }
}

export function sanitizeSessionAnchors(raw: unknown): Record<string, GeminiDesktopSessionAnchor> {
  if (!isPlainRecord(raw)) {
    return {}
  }
  const out: Record<string, GeminiDesktopSessionAnchor> = {}
  for (const [sessionId, value] of Object.entries(raw)) {
    if (
      sessionId &&
      isPlainRecord(value) &&
      typeof value.processInstanceId === 'string' &&
      value.processInstanceId.length > 0 &&
      typeof value.transcriptFingerprint === 'string' &&
      value.transcriptFingerprint.length > 0 &&
      typeof value.boundAt === 'number' &&
      Number.isFinite(value.boundAt)
    ) {
      out[sessionId] = {
        processInstanceId: value.processInstanceId,
        transcriptFingerprint: value.transcriptFingerprint,
        boundAt: value.boundAt
      }
    }
  }
  return out
}

export function sanitizeFrozenSessions(raw: unknown): Record<string, string> {
  if (!isPlainRecord(raw)) {
    return {}
  }
  const out: Record<string, string> = {}
  for (const [sessionId, reason] of Object.entries(raw)) {
    if (sessionId && typeof reason === 'string' && reason.trim().length > 0) {
      out[sessionId] = reason
    }
  }
  return out
}

export function pruneBridgeTimestamps(timestamps: readonly number[], now: number): number[] {
  const cutoff = now - ONE_DAY_MS
  return timestamps
    .filter(
      (ts) => typeof ts === 'number' && Number.isFinite(ts) && ts > cutoff && ts <= now + 60_000
    )
    .sort((a, b) => a - b)
}

export function defaultIsPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false
  }
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return isPlainRecord(error) && error.code === 'EPERM'
  }
}

export async function acquireBridgeLockFile(params: {
  lockPath: string
  processId: number
  now: number
  isPidAlive: (pid: number) => boolean
}): Promise<boolean> {
  const { lockPath, processId, now, isPidAlive } = params
  await mkdir(dirname(lockPath), { recursive: true })
  // Write payload to a private staging file first, then atomically hard-link into lockPath
  // so no concurrent process can ever observe a half-written empty lock file.
  const tryCreateAtomicAt = async (targetPath: string): Promise<boolean> => {
    const tmpPath = `${targetPath}.${processId}.${randomBytes(6).toString('hex')}.tmp`
    try {
      await writeFile(tmpPath, JSON.stringify({ pid: processId, acquiredAt: now }), 'utf8')
      await link(tmpPath, targetPath)
      return true
    } catch {
      return false
    } finally {
      await unlink(tmpPath).catch(() => undefined)
    }
  }

  if (await tryCreateAtomicAt(lockPath)) {
    return true
  }

  const isLockReclaimable = async (): Promise<boolean> => {
    try {
      const raw: unknown = JSON.parse(await readFile(lockPath, 'utf8'))
      const holderPid = isPlainRecord(raw) && typeof raw.pid === 'number' ? raw.pid : 0
      const acquiredAt =
        isPlainRecord(raw) && typeof raw.acquiredAt === 'number' ? raw.acquiredAt : 0
      const staleByAge = acquiredAt > 0 && now - acquiredAt > 5 * 60 * 1000
      const staleByDeadPid = holderPid > 0 && holderPid !== processId && !isPidAlive(holderPid)
      return staleByAge || staleByDeadPid
    } catch {
      try {
        const info = await stat(lockPath)
        return now - info.mtimeMs > 5_000
      } catch {
        return true
      }
    }
  }

  if (!(await isLockReclaimable())) {
    return false
  }

  // Serialize stale-lock reclamation with an atomic sidecar lock and re-verify lockPath before unlinking,
  // so two concurrent reclaimers can never delete each other's freshly acquired lock.
  const reclaimLockPath = `${lockPath}.reclaim`
  if (!(await tryCreateAtomicAt(reclaimLockPath))) {
    try {
      const info = await stat(reclaimLockPath)
      if (now - info.mtimeMs > 15_000) {
        await unlink(reclaimLockPath).catch(() => undefined)
      }
    } catch {
      // Already released by winner.
    }
    return false
  }

  try {
    if (await isLockReclaimable()) {
      await unlink(lockPath).catch(() => undefined)
      return await tryCreateAtomicAt(lockPath)
    }
    return false
  } finally {
    await unlink(reclaimLockPath).catch(() => undefined)
  }
}

export async function isCrossProcessLockHeldByOtherAliveProcess(params: {
  lockPath: string
  processId: number
  now: number
  isPidAlive: (pid: number) => boolean
}): Promise<boolean> {
  try {
    const raw: unknown = JSON.parse(await readFile(params.lockPath, 'utf8'))
    const holderPid = isPlainRecord(raw) && typeof raw.pid === 'number' ? raw.pid : 0
    const acquiredAt = isPlainRecord(raw) && typeof raw.acquiredAt === 'number' ? raw.acquiredAt : 0
    if (holderPid <= 0 || holderPid === params.processId) {
      return false
    }
    if (acquiredAt > 0 && params.now - acquiredAt > 5 * 60 * 1000) {
      return false
    }
    return params.isPidAlive(holderPid)
  } catch {
    return false
  }
}

export async function releaseBridgeLockFile(lockPath: string, processId: number): Promise<void> {
  try {
    const raw: unknown = JSON.parse(await readFile(lockPath, 'utf8'))
    if (isPlainRecord(raw) && raw.pid === processId) {
      await unlink(lockPath)
    }
  } catch {
    // Lock already released or absent.
  }
}
