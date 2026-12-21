import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type {
  GeminiDesktopBridgeEvent,
  GeminiDesktopCircuitReason,
  GeminiDesktopControlsSnapshot,
  GeminiDesktopHealthReport,
  GeminiDesktopSessionAnchor,
  GeminiDesktopUiMode
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import { applyStoppedResultToRun } from './coco-gemini-bridge-preconditions'
import { FALLBACK_BRIDGE_QUOTA } from './coco-gemini-bridge-quota'
import type { SendFailFn } from './coco-gemini-bridge-send-tx'

export type ActiveBridgeRun = {
  requestId: string
  sessionId: string
  phase: 'preparing' | 'invoking' | 'streaming'
  abortController: AbortController
  discarded: boolean
  stopRequested: boolean
  consentRevoked?: boolean
  localStopFrozenReason?: string
  expectedInstanceId?: string
  baselineFingerprint?: string
  expectedPrompt?: string
  baselineTail?: string
  stoppedAnchor?: GeminiDesktopSessionAnchor
  stoppedReplyText?: string
}

export type BridgeSendMessageInput = {
  sessionId: string
  text: string
  gestureToken: string
  windowVisible: boolean
  senderId?: number
  expectedAnchor?: GeminiDesktopSessionAnchor | null
  expectedUiMode?: GeminiDesktopUiMode
}

export function mergeControlsIntoHealth(
  lastHealth: GeminiDesktopHealthReport | null,
  controls: GeminiDesktopControlsSnapshot,
  now: number
): GeminiDesktopHealthReport | null {
  if (!lastHealth) {
    return null
  }
  return {
    ...lastHealth,
    checkedAt: Math.max(lastHealth.checkedAt + 1, now),
    ...(controls.currentModel ? { detectedModel: controls.currentModel } : {}),
    ...(controls.pageView
      ? { pageView: controls.pageView }
      : controls.uiMode
        ? { pageView: controls.uiMode }
        : {}),
    deepResearchEnabled: controls.deepResearchEnabled
  }
}
import type { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type { BridgeStopResult, GeminiDesktopBridgeTransport } from './coco-gemini-bridge-transport'
import {
  createDefaultBridgeState,
  isCrossProcessLockHeldByOtherAliveProcess,
  isPlainRecord,
  pruneBridgeTimestamps,
  sanitizeBridgeCircuit,
  sanitizeBridgeConsent,
  sanitizeBridgeWal,
  sanitizeFrozenSessions,
  sanitizeSessionAnchors,
  type PersistedGeminiDesktopBridgeState
} from './coco-gemini-bridge-state-schema'

export async function readBridgeStateFile(
  statePath: string,
  now: number
): Promise<PersistedGeminiDesktopBridgeState> {
  try {
    const rawParsed: unknown = JSON.parse(await readFile(statePath, 'utf8'))
    const raw = isPlainRecord(rawParsed) ? rawParsed : {}
    const timestamps = Array.isArray(raw.sendTimestamps)
      ? pruneBridgeTimestamps(
          raw.sendTimestamps.filter((item): item is number => typeof item === 'number'),
          now
        )
      : []
    const unknownIds = Array.isArray(raw.unknownSendSessionIds)
      ? [
          ...new Set(
            raw.unknownSendSessionIds.filter(
              (item): item is string => typeof item === 'string' && item.length > 0
            )
          )
        ]
      : []
    return {
      schemaVersion: 1,
      consent: sanitizeBridgeConsent(raw.consent),
      sendTimestamps: timestamps,
      circuit: sanitizeBridgeCircuit(raw.circuit),
      activeWal: sanitizeBridgeWal(raw.activeWal),
      unknownSendSessionIds: unknownIds,
      sessionAnchors: sanitizeSessionAnchors(raw.sessionAnchors),
      frozenSessions: sanitizeFrozenSessions(raw.frozenSessions)
    }
  } catch {
    return createDefaultBridgeState()
  }
}

export async function writeBridgeStateFileAtomic(
  statePath: string,
  processId: number,
  state: PersistedGeminiDesktopBridgeState
): Promise<void> {
  await mkdir(dirname(statePath), { recursive: true })
  const tmpPath = `${statePath}.${processId}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  await rename(tmpPath, statePath)
}

export type GeminiDesktopBridgeEngineOptions = {
  userDataDir: string
  platform?: NodeJS.Platform
  transport?: GeminiDesktopBridgeTransport
  store?: GeminiDesktopBridgeStore
  now?: () => number
  pollIntervalMs?: number
  maxWaitMs?: number
  onEvent?: (event: GeminiDesktopBridgeEvent) => void
}

export function waitAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || ms <= 0) {
    return Promise.resolve()
  }
  return new Promise<void>((resolvePromise) => {
    const onAbort = (): void => {
      clearTimeout(timer)
      resolvePromise()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolvePromise()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export async function markUnknownSafe(
  store: GeminiDesktopBridgeStore,
  run: ActiveBridgeRun,
  msg: string,
  now: number,
  reason: GeminiDesktopCircuitReason = 'unknown_send_result'
): Promise<void> {
  try {
    await store.markUnknownSendResult(run.requestId, run.sessionId, msg, now, reason)
  } catch {
    store.setMemoryEmergencyLock(reason, msg, run.sessionId, now)
  }
}

export function createBridgeSendFailFn(params: {
  store: GeminiDesktopBridgeStore
  now: () => number
  isInFlight: () => boolean
  getActiveRequestId: () => string | undefined
}): SendFailFn {
  return async (code, message, extra) => ({
    ok: false,
    code,
    message,
    preserveDraft: extra?.preserveDraft ?? true,
    ...(extra?.sessionFrozen ? { sessionFrozen: true } : {}),
    ...(extra?.unknownSendResult ? { unknownSendResult: true } : {}),
    quota: await params.store
      .getQuotaSnapshot(params.now(), params.isInFlight(), {
        activeRequestId: params.getActiveRequestId()
      })
      .catch(() => ({ ...FALLBACK_BRIDGE_QUOTA, inFlight: params.isInFlight() })),
    ...(extra?.health ? { health: extra.health } : {})
  })
}

const BRIDGE_CODE_TO_CIRCUIT_REASON: Readonly<Record<string, GeminiDesktopCircuitReason>> = {
  captcha: 'captcha',
  safety_captcha: 'captcha',
  auth_wall: 'auth_wall',
  safety_auth_wall: 'auth_wall',
  rate_limited: 'rate_limited',
  safety_rate_limited: 'rate_limited',
  confirm_card: 'confirm_card',
  confirm_card_blocked: 'confirm_card',
  safety_confirm_card: 'confirm_card',
  minimized: 'minimized',
  window_minimized: 'minimized',
  desktop_not_isolated: 'desktop_not_isolated',
  not_isolated_virtual_desktop: 'desktop_not_isolated',
  multiple_windows: 'multiple_windows',
  invalid_signature: 'signature_invalid',
  signature_invalid: 'signature_invalid',
  window_not_found: 'ui_changed',
  uia_root_unavailable: 'ui_changed',
  editor_not_found: 'ui_changed',
  not_in_chat_mode: 'ui_changed',
  value_pattern_missing: 'ui_changed',
  invoke_pattern_missing: 'ui_changed',
  ui_changed: 'ui_changed'
}

/** Maps structured native bridge error codes from prepare/invoke phases to persisted circuit-breaker reasons. */
export function mapBridgeErrorCodeToCircuitReason(
  code: string | undefined
): GeminiDesktopCircuitReason | null {
  if (!code) {
    return null
  }
  return BRIDGE_CODE_TO_CIRCUIT_REASON[code] ?? null
}

export async function recoverCrashedBridgeWalIfNeeded(params: {
  parsed: PersistedGeminiDesktopBridgeState
  activeRequestId?: string
  lockPath: string
  processId: number
  now: number
  isPidAlive: (pid: number) => boolean
}): Promise<boolean> {
  const { parsed, activeRequestId, lockPath, processId, now, isPidAlive } = params
  if (
    !parsed.activeWal ||
    (parsed.activeWal.status !== 'invoking' && parsed.activeWal.status !== 'streaming') ||
    parsed.activeWal.requestId === activeRequestId ||
    (await isCrossProcessLockHeldByOtherAliveProcess({ lockPath, processId, now, isPidAlive }))
  ) {
    return false
  }
  const sessionId = parsed.activeWal.sessionId
  if (!parsed.unknownSendSessionIds.includes(sessionId)) {
    parsed.unknownSendSessionIds.push(sessionId)
  }
  parsed.circuit = {
    tripped: true,
    reasonCode: 'unknown_send_result',
    message:
      '上次发送在确认完成前中断或应用重启，结果未知（已照计配额，为防重复发送绝不自动重试）。请先查看 Gemini 桌面端确认。',
    trippedAt: now
  }
  parsed.activeWal = null
  return true
}

export async function executeBridgeStopGeneration(params: {
  run: ActiveBridgeRun
  sessionId: string
  transport: GeminiDesktopBridgeTransport
  store: GeminiDesktopBridgeStore
  now: () => number
  isStillActiveRun: () => boolean
  emit: (event: GeminiDesktopBridgeEvent) => void
  emitStatusChanged: () => Promise<unknown>
}): Promise<{ ok: boolean; stopped: boolean }> {
  const { run, sessionId } = params
  const hasOwnershipBinding =
    Boolean(run.expectedInstanceId?.trim()) &&
    Boolean(run.baselineFingerprint?.trim()) &&
    Boolean(run.expectedPrompt?.trim())
  // Why: while preparing or lacking full ownership credentials, only cancel local waiting;
  // never invoke Desktop Stop lest another active Gemini chat gets interrupted.
  if (run.phase === 'preparing' || !hasOwnershipBinding) {
    run.discarded = true
    run.stopRequested = true
    if (params.isStillActiveRun()) {
      run.abortController.abort()
    }
    return { ok: true, stopped: true }
  }
  const result = await params.transport
    .stopGeneration({
      expectedProcessInstanceId: run.expectedInstanceId,
      ...(run.baselineFingerprint ? { baselineFingerprint: run.baselineFingerprint } : {}),
      expectedPrompt: run.expectedPrompt,
      ...(run.baselineTail ? { baselineTail: run.baselineTail } : {})
    })
    .catch((): BridgeStopResult => ({ ok: false, stopped: false }))
  if (result.session_switched || (!result.stopped && result.prompt_observed === false)) {
    const reason =
      '停止生成前检测到桌面 2 已切换对话或无法证明归属，为防误停其他对话已放弃点击停止，仅停止本地等待并冻结本会话为只读。'
    run.localStopFrozenReason = reason
    const ts = params.now()
    await params.store.freezeSession(sessionId, reason, ts, run.requestId).catch(() => undefined)
    await markUnknownSafe(params.store, run, reason, ts)
    params.emit({ type: 'session_frozen', sessionId, reason })
    if (params.isStillActiveRun()) {
      run.abortController.abort()
    }
    await params.emitStatusChanged().catch(() => undefined)
    return { ok: true, stopped: true }
  }
  if (!result.ok || !result.stopped) {
    return { ok: Boolean(result.ok), stopped: false }
  }
  applyStoppedResultToRun(run, result, params.now())
  run.stopRequested = true
  if (params.isStillActiveRun()) {
    run.abortController.abort()
  }
  return { ok: true, stopped: true }
}
