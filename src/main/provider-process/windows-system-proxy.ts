import { runProcess } from '@orca/process-host'

const INTERNET_SETTINGS_REG_KEY =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
const REG_QUERY_TIMEOUT_MS = 2_000
const PROXY_CACHE_TTL_MS = 5 * 60 * 1_000
const DEFAULT_NO_PROXY = 'localhost,127.0.0.1,::1'
const EXPLICIT_PROXY_ENV_KEYS = [
  'HTTP_PROXY',
  'http_proxy',
  'HTTPS_PROXY',
  'https_proxy',
  'ALL_PROXY',
  'all_proxy'
] as const
const ALLOWED_PROXY_PROTOCOLS = new Set(['http:', 'https:', 'socks:', 'socks4:', 'socks5:'])

let cachedProxyUrl: string | null = null
let cacheExpiresAt = 0
let inflightPrime: Promise<string | null> | null = null

function normalizeProxyCandidate(raw: string, defaultScheme = 'http'): string | null {
  const trimmed = raw.trim()
  if (!trimmed || /\s/.test(trimmed)) {
    return null
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `${defaultScheme}://${trimmed}`
  try {
    const parsed = new URL(withScheme)
    if (!ALLOWED_PROXY_PROTOCOLS.has(parsed.protocol) || !parsed.hostname) {
      return null
    }
    const serialized = parsed.toString()
    return parsed.pathname === '/' && !parsed.search && !parsed.hash
      ? serialized.slice(0, -1)
      : serialized
  } catch {
    return null
  }
}

/**
 * Parse `reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings"` output
 * and return a normalized proxy URL when WinINET proxy is enabled, or `null` otherwise.
 */
export function parseWindowsInternetSettingsProxy(regOutput: string): string | null {
  const enableMatch = regOutput.match(/^\s*ProxyEnable\s+REG_DWORD\s+(0x[0-9a-f]+|\d+)\s*$/im)
  if (!enableMatch || Number(enableMatch[1]) !== 1) {
    return null
  }
  const serverMatch = regOutput.match(/^\s*ProxyServer\s+REG_SZ\s+(.+?)\s*$/im)
  const rawServer = serverMatch?.[1]?.trim() ?? ''
  if (!rawServer) {
    return null
  }

  if (!rawServer.includes('=')) {
    return normalizeProxyCandidate(rawServer)
  }

  const byProtocol = new Map<string, string>()
  for (const entry of rawServer.split(';')) {
    const eqIndex = entry.indexOf('=')
    if (eqIndex <= 0) {
      continue
    }
    const key = entry.slice(0, eqIndex).trim().toLowerCase()
    const value = entry.slice(eqIndex + 1).trim()
    if (key && value) {
      byProtocol.set(key, value)
    }
  }

  // WinINET `https=host:port` specifies an HTTP CONNECT proxy for HTTPS traffic, not a TLS proxy.
  for (const key of ['https', 'http'] as const) {
    const candidate = byProtocol.get(key)
    if (candidate) {
      const normalized = normalizeProxyCandidate(candidate, 'http')
      if (normalized) {
        return normalized
      }
    }
  }
  const socks = byProtocol.get('socks') ?? byProtocol.get('socks5')
  return socks ? normalizeProxyCandidate(socks, 'socks5') : null
}

/**
 * Warm the in-memory Windows system proxy cache asynchronously via `reg query` (fail-open).
 */
export async function primeWindowsSystemProxyCache(): Promise<string | null> {
  if (process.platform !== 'win32') {
    return null
  }
  if (Date.now() < cacheExpiresAt) {
    return cachedProxyUrl
  }
  if (inflightPrime) {
    return inflightPrime
  }

  inflightPrime = (async () => {
    try {
      const result = await runProcess({
        program: 'reg',
        args: ['query', INTERNET_SETTINGS_REG_KEY],
        timeoutMs: REG_QUERY_TIMEOUT_MS
      })
      cachedProxyUrl =
        result.code === 0 && !result.timedOut
          ? parseWindowsInternetSettingsProxy(result.stdout)
          : null
    } catch {
      cachedProxyUrl = null
    } finally {
      cacheExpiresAt = Date.now() + PROXY_CACHE_TTL_MS
      inflightPrime = null
    }
    return cachedProxyUrl
  })()

  return inflightPrime
}

/**
 * Inject cached Windows WinINET proxy env vars into provider child processes only when no
 * explicit proxy env var is already set.
 */
export function applyWindowsSystemProxyFallback(
  childEnv: NodeJS.ProcessEnv,
  cachedProxy?: string | null
): void {
  if (EXPLICIT_PROXY_ENV_KEYS.some((key) => Boolean(childEnv[key]?.trim()))) {
    return
  }
  const proxyUrl =
    cachedProxy !== undefined ? cachedProxy : Date.now() < cacheExpiresAt ? cachedProxyUrl : null
  if (!proxyUrl) {
    return
  }
  childEnv.HTTP_PROXY = proxyUrl
  childEnv.HTTPS_PROXY = proxyUrl
  childEnv.ALL_PROXY = proxyUrl
  if (!childEnv.NO_PROXY?.trim() && !childEnv.no_proxy?.trim()) {
    childEnv.NO_PROXY = DEFAULT_NO_PROXY
  }
  childEnv.NODE_USE_ENV_PROXY = '1'
}
