import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import {
  isBlockedRemoteTargetIp,
  isIpLiteralHostname,
  isLoopbackHostname,
  validateCustomApiRequestUrl
} from '../../shared/api-tokens/custom-api-url-policy'
import { fetchPinnedDirectTarget, type PinnedTargetAddress } from './custom-api-pinned-http'
import { fetchPinnedHttpProxyTarget, type PinnedProxyEndpoint } from './custom-api-pinned-proxy'

export type CustomApiTransportFetch = (input: string, init?: RequestInit) => Promise<Response>

export type CustomApiPinnedTransportFetch = (
  input: string,
  init: RequestInit | undefined,
  pinned: PinnedTargetAddress | null
) => Promise<Response>

export type CustomApiPinnedProxyTransportFetch = (
  input: string,
  init: RequestInit | undefined,
  proxy: PinnedProxyEndpoint,
  pinned: PinnedTargetAddress
) => Promise<Response>

export type CustomApiDnsLookup = (
  hostname: string
) => Promise<readonly { address: string; family?: number }[]>

export type CustomApiProxyResolver = (url: string) => Promise<string>

export function resolveElectronSessionProxy(
  getSession: () => { resolveProxy: (url: string) => Promise<string> } | null
): CustomApiProxyResolver {
  return async (url: string) => {
    const sess = getSession()
    if (!sess) {
      throw new Error('网络会话尚未就绪，无法确认代理路由。')
    }
    return sess.resolveProxy(url)
  }
}

export type GuardedCustomApiFetchOptions = {
  /** 测试注入的底层 fetch（仅用于无代理直连测试；生产代理路径禁止走无目标 IP 锁定的 baseFetch）。 */
  baseFetch: CustomApiTransportFetch
  /** 直连路径使用的锁定目标 IP 传输器（默认 Node pinned http/https，将已授权 IP 直接绑定至 socket）。 */
  directTransport?: CustomApiPinnedTransportFetch
  /** 代理路径使用的锁定目标 IP 隧道传输器（默认经 HTTP CONNECT 向代理发送已授权 IP + TLS SNI）。 */
  proxyTransport?: CustomApiPinnedProxyTransportFetch
  /** 启用生产默认固定 IP 直连与固定 IP 代理隧道传输器。 */
  usePinnedDirectByDefault?: boolean
  dnsLookup?: CustomApiDnsLookup
  resolveProxy?: CustomApiProxyResolver
  /** 生产环境默认强制执行 DNS 目标 IP 校验；显式注入 dnsLookup 时强制启用。 */
  enforceDnsCheck?: boolean
}

const defaultDnsLookup: CustomApiDnsLookup = async (hostname) =>
  lookup(hostname, { all: true, verbatim: true })

type ProxyRouteResolution =
  | { kind: 'direct' }
  | { kind: 'pinned-http-proxy'; proxy: PinnedProxyEndpoint }
  | { kind: 'unknown'; error: string }

const PROXY_DIRECTIVE_RE = /^(PROXY|HTTP|HTTPS|SOCKS|SOCKS4|SOCKS5)\s+([^\s;]+)$/i
const IPV6_PROXY_HOSTPORT_RE = /^\[([0-9a-fA-F:]+)\](?::([1-9]\d{0,4}))?$/
const HOST_PROXY_HOSTPORT_RE =
  /^([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*)(?::([1-9]\d{0,4}))?$/
const BLOCKED_PROXY_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
  'instance-data.ec2.internal'
])

