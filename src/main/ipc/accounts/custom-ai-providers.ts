import { app, ipcMain } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  CustomAiAuthMode,
  CustomAiConnectivityTestRequest,
  CustomAiConnectivityTestResult,
  CustomAiProviderConfig,
  CustomAiProviderInput
} from '../../../shared/agent-accounts/custom-ai-providers'

const STORE_FILENAME = 'custom-ai-providers.json'
const TEST_TIMEOUT_MS = 10_000

function getStorePath(): string {
  return join(app.getPath('userData'), STORE_FILENAME)
}

function normalizeAuthMode(value: unknown): CustomAiAuthMode {
  if (value === 'custom-header' || value === 'none') {
    return value
  }
  return 'api-key'
}

function normalizeProvider(raw: unknown): CustomAiProviderConfig | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const obj = raw as Record<string, unknown>
  const id = typeof obj.id === 'string' ? obj.id.trim() : ''
  const name = typeof obj.name === 'string' ? obj.name.trim() : ''
  const baseUrl = typeof obj.baseUrl === 'string' ? obj.baseUrl.trim() : ''
  if (!id || !name || !baseUrl) {
    return null
  }
  const authMode = normalizeAuthMode(obj.authMode)
  const apiKey = typeof obj.apiKey === 'string' ? obj.apiKey.trim() : ''
  const customHeaderName =
    typeof obj.customHeaderName === 'string' && obj.customHeaderName.trim().length > 0
      ? obj.customHeaderName.trim()
      : undefined
  const model =
    typeof obj.model === 'string' && obj.model.trim().length > 0 ? obj.model.trim() : undefined
  const updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now()
  return {
    id,
    name,
    baseUrl,
    authMode,
    apiKey,
    customHeaderName,
    model,
    updatedAt
  }
}

async function readProviders(): Promise<CustomAiProviderConfig[]> {
  try {
    const raw = await readFile(getStorePath(), 'utf8')
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.map(normalizeProvider).filter((item): item is CustomAiProviderConfig => item !== null)
  } catch {
    return []
  }
}

async function writeProviders(providers: CustomAiProviderConfig[]): Promise<void> {
  const target = getStorePath()
  await mkdir(dirname(target), { recursive: true })
  const tmp = `${target}.tmp-${process.pid}-${Date.now()}`
  await writeFile(tmp, JSON.stringify(providers, null, 2), 'utf8')
  await rename(tmp, target)
}

function normalizeBaseUrl(rawUrl: string): { ok: true; url: string } | { ok: false; message: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '')
  if (!trimmed) {
    return { ok: false, message: '请填写接口地址（Base URL）' }
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, message: '接口地址必须以 http:// 或 https:// 开头' }
    }
    return { ok: true, url: trimmed }
  } catch {
    return { ok: false, message: '接口地址格式不正确，请检查 URL' }
  }
}

function buildAuthHeaders(req: CustomAiConnectivityTestRequest): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json'
  }
  const key = req.apiKey.trim()
  if (req.authMode === 'api-key' && key) {
    headers.Authorization = `Bearer ${key}`
  } else if (req.authMode === 'custom-header' && key) {
    const headerName = req.customHeaderName?.trim() || 'x-api-key'
    headers[headerName] = key
  }
  return headers
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function extractErrorDetail(bodyText: string): string {
  if (!bodyText) {
    return ''
  }
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string } | string
      message?: string
    }
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim()
    }
    if (parsed.error && typeof parsed.error === 'object' && typeof parsed.error.message === 'string') {
      return parsed.error.message.trim()
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message.trim()
    }
  } catch {
    // Plain text fallback below.
  }
  return bodyText.trim().slice(0, 140)
}

