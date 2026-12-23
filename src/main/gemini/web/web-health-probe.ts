import {
  isGeminiWebErrorCode,
  isSafetyWallCode,
  mapGeminiWebError,
  type GeminiWebErrorCode
} from './web-errors'
import type { GeminiWebStateStore } from './web-store'
import { isPlainRecord } from './ws-protocol'
import type * as T from './web-engine-types'

export const DEFAULT_HEALTH_CACHE_TTL_MS = 15_000
export const DEFAULT_STALL_THRESHOLD_MS = 35_000

type HealthSnapshot = {
  pageReady: boolean
  url?: string
  accountHint?: string
  currentModel?: string
  currentThinkingLevel?: string
  currentMode?: T.GeminiWebMode
  deepResearchEnabled?: boolean
  deepResearchAvailable?: boolean
  isGenerating: boolean
  stalledFlag: boolean
  lastOutputAt?: number
  progressKey: string
  models: T.GeminiWebControlOption[]
  modes: T.GeminiWebMode[]
  cachedAt: number
}

const healthCache = new WeakMap<T.GeminiWebTransport, HealthSnapshot>()
const genState = new WeakMap<T.GeminiWebTransport, { since: number; key: string }>()

const str = (r: Record<string, unknown>, k: string): string | undefined =>
  typeof r[k] === 'string' && r[k].trim() ? r[k].trim() : undefined
const modeOf = (r: Record<string, unknown>, k: string): T.GeminiWebMode | undefined =>
  r[k] === 'chat' || r[k] === 'task' ? r[k] : undefined
const boolOf = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined)
const norm = (s: string): string => s.trim().toLowerCase()
const onOff = (v: boolean | undefined): string => (v === undefined ? '未知' : v ? '开启' : '关闭')
const failHealth = (code: GeminiWebErrorCode, detail?: unknown) => ({
  ok: false as const,
  error: mapGeminiWebError(code, detail)
})
const wallOf = (p: Record<string, unknown>) =>
  [p.safetyWall, p.wallCode, p.errorCode, p.error].find(isSafetyWallCode) ?? null
const posNum = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined

export function parseControlOptions(raw: unknown): T.GeminiWebControlOption[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw.flatMap((item): T.GeminiWebControlOption[] => {
    if (typeof item === 'string' && item.trim()) {
      const id = item.trim()
      return [{ id, label: id }]
    }
    if (isPlainRecord(item) && typeof item.id === 'string' && item.id.trim()) {
      const id = item.id.trim()
      const selected = boolOf(item.selected)
      return [
        { id, label: str(item, 'label') ?? id, ...(selected !== undefined ? { selected } : {}) }
      ]
    }
    return []
  })
}

function parseSnapshot(p: Record<string, unknown>, cachedAt: number): HealthSnapshot {
  const lastOut = posNum(p.lastOutputAt)
  // Never invent default modes when extension payload omits or reports an empty list.
  const modes = Array.isArray(p.modes)
    ? p.modes.filter((m): m is T.GeminiWebMode => m === 'chat' || m === 'task')
    : []
  const token = str(p, 'progressToken') ?? str(p, 'lastChunkId') ?? ''
  return {
    pageReady: p.pageReady !== false,
    url: str(p, 'url'),
    accountHint: str(p, 'accountHint'),
    currentModel: str(p, 'currentModel'),
    currentThinkingLevel: str(p, 'currentThinkingLevel'),
    currentMode: modeOf(p, 'currentMode'),
    deepResearchEnabled: boolOf(p.deepResearchEnabled),
    deepResearchAvailable: boolOf(p.deepResearchAvailable),
    isGenerating: p.isGenerating === true,
    stalledFlag: p.stalled === true,
    lastOutputAt: lastOut,
    progressKey: `${lastOut ?? ''}|${typeof p.outputLength === 'number' ? p.outputLength : ''}|${token}`,
    models: parseControlOptions(p.models),
    modes,
    cachedAt
  }
}

export function dropWebHealthSnapshotCache(transport: T.GeminiWebTransport): void {
  healthCache.delete(transport)
}

export function invalidateWebHealthCache(transport: T.GeminiWebTransport): void {
  healthCache.delete(transport)
  genState.delete(transport)
}

function resolveState(
  transport: T.GeminiWebTransport,
  s: HealthSnapshot,
  nowMs: number,
  stallMs: number
): T.GeminiWebConnectionState {
  if (!s.pageReady || !s.isGenerating) {
    genState.delete(transport)
    return s.pageReady ? 'connected' : 'error'
  }
  const prev = genState.get(transport)
  const since = prev && prev.key === s.progressKey ? prev.since : nowMs
  genState.set(transport, { since, key: s.progressKey })
  const outStalled = s.lastOutputAt !== undefined && nowMs - s.lastOutputAt >= stallMs
  return s.stalledFlag || outStalled || nowMs - since >= stallMs ? 'stalled' : 'generating'
}

function checkModel(s: HealthSnapshot, expected: string, reasons: string[]) {
  const target = norm(expected)
  const opt = s.models.find((m) => norm(m.id) === target || norm(m.label) === target)
  const modelAvailable = opt !== undefined
  const actual = s.currentModel ? norm(s.currentModel) : ''
  const modelMatched =
    modelAvailable && (actual === target || actual === norm(opt.id) || actual === norm(opt.label))
  if (!modelAvailable) {
    reasons.push(
      s.models.length === 0
        ? `未获取到可用模型列表，无法确认期望模型「${expected}」可用`
        : `期望模型「${expected}」不在当前可用列表中`
    )
  } else if (!modelMatched) {
    reasons.push(`当前模型（${s.currentModel ?? '未知'}）与期望模型（${expected}）不一致`)
  }
  return { modelAvailable, modelMatched }
}

