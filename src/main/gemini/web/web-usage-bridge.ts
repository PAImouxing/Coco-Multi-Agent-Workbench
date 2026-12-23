import type {
  FetchPath,
  GeminiWebUsageFetchResult,
  GeminiWebUsageSourcePath,
  GeminiWebUsageTierItem,
  RemoteStatus
} from './usage-service-types'
import type { GeminiWebTransport } from './web-engine-types'
import type { GeminiWebStateStore } from './web-store'
import { isPlainRecord } from './ws-protocol'

const DEFAULT_USAGE_FETCH_TIMEOUT_MS = 20_000
const CANCEL_USAGE_TIMEOUT_MS = 5_000

export type FetchWebOfficialUsageParams = {
  preferredPath?: FetchPath | null
  signal?: AbortSignal
  timeoutMs?: number
  allowLaunch?: boolean
}

function parseRemoteStatus(raw: unknown): RemoteStatus | undefined {
  if (raw === 'ok' || raw === 'limited' || raw === 'text_only' || raw === 'unavailable') {
    return raw
  }
  return undefined
}

function parseSourcePath(
  raw: unknown,
  fallback: FetchPath | null | undefined
): GeminiWebUsageSourcePath {
  if (raw === '/usage' || raw === 'settings_usage_limits' || raw === 'rate_limit_banner') {
    return raw
  }
  return fallback ?? '/usage'
}

function parseOptionalPercent(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 100) {
    return null
  }
  return raw
}

function parseOptionalTimestamp(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null
}

function parseOptionalText(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

function parseUsageItems(raw: unknown): GeminiWebUsageTierItem[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  const items: GeminiWebUsageTierItem[] = []
  for (const entry of raw) {
    if (!isPlainRecord(entry)) {
      continue
    }
    const label = parseOptionalText(entry.label)
    if (!label) {
      continue
    }
    const detailText = parseOptionalText(entry.detailText)
    items.push({
      label,
      usedPercent: parseOptionalPercent(entry.usedPercent),
      remainingPercent: parseOptionalPercent(entry.remainingPercent),
      resetsAt: parseOptionalTimestamp(entry.resetsAt),
      resetText: parseOptionalText(entry.resetText),
      ...(detailText ? { detailText } : {})
    })
  }
  return items
}

function normalizeUsageFetchPayload(
  payload: unknown,
  preferredPath: FetchPath | null | undefined
): GeminiWebUsageFetchResult | null {
  if (!isPlainRecord(payload) || payload.cancelled === true) {
    return null
  }
  const status = parseRemoteStatus(payload.status)
  if (status === 'unavailable' || (payload.ok === false && status === undefined)) {
    return null
  }
  const summaryText = parseOptionalText(payload.summaryText)
  const rateLimitBannerText = parseOptionalText(payload.rateLimitBannerText)
  const accountHint = parseOptionalText(payload.accountHint)
  const items = parseUsageItems(payload.items)
  // Never fabricate numeric percentages; only pass through finite remote values or null.
  return {
    sourcePath: parseSourcePath(payload.sourcePath, preferredPath),
    ...(status ? { status } : {}),
    ...(summaryText ? { summaryText } : {}),
    ...(rateLimitBannerText ? { rateLimitBannerText } : {}),
    ...(accountHint ? { accountHint } : {}),
    usedPercent: parseOptionalPercent(payload.usedPercent),
    remainingPercent: parseOptionalPercent(payload.remainingPercent),
    resetsAt: parseOptionalTimestamp(payload.resetsAt),
    resetText: parseOptionalText(payload.resetText),
    ...(items ? { items } : {})
  }
}

export async function fetchWebOfficialUsage(
  transport: GeminiWebTransport,
  params: FetchWebOfficialUsageParams = {}
): Promise<GeminiWebUsageFetchResult | null> {
  const { preferredPath, signal, timeoutMs = DEFAULT_USAGE_FETCH_TIMEOUT_MS } = params
  if (signal?.aborted) {
    return null
  }

  let abortResolve: ((value: null) => void) | null = null
  const abortPromise = signal
    ? new Promise<null>((resolve) => {
        abortResolve = resolve
      })
    : null
  const onAbort = (): void => {
    void transport
      .sendRequest('CANCEL_USAGE_FETCH', {}, CANCEL_USAGE_TIMEOUT_MS)
      .catch(() => undefined)
    abortResolve?.(null)
  }
  signal?.addEventListener('abort', onAbort, { once: true })

  try {
    const reqPayload: Record<string, unknown> = preferredPath ? { preferredPath } : {}
    const reqPromise = transport
      .sendRequest('FETCH_USAGE', reqPayload, timeoutMs)
      .then((env) => normalizeUsageFetchPayload(env.payload, preferredPath))
      .catch(() => null)
    const result = abortPromise ? await Promise.race([reqPromise, abortPromise]) : await reqPromise
    return signal?.aborted ? null : result
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

export async function fetchGuardedWebOfficialUsage(deps: {
  store: GeminiWebStateStore
  isConnected: () => boolean
  ensureTransport: () => Promise<{ ok: true; transport: GeminiWebTransport } | { ok: false }>
  params?: FetchWebOfficialUsageParams
}): Promise<GeminiWebUsageFetchResult | null> {
  const state = await deps.store.load()
  if (!deps.store.hasValidConsent() || state.circuit.tripped) {
    return null
  }
  if (deps.params?.allowLaunch === false && !deps.isConnected()) {
    return null
  }
  const ready = await deps.ensureTransport()
  if (!ready.ok) {
    return null
  }
  const latestState = await deps.store.load()
  if (!deps.store.hasValidConsent() || latestState.circuit.tripped) {
    return null
  }
  return fetchWebOfficialUsage(ready.transport, deps.params)
}
