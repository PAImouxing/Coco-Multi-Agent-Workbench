import {
  isSafetyWallCode,
  mapGeminiWebError,
  type GeminiWebErrorCode,
  type GeminiWebMappedError
} from './web-errors'
import {
  inspectWebHealthWithCache,
  invalidateWebHealthCache,
  parseControlOptions
} from './web-health-probe'
import type { GeminiWebStateStore } from './web-store'
import { isPlainRecord } from './ws-protocol'
import type {
  GeminiWebControlActionResult,
  GeminiWebControlsSnapshot,
  GeminiWebHealthResult,
  GeminiWebMode,
  GeminiWebTransport,
  InspectWebHealthOptions,
  SelectWebModelParams
} from './web-engine-types'

export type {
  ActiveWebStreamState,
  GeminiWebControlActionResult,
  GeminiWebControlOption,
  GeminiWebControlsSnapshot,
  GeminiWebHealthResult,
  GeminiWebMode,
  GeminiWebSourceItem,
  GeminiWebStreamEvent,
  GeminiWebTransport,
  InspectWebHealthOptions,
  SelectWebModelParams
} from './web-engine-types'

const readStr = (r: Record<string, unknown>, k: string): string | undefined =>
  typeof r[k] === 'string' && r[k].trim().length > 0 ? r[k].trim() : undefined
const readMode = (r: Record<string, unknown>, k: string): GeminiWebMode | undefined =>
  r[k] === 'chat' || r[k] === 'task' ? r[k] : undefined
const sameOpt = (actual: string | undefined, expected: string): boolean =>
  actual !== undefined && actual.trim().toLowerCase() === expected.trim().toLowerCase()
const extractWallCode = (p: Record<string, unknown>) => {
  const c = p.safetyWall ?? p.wallCode ?? p.errorCode ?? p.error
  return isSafetyWallCode(c) ? c : null
}
const fail = (code: GeminiWebErrorCode, detail?: unknown) => ({
  ok: false as const,
  error: mapGeminiWebError(code, detail)
})

export { applyWebStreamEnvelope, parseWebSources } from './web-stream'

async function requestPayload(
  transport: GeminiWebTransport,
  type: string,
  payload: Record<string, unknown>,
  timeoutMs?: number,
  fallbackCode?: GeminiWebErrorCode
): Promise<
  { ok: true; payload: Record<string, unknown> } | { ok: false; error: GeminiWebMappedError }
> {
  if (!transport.isConnected()) {
    return fail('ws_disconnected')
  }
  try {
    return { ok: true, payload: (await transport.sendRequest(type, payload, timeoutMs)).payload }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return fail(
      fallbackCode ?? (/timed?\s*out/i.test(msg) ? 'ws_request_timeout' : 'ws_disconnected'),
      msg
    )
  }
}

export function inspectWebHealth(
  transport: GeminiWebTransport,
  store: GeminiWebStateStore,
  now: () => number,
  options: InspectWebHealthOptions = {}
): Promise<GeminiWebHealthResult> {
  return inspectWebHealthWithCache(transport, store, now, options)
}

export async function listWebControls(
  transport: GeminiWebTransport,
  timeoutMs?: number
): Promise<GeminiWebControlActionResult<GeminiWebControlsSnapshot>> {
  const req = await requestPayload(transport, 'LIST_CONTROLS', {}, timeoutMs)
  if (!req.ok) {
    return req
  }
  const p = req.payload
  const wall = extractWallCode(p)
  if (wall) {
    return fail(wall, p.detail ?? p.message)
  }
  const modes = Array.isArray(p.modes)
    ? p.modes.filter((m): m is GeminiWebMode => m === 'chat' || m === 'task')
    : []
  return {
    ok: true,
    data: {
      models: parseControlOptions(p.models),
      thinkingLevels: parseControlOptions(p.thinkingLevels),
      modes,
      deepResearchAvailable: p.deepResearchAvailable === true,
      currentModel: readStr(p, 'currentModel'),
      currentThinkingLevel: readStr(p, 'currentThinkingLevel'),
      currentMode: readMode(p, 'currentMode'),
      deepResearchEnabled:
        typeof p.deepResearchEnabled === 'boolean' ? p.deepResearchEnabled : undefined
    }
  }
}

export async function selectWebModel(
  transport: GeminiWebTransport,
  params: SelectWebModelParams
): Promise<GeminiWebControlActionResult<{ model: string; thinkingLevel?: string }>> {
  const targetModel = params.model?.trim() ?? ''
  const targetThinking = params.thinkingLevel?.trim() ?? ''
  if (!targetModel && !targetThinking) {
    return fail('model_switch_failed', 'missing_model')
  }
  invalidateWebHealthCache(transport)
  try {
    const body = {
      ...(targetModel ? { model: targetModel } : {}),
      ...(targetThinking ? { thinkingLevel: targetThinking } : {})
    }
    const req = await requestPayload(
      transport,
      'SELECT_MODEL',
      body,
      params.timeoutMs,
      'model_switch_failed'
    )
    if (!req.ok) {
      return req
    }
    const p = req.payload
    const actualModel = readStr(p, 'selectedModel') ?? readStr(p, 'currentModel')
    const actualModelId = readStr(p, 'selectedModelId')
    const actualThinking = readStr(p, 'selectedThinkingLevel') ?? readStr(p, 'currentThinkingLevel')
    const actualThinkingId = readStr(p, 'selectedThinkingLevelId')
    // Match against either canonical display name or stable control ID returned by extension.
    const modelMatched =
      !targetModel || sameOpt(actualModel, targetModel) || sameOpt(actualModelId, targetModel)
    const thinkingMatched =
      !targetThinking ||
      sameOpt(actualThinking, targetThinking) ||
      sameOpt(actualThinkingId, targetThinking)
    if (p.ok === false || !modelMatched || !thinkingMatched) {
      return fail(
        'model_switch_failed',
        `目标模型=${targetModel || '保持当前'}/${targetThinking || '默认'}，实际回读=${actualModel ?? actualModelId ?? '未知'}/${actualThinking ?? actualThinkingId ?? '未知'}`
      )
    }
    return {
      ok: true,
      data: {
        model: actualModel ?? actualModelId ?? targetModel,
        ...(actualThinking || actualThinkingId
          ? { thinkingLevel: actualThinking ?? actualThinkingId }
          : {})
      }
    }
  } finally {
    // Also invalidate after RPC settles so concurrent probes cannot retain pre-switch snapshots.
    invalidateWebHealthCache(transport)
  }
}