function checkMode(s: HealthSnapshot, expected: T.GeminiWebMode, reasons: string[]) {
  const modeAvailable = s.modes.includes(expected)
  const modeMatched = modeAvailable && s.currentMode === expected
  if (!modeAvailable) {
    reasons.push(
      s.modes.length === 0
        ? `未获取到可用模式列表，无法确认期望模式「${expected}」可用`
        : `期望模式「${expected}」不在当前可用列表中`
    )
  } else if (!modeMatched) {
    reasons.push(`当前模式（${s.currentMode ?? '未知'}）与期望模式（${expected}）不一致`)
  }
  return { modeAvailable, modeMatched }
}

function checkDeepResearch(s: HealthSnapshot, expected: boolean, reasons: string[]) {
  const deepResearchAvailable = s.deepResearchAvailable === true
  const deepResearchMatched = deepResearchAvailable && s.deepResearchEnabled === expected
  if (!deepResearchAvailable) {
    reasons.push(`未识别到 Deep Research 控件，无法确认期望状态（${onOff(expected)}）`)
  } else if (!deepResearchMatched) {
    reasons.push(
      `当前 Deep Research 状态（${onOff(s.deepResearchEnabled)}）与期望状态（${onOff(expected)}）不一致`
    )
  }
  return { deepResearchAvailable, deepResearchMatched }
}

function evaluate(
  transport: T.GeminiWebTransport,
  s: HealthSnapshot,
  nowMs: number,
  options: T.InspectWebHealthOptions,
  stallMs: number,
  fromCache: boolean
): T.GeminiWebHealthResult {
  const connectionState = resolveState(transport, s, nowMs, stallMs)
  const reasons: string[] = []
  if (connectionState === 'error') {
    reasons.push('页面未就绪')
  } else if (connectionState === 'stalled') {
    reasons.push('生成停滞，长时间无新输出')
  }
  const expModel = options.expectedModel?.trim()
  const modelCheck = expModel ? checkModel(s, expModel, reasons) : undefined
  const modeCheck =
    options.expectedMode !== undefined ? checkMode(s, options.expectedMode, reasons) : undefined
  const drCheck =
    options.expectedDeepResearch !== undefined
      ? checkDeepResearch(s, options.expectedDeepResearch, reasons)
      : undefined
  const drAvail = drCheck ? drCheck.deepResearchAvailable : s.deepResearchAvailable
  return {
    ok: true,
    pageReady: s.pageReady,
    url: s.url,
    ...(s.accountHint ? { accountHint: s.accountHint } : {}),
    currentModel: s.currentModel,
    currentThinkingLevel: s.currentThinkingLevel,
    currentMode: s.currentMode,
    deepResearchEnabled: s.deepResearchEnabled,
    ...(drAvail !== undefined ? { deepResearchAvailable: drAvail } : {}),
    ...(drCheck ? { deepResearchMatched: drCheck.deepResearchMatched } : {}),
    connectionState,
    isGenerating: s.isGenerating,
    models: s.models,
    modes: s.modes,
    modelAvailable: modelCheck ? modelCheck.modelAvailable : s.models.length > 0,
    ...(modelCheck ? { modelMatched: modelCheck.modelMatched } : {}),
    modeAvailable: modeCheck ? modeCheck.modeAvailable : s.modes.length > 0,
    ...(modeCheck ? { modeMatched: modeCheck.modeMatched } : {}),
    ...(reasons.length > 0 ? { mismatchReason: reasons.join('；') } : {}),
    verified: reasons.length === 0,
    fromCache
  }
}

export async function inspectWebHealthWithCache(
  transport: T.GeminiWebTransport,
  store: GeminiWebStateStore,
  now: () => number,
  options: T.InspectWebHealthOptions = {}
): Promise<T.GeminiWebHealthResult> {
  if (!transport.isConnected()) {
    invalidateWebHealthCache(transport)
    return failHealth('ws_disconnected')
  }
  const ttlMs = options.cacheTtlMs ?? DEFAULT_HEALTH_CACHE_TTL_MS
  const stallMs = options.stallThresholdMs ?? DEFAULT_STALL_THRESHOLD_MS
  const nowMs = now()
  const cached =
    options.forceRefresh || options.resetCircuitOnHealthy || ttlMs <= 0
      ? undefined
      : healthCache.get(transport)
  if (cached && nowMs >= cached.cachedAt && nowMs - cached.cachedAt < ttlMs) {
    return evaluate(transport, cached, nowMs, options, stallMs, true)
  }
  let p: Record<string, unknown>
  try {
    p = (await transport.sendRequest('PAGE_INSPECT', {}, options.timeoutMs)).payload
  } catch (err) {
    invalidateWebHealthCache(transport)
    const msg = err instanceof Error ? err.message : String(err)
    return failHealth(/timed?\s*out/i.test(msg) ? 'ws_request_timeout' : 'ws_disconnected', msg)
  }
  const wall = wallOf(p)
  if (wall || p.ok === false) {
    invalidateWebHealthCache(transport)
    const code = wall ?? (isGeminiWebErrorCode(p.errorCode) ? p.errorCode : 'dom_mismatch')
    const res = failHealth(code, p.detail ?? p.message)
    if (isSafetyWallCode(code)) {
      await store.tripCircuit(code, res.error.message, now())
    }
    return res
  }
  const snapshot = parseSnapshot(p, now())
  if (ttlMs > 0) {
    healthCache.set(transport, snapshot)
  }
  const result = evaluate(transport, snapshot, now(), options, stallMs, false)
  // Only reset circuit after model/mode/Deep Research verification succeeds.
  if (options.resetCircuitOnHealthy && result.ok && result.verified) {
    await store.resetCircuit()
  }
  return result
}
