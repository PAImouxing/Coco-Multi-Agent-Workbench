import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { acpErrorDataWords, type AcpAgentError } from '../acp/transport/acp-errors'

const LOOPBACK_NO_PROXY_HOSTS = ['127.0.0.1', 'localhost', '::1']

export type GeminiDesktopInstallProbe = {
  installed: boolean
  detectedPath?: string
  platform: NodeJS.Platform
}

function readCaseInsensitiveEnv(
  env: Readonly<Record<string, string | undefined>>,
  upper: string,
  lower: string
): string | undefined {
  const value = env[upper]?.trim() || env[lower]?.trim()
  return value ? value : undefined
}

/**
 * Propagate configured or inherited HTTP(S)/ALL proxy variables symmetrically (upper & lower case)
 * into Gemini CLI's launch env without overwriting explicit user overrides.
 */
export function applyGeminiCliProxyEnvironment(
  env: Record<string, string>,
  inherited: NodeJS.ProcessEnv = process.env
): void {
  const proxyPairs: readonly [string, string][] = [
    ['HTTPS_PROXY', 'https_proxy'],
    ['HTTP_PROXY', 'http_proxy'],
    ['ALL_PROXY', 'all_proxy']
  ]

  let hasAnyProxy = false
  for (const [upper, lower] of proxyPairs) {
    const resolved =
      readCaseInsensitiveEnv(env, upper, lower) ?? readCaseInsensitiveEnv(inherited, upper, lower)
    if (resolved) {
      env[upper] = resolved
      env[lower] = resolved
      hasAnyProxy = true
    }
  }

  if (!hasAnyProxy) {
    return
  }

  const existingNoProxy = [env.NO_PROXY, env.no_proxy, inherited.NO_PROXY, inherited.no_proxy]
    .flatMap((value) => (value ?? '').split(','))
    .map((entry) => entry.trim())
    .filter(Boolean)

  const mergedNoProxy = [...new Set([...existingNoProxy, ...LOOPBACK_NO_PROXY_HOSTS])].join(',')
  env.NO_PROXY = mergedNoProxy
  env.no_proxy = mergedNoProxy
}

const PERSONAL_OR_REGION_LIMIT_RE =
  /\b(403|PERMISSION_DENIED|CONSUMER_INVALID|FAILED_PRECONDITION|USER_LOCATION_NOT_SUPPORTED)\b|not available in your (country|region)|personal account|code assist.*(disabled|deprecated|discontinued|ineligible)|eligibility/i
const AUTH_MISSING_OR_INVALID_RE =
  /\b(401|UNAUTHENTICATED|API_KEY_INVALID)\b|not signed in|login required|authentication required|invalid api key|missing.*api.?key|GEMINI_API_KEY/i
const NETWORK_OR_PROXY_RE =
  /ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR_|fetch failed|socket hang up|network error|proxy|TLS|certificate/i
const RATE_LIMIT_RE = /\b(429|RESOURCE_EXHAUSTED)\b|rate limit|quota exceeded/i

function extractRawGeminiErrorText(error: AcpAgentError): string {
  const parts = [error.message, acpErrorDataWords(error.data)]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
  const deduped = [...new Set(parts)]
  const joined = deduped.join(' — ')
  return joined.length > 420 ? `${joined.slice(0, 417)}...` : joined
}

/**
 * Preserve the real underlying Gemini CLI error text while attaching concise actionable guidance
 * so users are never left guessing when personal accounts, keys, or proxies fail.
 */
export function formatGeminiCliPromptErrorDetail(error: AcpAgentError): string | undefined {
  const raw = extractRawGeminiErrorText(error)
  if (!raw) {
    return undefined
  }
  if (PERSONAL_OR_REGION_LIMIT_RE.test(raw)) {
    return `Gemini CLI 账号/地区受限（${raw}）。建议切换至 Google Gemini 官方 API 直连或 Antigravity。`
  }
  if (AUTH_MISSING_OR_INVALID_RE.test(raw)) {
    return `Gemini CLI 鉴权失败或缺少密钥（${raw}）。请重新登录或切换至 Google Gemini 官方 API 直连。`
  }
  if (NETWORK_OR_PROXY_RE.test(raw)) {
    return `Gemini CLI 网络或代理连接异常（${raw}）。请检查代理配置，或切换至 Google Gemini 官方 API 直连。`
  }
  if (RATE_LIMIT_RE.test(raw)) {
    return `Gemini CLI 触发上游频率/配额限制（${raw}）。可稍后重试，或切换至 Google Gemini 官方 API 直连 / Antigravity。`
  }
  return raw
}

export function isGeminiCliAuthError(error: AcpAgentError): boolean {
  const raw = extractRawGeminiErrorText(error)
  return AUTH_MISSING_OR_INVALID_RE.test(raw)
}

async function defaultPathExists(candidatePath: string): Promise<boolean> {
  try {
    await access(candidatePath)
    return true
  } catch {
    return false
  }
}

/**
 * Read-only local installation probe for official Windows Gemini desktop app.
 * Never launches processes, never reads cookies/tokens, and never throws on clean Windows.
 */
export async function detectWindowsGeminiDesktopInstalled(options?: {
  platform?: NodeJS.Platform
  env?: Readonly<Record<string, string | undefined>>
  pathExists?: (candidatePath: string) => boolean | Promise<boolean>
}): Promise<GeminiDesktopInstallProbe> {
  const platform = options?.platform ?? process.platform
  if (platform !== 'win32') {
    return { installed: false, platform }
  }
  const env = options?.env ?? process.env
  const pathExists = options?.pathExists ?? defaultPathExists
  const localAppData = env.LOCALAPPDATA?.trim()
  const programFiles = env.ProgramFiles?.trim() || env.PROGRAMFILES?.trim()

  const candidates = [
    localAppData ? join(localAppData, 'Programs', 'Gemini', 'Gemini.exe') : null,
    localAppData ? join(localAppData, 'Google', 'Gemini', 'Gemini.exe') : null,
    localAppData ? join(localAppData, 'Gemini', 'Gemini.exe') : null,
    programFiles ? join(programFiles, 'Google', 'Gemini', 'Gemini.exe') : null,
    programFiles ? join(programFiles, 'Gemini', 'Gemini.exe') : null
  ].filter((item): item is string => Boolean(item))

  for (const candidate of candidates) {
    try {
      if (await pathExists(candidate)) {
        return { installed: true, detectedPath: candidate, platform }
      }
    } catch {
      // Ignore inaccessible directories on locked-down Windows profiles.
    }
  }
  return { installed: false, platform }
}