export async function toggleWebDeepResearch(
  transport: GeminiWebTransport,
  desiredEnabled: boolean,
  timeoutMs?: number
): Promise<GeminiWebControlActionResult<{ enabled: boolean }>> {
  invalidateWebHealthCache(transport)
  try {
    const req = await requestPayload(
      transport,
      'TOGGLE_DEEP_RESEARCH',
      { enabled: desiredEnabled },
      timeoutMs,
      'deep_research_toggle_failed'
    )
    if (!req.ok) {
      return req
    }
    const p = req.payload
    const actual =
      typeof p.enabled === 'boolean'
        ? p.enabled
        : typeof p.deepResearchEnabled === 'boolean'
          ? p.deepResearchEnabled
          : undefined
    return p.ok === false || actual !== desiredEnabled
      ? fail(
          'deep_research_toggle_failed',
          `目标状态=${String(desiredEnabled)}，实际回读=${String(actual)}`
        )
      : { ok: true, data: { enabled: actual } }
  } finally {
    invalidateWebHealthCache(transport)
  }
}

export async function setWebMode(
  transport: GeminiWebTransport,
  mode: GeminiWebMode,
  timeoutMs?: number
): Promise<GeminiWebControlActionResult<{ mode: GeminiWebMode }>> {
  invalidateWebHealthCache(transport)
  try {
    const req = await requestPayload(
      transport,
      'SET_MODE',
      { mode },
      timeoutMs,
      'mode_switch_failed'
    )
    if (!req.ok) {
      return req
    }
    const p = req.payload
    const actual = readMode(p, 'mode') ?? readMode(p, 'currentMode')
    return p.ok === false || actual !== mode
      ? fail('mode_switch_failed', `目标模式=${mode}，实际回读=${actual ?? '未知'}`)
      : { ok: true, data: { mode: actual } }
  } finally {
    invalidateWebHealthCache(transport)
  }
}

export async function verifyExpectedWebMode(params: {
  transport: GeminiWebTransport
  store: GeminiWebStateStore
  expectedMode: GeminiWebMode
  timeoutMs: number
  now: () => number
  sessionId?: string
  expectedConversationId?: string
  requireNewConversation?: boolean
  forbiddenConversationIds?: readonly string[]
}): Promise<{ ok: true } | { ok: false; error: GeminiWebMappedError }> {
  const { transport, store, expectedMode, timeoutMs, now } = params
  if (!transport.isConnected()) {
    return fail('ws_disconnected')
  }
  const inspectTimeoutMs = Math.min(timeoutMs, 15_000)
  const tabReadyTimeoutMs = Math.max(100, Math.min(12_000, inspectTimeoutMs - 2_000))
  const inspectPayload: Record<string, unknown> = {
    ...(params.sessionId ? { sessionId: params.sessionId } : {}),
    ...(params.expectedConversationId
      ? { expectedConversationId: params.expectedConversationId }
      : {}),
    ...(params.requireNewConversation ? { requireNewConversation: true } : {}),
    ...(params.forbiddenConversationIds?.length
      ? { forbiddenConversationIds: [...params.forbiddenConversationIds] }
      : {}),
    tabReadyTimeoutMs
  }
  try {
    const { payload } = await transport.sendRequest(
      'PAGE_INSPECT',
      inspectPayload,
      inspectTimeoutMs
    )
    const wall = extractWallCode(payload)
    if (wall) {
      const mapped = mapGeminiWebError(wall, payload.detail ?? payload.message)
      await store.tripCircuit(wall, mapped.message, now())
      return { ok: false, error: mapped }
    }
    const actualMode = readMode(payload, 'currentMode')
    if (!actualMode || actualMode !== expectedMode) {
      return fail(
        'mode_mismatch',
        `期望模式=${expectedMode}，当前页面实际模式=${actualMode ?? '未知'}`
      )
    }
    return { ok: true }
  } catch (err) {
    return transport.isConnected() ? fail('mode_mismatch', err) : fail('ws_disconnected', err)
  }
}

export function extractWindowHelperFailure(result: unknown): string | null {
  if (isPlainRecord(result) && result.ok === false) {
    const raw = result.error ?? result.message
    return typeof raw === 'string' && raw.trim() ? raw.trim() : 'window_helper_failed'
  }
  return null
}

export async function invokeWebWindowHelper(
  windowHelper: { show: () => Promise<unknown>; hide: () => Promise<unknown> } | null,
  action: 'show' | 'hide'
): Promise<{ ok: true } | { ok: false; error: GeminiWebMappedError }> {
  if (!windowHelper) {
    return fail('window_helper_failed', '窗口助手未就绪')
  }
  try {
    const failure = extractWindowHelperFailure(await windowHelper[action]())
    return failure !== null ? fail('window_helper_failed', failure) : { ok: true }
  } catch (err) {
    return fail('window_helper_failed', err)
  }
}
