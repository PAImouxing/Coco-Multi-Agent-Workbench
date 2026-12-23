import { extractWindowHelperFailure } from './web-engine-controls'
import type * as T from './web-engine-types'
import {
  isSafetyWallCode,
  mapGeminiWebError,
  type GeminiWebErrorCode,
  type GeminiWebMappedError
} from './web-errors'
import {
  dropWebHealthSnapshotCache,
  inspectWebHealthWithCache,
  invalidateWebHealthCache
} from './web-health-probe'
import type { GeminiWebStateStore } from './web-store'

const readStr = (record: Record<string, unknown>, key: string): string | undefined =>
  typeof record[key] === 'string' && record[key].trim().length > 0 ? record[key].trim() : undefined

async function sendRecoveryRequest(
  transport: T.GeminiWebEngineTransport,
  timeoutMs?: number
): Promise<
  { ok: true; payload: Record<string, unknown> } | { ok: false; error: GeminiWebMappedError }
> {
  if (!transport.isConnected()) {
    return { ok: false, error: mapGeminiWebError('ws_disconnected') }
  }
  try {
    return {
      ok: true,
      payload: (await transport.sendRequest('CHECK_RECOVERY', {}, timeoutMs)).payload
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const code: GeminiWebErrorCode = /timed?\s*out/i.test(message)
      ? 'ws_request_timeout'
      : 'ws_disconnected'
    return { ok: false, error: mapGeminiWebError(code, message) }
  }
}

async function hideWindowSafely(windowHelper: T.GeminiWebWindowControl | null): Promise<boolean> {
  if (!windowHelper) {
    return false
  }
  try {
    const res = await windowHelper.hide()
    return extractWindowHelperFailure(res) === null
  } catch {
    return false
  }
}

export async function verifyWebHealthAfterRecovery(
  params: T.VerifyWebHealthAfterRecoveryParams
): Promise<T.GeminiWebRecoveryResult> {
  const { transport, store, windowHelper, disconnect, now, timeoutMs, hideWindow } = params
  const expModel = params.expectedModel?.trim()
  // Drop only cached snapshots so stalled generation progress (genState) is not reset on recovery check.
  dropWebHealthSnapshotCache(transport)
  const h = await inspectWebHealthWithCache(transport, store, now, {
    timeoutMs,
    forceRefresh: true,
    expectedModel: expModel,
    expectedMode: params.expectedMode,
    expectedDeepResearch: params.expectedDeepResearch
  })
  if (!h.ok) {
    if (h.error.code === 'browser_rejected') {
      await disconnect().catch(() => undefined)
      return { ok: false, status: 'browser_rejected', disconnected: true, error: h.error }
    }
    return { ok: false, status: 'error', disconnected: !transport.isConnected(), error: h.error }
  }
  const blocked = (detail: string): T.GeminiWebRecoveryResult => ({
    ok: true,
    status: 'blocked',
    autoHidden: false,
    detail
  })
  if (!h.pageReady) {
    return blocked(h.mismatchReason ?? '页面尚未就绪')
  }
  const mismatch: ['mode_mismatch' | 'model_mismatch', string] | null =
    params.expectedMode !== undefined && (!h.modeAvailable || !h.modeMatched)
      ? ['mode_mismatch', `期望模式=${params.expectedMode}`]
      : expModel && (!h.modelAvailable || !h.modelMatched)
        ? ['model_mismatch', `期望模型=${expModel}`]
        : params.expectedDeepResearch !== undefined &&
            (!h.deepResearchAvailable || !h.deepResearchMatched)
          ? ['mode_mismatch', `期望 Deep Research=${String(params.expectedDeepResearch)}`]
          : null
  if (mismatch) {
    return {
      ok: false,
      status: 'error',
      disconnected: false,
      error: mapGeminiWebError(mismatch[0], h.mismatchReason ?? mismatch[1])
    }
  }
  // Never clear circuit breaker or auto-hide when recovery health is stalled or unverified.
  if (!h.verified) {
    return blocked(h.mismatchReason ?? '页面当前处于停滞或未就绪状态')
  }
  await store.resetCircuit()
  return {
    ok: true,
    status: 'ready',
    autoHidden: await hideWindow(windowHelper),
    ...(h.accountHint ? { accountHint: h.accountHint } : {})
  }
}

export async function checkWebPageRecovery(
  params: T.CheckWebRecoveryOptions & {
    transport: T.GeminiWebEngineTransport
    store: GeminiWebStateStore
    windowHelper: T.GeminiWebWindowControl | null
    disconnect: () => Promise<void>
    now: () => number
    timeoutMs: number
  }
): Promise<T.GeminiWebRecoveryResult> {
  const { transport, store, disconnect, now, timeoutMs } = params
  const req = await sendRecoveryRequest(transport, timeoutMs)
  if (!req.ok) {
    invalidateWebHealthCache(transport)
    return { ok: false, status: 'error', disconnected: !transport.isConnected(), error: req.error }
  }
  const { payload } = req
  if (payload.status === 'browser_rejected') {
    invalidateWebHealthCache(transport)
    const mapped = mapGeminiWebError('browser_rejected', payload.detail ?? payload.message)
    await store.tripCircuit('browser_rejected', mapped.message, now())
    // Stop connection immediately on managed-browser rejection; never attempt bypass.
    await disconnect().catch(() => undefined)
    return { ok: false, status: 'browser_rejected', disconnected: true, error: mapped }
  }
  if (payload.status === 'ready') {
    const verified = await verifyWebHealthAfterRecovery({ ...params, hideWindow: hideWindowSafely })
    const payloadHint = readStr(payload, 'accountHint')
    if (verified.ok && !verified.accountHint && payloadHint) {
      return { ...verified, accountHint: payloadHint }
    }
    return verified
  }
  invalidateWebHealthCache(transport)
  if (payload.status === 'blocked') {
    const wallCode = readStr(payload, 'wallCode')
    const detail = readStr(payload, 'detail')
    if (wallCode && isSafetyWallCode(wallCode)) {
      const mapped = mapGeminiWebError(wallCode, detail ?? payload.message)
      await store.tripCircuit(wallCode, mapped.message, now())
      if (wallCode === 'browser_rejected') {
        await disconnect().catch(() => undefined)
        return { ok: false, status: 'browser_rejected', disconnected: true, error: mapped }
      }
    }
    return {
      ok: true,
      status: 'blocked',
      autoHidden: false,
      ...(wallCode ? { wallCode } : {}),
      ...(detail ? { detail } : {})
    }
  }
  const raw = payload.detail ?? payload.message ?? payload.status
  const error = mapGeminiWebError('dom_mismatch', raw)
  return { ok: false, status: 'error', disconnected: false, error }
}
