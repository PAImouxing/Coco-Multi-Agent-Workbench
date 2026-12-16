export type ValidateBaseUrlResult =
  | { ok: true; normalizedUrl: string; origin: string }
  | { ok: false; error: string }

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const BLOCKED_METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
  'instance-data.ec2.internal'
])
const SENSITIVE_QUERY_KEYS = new Set([
  'key',
  'api_key',
  'apikey',
  'token',
  'access_token',
  'secret',
  'authorization',
  'auth'
])

function parseIpv4Octets(host: string): number[] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!match) {
    return null
  }
  const octets = match.slice(1).map((part) => Number.parseInt(part, 10))
  if (octets.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) {
    return []
  }
  return octets
}

function isNonPublicIpv4(
  octets: number[],
  options: { allowLoopback: boolean; allowBenchmarking?: boolean }
): boolean {
  if (octets.length !== 4) {
    return true
  }
  const [a, b, c] = octets
  if (a === 127) {
    return !options.allowLoopback
  }
  if (a === 198 && (b === 18 || b === 19)) {
    return !options.allowBenchmarking
  }
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  )
}

function extractMappedIpv4FromIpv6(bare: string): string | null {
  if (!bare.startsWith('::ffff:')) {
    return null
  }
  const mapped = bare.slice(7)
  if (mapped.includes('.')) {
    return mapped
  }
  const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped)
  if (!hexMatch) {
    return ''
  }
  const hi = Number.parseInt(hexMatch[1], 16)
  const lo = Number.parseInt(hexMatch[2], 16)
  return `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`
}

function isNonPublicIpv6(
  host: string,
  options: { allowLoopback: boolean; allowBenchmarking?: boolean }
): boolean {
  if (!host.includes(':')) {
    return false
  }
  const bare = host
    .replace(/^\[|\]$/g, '')
    .split('%')[0]
    .toLowerCase()
  if (bare === '::1' || bare === '0:0:0:0:0:0:0:1') {
    return !options.allowLoopback
  }
  if (bare === '::' || bare === '0:0:0:0:0:0:0:0') {
    return true
  }
  const mappedIpv4 = extractMappedIpv4FromIpv6(bare)
  if (mappedIpv4 !== null) {
    const octets = parseIpv4Octets(mappedIpv4)
    return octets ? isNonPublicIpv4(octets, options) : true
  }
  return /^(fe[89ab]|fec|fc|fd|ff|64:ff9b:|100:|2001:db8:|2001:0db8:)/i.test(bare)
}

export function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase()
  return LOOPBACK_HOSTS.has(lower) || lower.endsWith('.localhost')
}

export function isIpLiteralHostname(hostname: string): boolean {
  const bare = hostname.trim().replace(/^\[|\]$/g, '')
  return parseIpv4Octets(bare) !== null || bare.includes(':')
}

/** 校验 DNS 解析出来的目标 IP（用于非 loopback 远程主机，禁止重绑定至回环、内网或云元数据地址）。 */
export function isBlockedRemoteTargetIp(address: string): boolean {
  const bare = address.trim().replace(/^\[|\]$/g, '')
  if (!bare) {
    return true
  }
  const octets = parseIpv4Octets(bare)
  if (octets !== null) {
    // 允许 198.18.0.0/15 以兼容常见本机 TUN 代理 fake-ip，仍严格拦截所有私网/回环/元数据段
    return isNonPublicIpv4(octets, { allowLoopback: false, allowBenchmarking: true })
  }
  if (bare.includes(':')) {
    return isNonPublicIpv6(bare, { allowLoopback: false, allowBenchmarking: true })
  }
  return true
}

function isBlockedLiteralHost(host: string): boolean {
  if (!host || BLOCKED_METADATA_HOSTS.has(host)) {
    return true
  }
  const octets = parseIpv4Octets(host)
  if (octets !== null) {
    return isNonPublicIpv4(octets, { allowLoopback: true, allowBenchmarking: false })
  }
  if (host.includes(':')) {
    return isNonPublicIpv6(host, { allowLoopback: true, allowBenchmarking: false })
  }
  return false
}

