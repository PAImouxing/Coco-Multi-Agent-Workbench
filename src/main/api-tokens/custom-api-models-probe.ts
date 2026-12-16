import {
  isSameApiEndpoint,
  resolveEffectiveBaseUrl,
  type CustomApiTokenProvider,
  type ProbeCustomApiModelsInput,
  type ProbeCustomApiModelsResult
} from '../../shared/api-tokens/custom-api-tokens'
import { electronHttpClient } from '../host/electron-http-client'
import type { CustomApiTokenStore } from './custom-api-token-store'
import {
  createGuardedCustomApiFetch,
  resolveElectronSessionProxy,
  type CustomApiDnsLookup,
  type CustomApiPinnedTransportFetch
} from './custom-api-guarded-fetch'
import {
  extractHttpErrorSummary,
  finalizeGoogleModels,
  parseGoogleModelsPage,
  parseOpenAiOrAnthropicModels,
  type GoogleModelCandidate
} from './custom-api-models-parser'
import {
  buildModelsListEndpoint,
  buildProviderAuthHeaders,
  containsApiSecret,
  redactApiSecret
} from './custom-api-protocol-urls'

export type CustomApiFetchImpl = (input: string, init?: RequestInit) => Promise<Response>

export type ProbeCustomApiModelsDeps = {
  tokenStore: Pick<CustomApiTokenStore, 'resolveById'>
  fetchImpl?: CustomApiFetchImpl
  directTransport?: CustomApiPinnedTransportFetch
  dnsLookup?: CustomApiDnsLookup
  timeoutMs?: number
}

const DEFAULT_PROBE_TIMEOUT_MS = 15_000
const MAX_GOOGLE_MODEL_PAGES = 3

async function fetchJsonWithTimeout(
  fetchImpl: CustomApiFetchImpl,
  url: string,
  provider: CustomApiTokenProvider,
  apiKey: string,
  timeoutMs: number
): Promise<{ ok: true; payload: unknown } | { ok: false; status?: number; error: string }> {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...buildProviderAuthHeaders(provider, apiKey) },
      redirect: 'error',
      signal: controller.signal
    })
    const rawText = await res.text()
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: extractHttpErrorSummary(res.status, rawText, apiKey)
      }
    }
    try {
      const payload: unknown = JSON.parse(rawText)
      return { ok: true, payload }
    } catch {
      return { ok: false, status: res.status, error: '模型列表接口返回了无法解析的 JSON 响应。' }
    }
  } catch (error) {
    const message = timedOut
      ? `探测模型列表超时（>${timeoutMs}ms）。`
      : error instanceof Error
        ? error.message
        : String(error)
    return { ok: false, error: redactApiSecret(message, apiKey) }
  } finally {
    clearTimeout(timer)
  }
}

export async function probeCustomApiModels(
  input: ProbeCustomApiModelsInput,
  deps: ProbeCustomApiModelsDeps
): Promise<ProbeCustomApiModelsResult> {
  const endpointResult = buildModelsListEndpoint(input.provider, input.baseUrl)
  if (!endpointResult.ok) {
    return { ok: false, models: [], endpoint: '', error: endpointResult.error }
  }
  let apiKey = input.apiKey?.trim() ?? ''
  const fail = (error: string, status?: number): ProbeCustomApiModelsResult => ({
    ok: false,
    models: [],
    endpoint: endpointResult.url,
    ...(status !== undefined ? { status } : {}),
    error: redactApiSecret(error, apiKey)
  })

  const effectiveBaseUrl = resolveEffectiveBaseUrl(input.provider, input.baseUrl)
  if (!apiKey) {
    const tokenId = input.tokenId?.trim() ?? ''
    if (!tokenId) {
      return fail('请先填写 API 令牌后再拉取模型列表。')
    }
    const resolved = await deps.tokenStore.resolveById(tokenId)
    if (!resolved) {
      return fail('未找到已保存的 API 令牌或无法解密，请重新填写 API 令牌。')
    }
    if (!resolved.enabled) {
      return fail('该 API 令牌已禁用，请先在设置中启用后再拉取模型列表。')
    }
    // 禁止拿已存令牌探测不同协议、域名或服务路径的端点，防止密钥泄密
    if (!isSameApiEndpoint(resolved.provider, resolved.baseUrl, input.provider, effectiveBaseUrl)) {
      return fail(
        '当前协议或服务地址与已保存令牌不一致，为防止密钥发往新服务已拒绝探测，请重新填写 API 令牌。'
      )
    }
    apiKey = resolved.apiKey
  }

  const fetchImpl = createGuardedCustomApiFetch({
    baseFetch: deps.fetchImpl ?? electronHttpClient.fetch,
    directTransport: deps.directTransport,
    usePinnedDirectByDefault: !deps.fetchImpl,
    dnsLookup: deps.dnsLookup,
    enforceDnsCheck: deps.dnsLookup || deps.directTransport ? true : !deps.fetchImpl,
    resolveProxy:
      deps.fetchImpl ||
      deps.directTransport ||
      !(typeof process !== 'undefined' && Boolean(process.versions?.electron))
        ? undefined
        : resolveElectronSessionProxy(() => electronHttpClient.proxySession())
  })
  const timeoutMs = deps.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS

  if (input.provider !== 'google') {
    const res = await fetchJsonWithTimeout(
      fetchImpl,
      endpointResult.url,
      input.provider,
      apiKey,
      timeoutMs
    )
    if (!res.ok) {
      return fail(res.error, res.status)
    }
    const parsedCatalog = parseOpenAiOrAnthropicModels(res.payload, apiKey)
    if (!parsedCatalog.recognized) {
      return fail(parsedCatalog.error)
    }
    return {
      ok: true,
      models: parsedCatalog.models.filter((id) => !containsApiSecret(id, apiKey)),
      endpoint: endpointResult.url
    }
  }

  const allCandidates: GoogleModelCandidate[] = []
  let pageToken = ''
  let truncatedByPageLimit = false
  for (let page = 0; page < MAX_GOOGLE_MODEL_PAGES; page += 1) {
    const pageUrl = new URL(endpointResult.url)
    if (pageToken) {
      pageUrl.searchParams.set('pageToken', pageToken)
    }
    const res = await fetchJsonWithTimeout(
      fetchImpl,
      pageUrl.toString(),
      input.provider,
      apiKey,
      timeoutMs
    )
    if (!res.ok) {
      return fail(res.error, res.status)
    }
    const parsedPage = parseGoogleModelsPage(res.payload, apiKey)
    if (!parsedPage.recognized) {
      return fail(parsedPage.error)
    }
    allCandidates.push(...parsedPage.items)
    if (!parsedPage.nextPageToken) {
      pageToken = ''
      break
    }
    if (page === MAX_GOOGLE_MODEL_PAGES - 1) {
      truncatedByPageLimit = true
      break
    }
    pageToken = parsedPage.nextPageToken
  }
  if (truncatedByPageLimit) {
    return fail(
      `Google 模型列表超过 ${MAX_GOOGLE_MODEL_PAGES} 页上限未能拉取完整目录，已保留原模型目录。`
    )
  }

  return {
    ok: true,
    models: finalizeGoogleModels(allCandidates).filter((id) => !containsApiSecret(id, apiKey)),
    endpoint: endpointResult.url
  }
}