function parsePinnedHttpProxyEndpoint(
  scheme: 'PROXY' | 'HTTP',
  endpoint: string
): PinnedProxyEndpoint | null {
  const trimmed = endpoint.trim()
  if (!trimmed || /[/?@#\\\s]/.test(trimmed)) {
    return null
  }
  const ipv6Match = IPV6_PROXY_HOSTPORT_RE.exec(trimmed)
  if (ipv6Match) {
    const host = ipv6Match[1].toLowerCase()
    if (isIP(host) !== 6) {
      return null
    }
    const port = ipv6Match[2] ? Number.parseInt(ipv6Match[2], 10) : 80
    return port >= 1 && port <= 65535 ? { scheme, host, port } : null
  }
  const hostMatch = HOST_PROXY_HOSTPORT_RE.exec(trimmed)
  if (!hostMatch) {
    return null
  }
  const host = hostMatch[1].toLowerCase()
  if (BLOCKED_PROXY_HOSTS.has(host)) {
    return null
  }
  if (/^\d+(?:\.\d+)*$/.test(host) && isIP(host) !== 4) {
    return null
  }
  const port = hostMatch[2] ? Number.parseInt(hostMatch[2], 10) : 80
  return port >= 1 && port <= 65535 ? { scheme, host, port } : null
}

async function resolveProxyRoute(
  url: string,
  resolveProxy?: CustomApiProxyResolver
): Promise<ProxyRouteResolution> {
  if (!resolveProxy) {
    return { kind: 'direct' }
  }
  let raw: unknown
  try {
    raw = await resolveProxy(url)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { kind: 'unknown', error: `代理路由解析失败，为防范连接策略绕过已拒绝请求：${detail}` }
  }
  if (typeof raw !== 'string' || !raw.trim()) {
    return { kind: 'unknown', error: '代理路由返回空结果，无法确认目标传输通道，已拒绝发起连接。' }
  }
  const segments = raw
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
  if (segments.length === 0) {
    return { kind: 'unknown', error: '代理路由指令为空，已拒绝发起连接。' }
  }
  // 严格校验整条 PAC 链合法性，并按系统原始优先级采用首条路由（不越过首条 DIRECT）
  let primaryRoute: ProxyRouteResolution | null = null
  for (const segment of segments) {
    if (segment.toUpperCase() === 'DIRECT') {
      primaryRoute ??= { kind: 'direct' }
      continue
    }
    const match = PROXY_DIRECTIVE_RE.exec(segment)
    if (!match) {
      return {
        kind: 'unknown',
        error: '代理路由返回了无法识别的指令，已按保守策略拒绝发起连接。'
      }
    }
    const upperScheme = match[1].toUpperCase()
    if (upperScheme !== 'PROXY' && upperScheme !== 'HTTP') {
      return {
        kind: 'unknown',
        error: `代理协议 ${upperScheme} 无法锁定远端目标 IP，为防范 SSRF 与 DNS 重绑定已拒绝请求；请改用直连或标准 HTTP 代理。`
      }
    }
    const parsedProxy = parsePinnedHttpProxyEndpoint(upperScheme, match[2])
    if (!parsedProxy) {
      return {
        kind: 'unknown',
        error: '代理端点格式无效或命中受限主机，已按保守策略拒绝发起连接。'
      }
    }
    primaryRoute ??= { kind: 'pinned-http-proxy', proxy: parsedProxy }
  }
  return primaryRoute ?? { kind: 'unknown', error: '代理路由指令为空，已拒绝发起连接。' }
}

function toPinnedTarget(record: { address: string; family?: number }): PinnedTargetAddress | null {
  const bare = record.address.trim().replace(/^\[|\]$/g, '')
  const detected = isIP(bare)
  if (detected === 4 || detected === 6) {
    return { address: bare, family: detected }
  }
  return record.family === 4 || record.family === 6
    ? { address: bare, family: record.family }
    : null
}

/**
 * 统一传输边界守门：
 * 1. 静态校验完整请求 URL（HTTPS、无凭据/敏感 query、禁私网/元数据字面量主机）。
 * 2. 对非回环远程域名解析全部 IP 并逐一核验，直连路径将已授权 IP 锁定到直连 socket（消除二次 DNS 重绑定）。
 * 3. 代理路径仅放行支持目标 IP 锁定的 HTTP CONNECT 隧道（向代理直接发送已授权 IP + TLS SNI），无法锁定目标的代理通道一律 fail-closed 拒绝。
 */
export function createGuardedCustomApiFetch(
  options: GuardedCustomApiFetchOptions
): CustomApiTransportFetch {
  const { baseFetch, dnsLookup, resolveProxy } = options
  const enforceDnsCheck = options.enforceDnsCheck ?? Boolean(dnsLookup)
  const lookupImpl = dnsLookup ?? defaultDnsLookup
  const directTransport =
    options.directTransport ?? (options.usePinnedDirectByDefault ? fetchPinnedDirectTarget : null)
  const proxyTransport =
    options.proxyTransport ?? (options.usePinnedDirectByDefault ? fetchPinnedHttpProxyTarget : null)

  return async (input: string, init?: RequestInit): Promise<Response> => {
    const validated = validateCustomApiRequestUrl(input)
    if (!validated.ok) {
      throw new Error(validated.error)
    }

    const parsed = new URL(validated.normalizedUrl)
    const host = parsed.hostname.toLowerCase()
    const route = await resolveProxyRoute(validated.normalizedUrl, resolveProxy)
    if (route.kind === 'unknown') {
      throw new Error(route.error)
    }
    let pinnedTarget: PinnedTargetAddress | null = null

    if (enforceDnsCheck && !isLoopbackHostname(host) && !isIpLiteralHostname(host)) {
      let records: readonly { address: string; family?: number }[]
      try {
        records = await lookupImpl(host)
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        throw new Error(`目标主机域名解析失败，已拒绝发起连接：${detail}`)
      }
      if (records.length === 0) {
        throw new Error('目标主机未解析到有效网络地址，已拒绝发起连接。')
      }
      for (const record of records) {
        if (isBlockedRemoteTargetIp(record.address)) {
          throw new Error('目标主机解析到内网、回环或云元数据地址，已按 SSRF 策略拦截连接。')
        }
      }
      pinnedTarget = toPinnedTarget(records[0])
      if (!pinnedTarget) {
        throw new Error('无法锁定目标主机的合法网络地址，已按保守策略拒绝发起连接。')
      }
    } else if (isIpLiteralHostname(host)) {
      pinnedTarget = toPinnedTarget({ address: host })
    }

    const guardedInit: RequestInit = { ...init, redirect: 'error' }
    let res: Response
    if (route.kind === 'pinned-http-proxy') {
      if (isLoopbackHostname(host)) {
        throw new Error('本机回环接口禁止通过代理转发，请将本地地址加入代理绕过列表或改用直连。')
      }
      if (!pinnedTarget) {
        throw new Error('代理通道未能获得已校验的远端目标 IP，已按保守策略拒绝发起连接。')
      }
      if (!proxyTransport) {
        throw new Error(
          '当前运行通道不支持代理目标 IP 锁定，为防范 SSRF 与 DNS 重绑定已拒绝发起连接。'
        )
      }
      res = await proxyTransport(validated.normalizedUrl, guardedInit, route.proxy, pinnedTarget)
    } else {
      res = directTransport
        ? await directTransport(validated.normalizedUrl, guardedInit, pinnedTarget)
        : await baseFetch(validated.normalizedUrl, guardedInit)
    }

    if (res.status >= 300 && res.status < 400) {
      void res.body?.cancel().catch(() => undefined)
      throw new Error(`为防范 SSRF 重定向跳转，已拦截上游 HTTP ${res.status} 重定向响应。`)
    }
    return res
  }
}