export function validateCustomApiBaseUrl(rawUrl: string): ValidateBaseUrlResult {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { ok: false, error: '请填写 Base URL 地址。' }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'Base URL 格式无效，请填写合法的 https:// 或本地回环地址。' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Base URL 仅支持 https:// 或本地回环 http:// 地址。' }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Base URL 禁止包含用户名或密码凭据。' }
  }
  if (parsed.search || parsed.hash) {
    return {
      ok: false,
      error: 'Base URL 禁止包含查询参数或片段标识，请通过 API 令牌字段填写密钥。'
    }
  }
  const host = parsed.hostname.toLowerCase()
  if (isBlockedLiteralHost(host)) {
    return { ok: false, error: '为防范内网与元数据 SSRF 风险，已拒绝该目标主机地址。' }
  }
  const loopback = isLoopbackHostname(host)
  if (parsed.protocol === 'http:' && !loopback) {
    return {
      ok: false,
      error: '远程 API 接口必须使用 https://，仅 localhost / 127.0.0.1 / [::1] 允许 http://。'
    }
  }
  const pathname = parsed.pathname.replace(/\/+$/, '')
  return {
    ok: true,
    normalizedUrl: pathname ? `${parsed.origin}${pathname}` : parsed.origin,
    origin: parsed.origin
  }
}

/** 校验最终发往传输层的完整请求 URL（允许合法流式/分页查询参数，仍严禁凭据、敏感参数、非 https 远程与私网/元数据字面量主机）。 */
export function validateCustomApiRequestUrl(rawUrl: string): ValidateBaseUrlResult {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { ok: false, error: '请求地址不能为空。' }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: '请求地址格式无效。' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: '请求地址仅支持 https:// 或本地回环 http://。' }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: '请求地址禁止包含用户名或密码凭据。' }
  }
  if (parsed.hash) {
    return { ok: false, error: '请求地址禁止包含片段标识。' }
  }
  for (const key of parsed.searchParams.keys()) {
    if (SENSITIVE_QUERY_KEYS.has(key.trim().toLowerCase())) {
      return { ok: false, error: '请求地址查询参数禁止包含密钥或认证令牌字段。' }
    }
  }
  const host = parsed.hostname.toLowerCase()
  if (isBlockedLiteralHost(host)) {
    return { ok: false, error: '为防范内网与元数据 SSRF 风险，已拒绝该目标主机地址。' }
  }
  if (parsed.protocol === 'http:' && !isLoopbackHostname(host)) {
    return {
      ok: false,
      error: '远程 API 接口必须使用 https://，仅 localhost / 127.0.0.1 / [::1] 允许 http://。'
    }
  }
  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    origin: parsed.origin
  }
}

export function sanitizeSummaryBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return ''
  }
  const validated = validateCustomApiBaseUrl(trimmed)
  return validated.ok ? validated.normalizedUrl : ''
}

/** 用于未迁移旧记录提示条的安全地址摘要：仅展示 scheme + host（剥离凭据、路径、查询串与片段），异常地址返回空字符串。 */
export function sanitizeDisplayBaseUrlForNotice(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return ''
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return ''
    }
    if (!parsed.host) {
      return ''
    }
    return `${parsed.protocol}//${parsed.host}`
  } catch {
    return ''
  }
}

export const API_ENDPOINT_FINGERPRINT_PREFIX = 'v2|'

export function buildApiEndpointFingerprint(provider: string, rawBaseUrl: string): string {
  const validated = validateCustomApiBaseUrl(rawBaseUrl)
  if (validated.ok) {
    return `${API_ENDPOINT_FINGERPRINT_PREFIX}${provider}|${validated.normalizedUrl}`
  }
  try {
    const parsed = new URL(rawBaseUrl.trim())
    const pathname = parsed.pathname.replace(/\/+$/, '')
    return `${API_ENDPOINT_FINGERPRINT_PREFIX}${provider}|${pathname ? `${parsed.origin}${pathname}` : parsed.origin}`
  } catch {
    return `${API_ENDPOINT_FINGERPRINT_PREFIX}${provider}|${rawBaseUrl.trim()}`
  }
}