async function testCustomAiProviderConnection(
  rawReq: unknown
): Promise<CustomAiConnectivityTestResult> {
  const startedAt = Date.now()
  const reqObj = (rawReq && typeof rawReq === 'object' ? rawReq : {}) as Partial<CustomAiConnectivityTestRequest>
  const req: CustomAiConnectivityTestRequest = {
    name: typeof reqObj.name === 'string' ? reqObj.name.trim() : undefined,
    baseUrl: typeof reqObj.baseUrl === 'string' ? reqObj.baseUrl : '',
    authMode: normalizeAuthMode(reqObj.authMode),
    apiKey: typeof reqObj.apiKey === 'string' ? reqObj.apiKey : '',
    customHeaderName:
      typeof reqObj.customHeaderName === 'string' ? reqObj.customHeaderName : undefined,
    model: typeof reqObj.model === 'string' ? reqObj.model.trim() : undefined
  }

  const normalizedUrl = normalizeBaseUrl(req.baseUrl)
  if (!normalizedUrl.ok) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: normalizedUrl.message,
      checkedAt: Date.now()
    }
  }

  if (req.authMode !== 'none' && !req.apiKey.trim()) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: '请先填写 API 密钥后再检测连通性',
      checkedAt: Date.now()
    }
  }

  const headers = buildAuthHeaders(req)
  const modelsUrl = `${normalizedUrl.url}/models`

  try {
    const modelsResponse = await fetchWithTimeout(
      modelsUrl,
      { method: 'GET', headers },
      TEST_TIMEOUT_MS
    )
    const latencyMs = Date.now() - startedAt

    if (modelsResponse.ok) {
      let modelCount: number | undefined
      try {
        const payload = (await modelsResponse.json()) as { data?: unknown[]; models?: unknown[] }
        if (Array.isArray(payload.data)) {
          modelCount = payload.data.length
        } else if (Array.isArray(payload.models)) {
          modelCount = payload.models.length
        }
      } catch {
        // Non-JSON 200 still indicates reachable endpoint.
      }
      return {
        ok: true,
        status: modelsResponse.status,
        latencyMs,
        endpoint: modelsUrl,
        modelCount,
        message:
          modelCount !== undefined
            ? `连通成功（${latencyMs} ms，检测到 ${modelCount} 个可用模型）`
            : `连通成功（${latencyMs} ms，HTTP ${modelsResponse.status}）`,
        checkedAt: Date.now()
      }
    }

    if (modelsResponse.status === 401 || modelsResponse.status === 403) {
      const detail = extractErrorDetail(await modelsResponse.text())
      return {
        ok: false,
        status: modelsResponse.status,
        latencyMs,
        endpoint: modelsUrl,
        message: detail
          ? `认证失败（HTTP ${modelsResponse.status}）：${detail}`
          : `认证失败（HTTP ${modelsResponse.status}），请检查 API 密钥是否有效`,
        checkedAt: Date.now()
      }
    }

    // Some providers do not expose /models; fall back to a minimal chat completion probe when model is provided.
    if ((modelsResponse.status === 404 || modelsResponse.status === 405) && req.model) {
      const chatUrl = `${normalizedUrl.url}/chat/completions`
      const chatStartedAt = Date.now()
      const chatResponse = await fetchWithTimeout(
        chatUrl,
        {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: req.model,
            messages: [{ role: 'user', content: 'ping' }],
            max_tokens: 1
          })
        },
        TEST_TIMEOUT_MS
      )
      const chatLatencyMs = Date.now() - chatStartedAt
      if (chatResponse.ok) {
        return {
          ok: true,
          status: chatResponse.status,
          latencyMs: chatLatencyMs,
          endpoint: chatUrl,
          message: `连通成功（${chatLatencyMs} ms，模型 ${req.model} 响应正常）`,
          checkedAt: Date.now()
        }
      }
      const chatDetail = extractErrorDetail(await chatResponse.text())
      return {
        ok: false,
        status: chatResponse.status,
        latencyMs: chatLatencyMs,
        endpoint: chatUrl,
        message: chatDetail
          ? `请求失败（HTTP ${chatResponse.status}）：${chatDetail}`
          : `请求失败（HTTP ${chatResponse.status}）`,
        checkedAt: Date.now()
      }
    }

    const detail = extractErrorDetail(await modelsResponse.text())
    return {
      ok: false,
      status: modelsResponse.status,
      latencyMs,
      endpoint: modelsUrl,
      message: detail
        ? `接口返回异常（HTTP ${modelsResponse.status}）：${detail}`
        : `接口返回异常（HTTP ${modelsResponse.status}）`,
      checkedAt: Date.now()
    }
  } catch (error) {
    const latencyMs = Date.now() - startedAt
    const isAbort = error instanceof Error && error.name === 'AbortError'
    const reason = isAbort
      ? '连接超时（超过 10 秒），请检查接口地址或网络代理'
      : error instanceof Error
        ? `无法连接：${error.message}`
        : '无法连接目标接口'
    return {
      ok: false,
      latencyMs,
      endpoint: modelsUrl,
      message: reason,
      checkedAt: Date.now()
    }
  }
}

export function registerCustomAiProviderHandlers(): void {
  ipcMain.handle('customAiProviders:list', async (): Promise<CustomAiProviderConfig[]> => {
    return readProviders()
  })

  ipcMain.handle(
    'customAiProviders:upsert',
    async (_event, rawInput: unknown): Promise<CustomAiProviderConfig[]> => {
      const normalized = normalizeProvider({
        ...(rawInput && typeof rawInput === 'object' ? (rawInput as CustomAiProviderInput) : {}),
        updatedAt: Date.now()
      })
      if (!normalized) {
        throw new Error('请填写完整的自定义 AI 名称和接口地址')
      }
      const existing = await readProviders()
      const next = existing.some((item) => item.id === normalized.id)
        ? existing.map((item) => (item.id === normalized.id ? normalized : item))
        : [normalized, ...existing]
      await writeProviders(next)
      return next
    }
  )

  ipcMain.handle(
    'customAiProviders:remove',
    async (_event, rawId: unknown): Promise<CustomAiProviderConfig[]> => {
      const id = typeof rawId === 'string' ? rawId.trim() : ''
      const existing = await readProviders()
      if (!id) {
        return existing
      }
      const next = existing.filter((item) => item.id !== id)
      await writeProviders(next)
      return next
    }
  )

  ipcMain.handle(
    'customAiProviders:testConnection',
    async (_event, rawReq: unknown): Promise<CustomAiConnectivityTestResult> => {
      return testCustomAiProviderConnection(rawReq)
    }
  )
}
