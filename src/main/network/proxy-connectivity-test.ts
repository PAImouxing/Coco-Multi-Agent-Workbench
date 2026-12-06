import { net, session } from 'electron'
import { normalizeProxyBypassRules, normalizeProxyUrl } from '../../shared/network/network-proxy'
import type {
  ProxyConnectivityTestRequest,
  ProxyConnectivityTestResult
} from '../../shared/network/proxy-connectivity-types'
import {
  clearActiveProxyProbeCredentials,
  clearElectronProxyCredentialsForSession,
  separateElectronProxyCredentials,
  setActiveProxyProbeCredentials,
  setElectronProxyCredentialsForSession,
  type ElectronProxyCredentials
} from './electron-proxy-credentials'

const EGRESS_IP_ENDPOINTS = [
  'https://api.ipify.org?format=json',
  'https://icanhazip.com',
  'https://ifconfig.me/ip'
] as const

const PROBE_PARTITION = 'coco-proxy-probe'
const PROBE_TIMEOUT_MS = 6_000
const IPV4_OR_IPV6_RE = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-fA-F:]{3,45})$/
const SOCKS_PROTOCOLS = new Set(['socks:', 'socks4:', 'socks5:'])

let probeQueue: Promise<unknown> = Promise.resolve()

function enqueueProbe<T>(task: () => Promise<T>): Promise<T> {
  const next = probeQueue.catch(() => {}).then(task)
  probeQueue = next
  return next
}

export function formatProxyConnectivityError(rawError: string): string {
  const msg = rawError.trim()
  const lower = msg.toLowerCase()
  if (lower.includes('http 407') || lower.includes('err_proxy_auth') || lower.includes('407')) {
    return '代理账号或密码认证失败（HTTP 407），请检查凭据是否正确。'
  }
  if (
    lower.includes('err_proxy_connection_failed') ||
    lower.includes('econnrefused') ||
    lower.includes('err_connection_refused')
  ) {
    return '无法连接到代理服务器，请确认代理已启动且地址与端口正确。'
  }
  if (lower.includes('err_tunnel_connection_failed')) {
    return '代理隧道建立失败，请检查代理节点是否可用或是否支持 HTTPS 转发。'
  }
  if (lower.includes('err_socks_connection_failed')) {
    return 'SOCKS 代理连接失败，请检查代理服务状态与端口。'
  }
  if (lower.includes('err_no_supported_proxies')) {
    return '代理配置无效或当前协议不受支持，请检查代理地址格式。'
  }
  if (lower.includes('err_name_not_resolved')) {
    return '无法解析代理或探测目标域名，请检查网络连接与代理地址。'
  }
  if (
    lower.includes('aborterror') ||
    lower.includes('aborted') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return '连接超时，请检查代理节点是否可用或稍后重试。'
  }
  return msg || '无法连接到出口 IP 探测服务'
}

function isDeterministicProxyFailure(rawError: string): boolean {
  const lower = rawError.toLowerCase()
  return (
    lower.includes('http 407') ||
    lower.includes('err_proxy_auth') ||
    lower.includes('err_proxy_connection_failed') ||
    lower.includes('err_socks_connection_failed') ||
    lower.includes('err_no_supported_proxies') ||
    lower.includes('econnrefused')
  )
}

export function parseEgressIpFromResponse(body: string): string | null {
  const trimmed = body.trim()
  if (!trimmed) {
    return null
  }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { ip?: unknown }
      if (typeof parsed.ip === 'string') {
        const candidate = parsed.ip.trim()
        return IPV4_OR_IPV6_RE.test(candidate) ? candidate : null
      }
    } catch {
      return null
    }
    return null
  }
  const firstLine = trimmed.split(/\r?\n/)[0]?.trim() ?? ''
  return IPV4_OR_IPV6_RE.test(firstLine) ? firstLine : null
}

async function probeEndpointWithSession(
  probeSession: Electron.Session,
  endpoint: string,
  credentials: ElectronProxyCredentials | null
): Promise<{ ip: string; latencyMs: number }> {
  const startedAt = Date.now()
  return new Promise<{ ip: string; latencyMs: number }>((resolve, reject) => {
    const req = net.request({
      method: 'GET',
      url: endpoint,
      session: probeSession
    })
    req.setHeader('Accept', 'application/json, text/plain')

    let settled = false
    let authAttempts = 0
    const finish = (err: Error | null, value?: { ip: string; latencyMs: number }): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      if (err) {
        reject(err)
      } else if (value) {
        resolve(value)
      }
    }

    const timer = setTimeout(() => {
      req.abort()
      finish(new Error('AbortError: proxy connectivity probe timed out'))
    }, PROBE_TIMEOUT_MS)

    req.on('login', (authInfo, callback) => {
      if (authInfo.isProxy && credentials && authAttempts === 0) {
        authAttempts += 1
        callback(credentials.username, credentials.password)
        return
      }
      // Cancel repeated or missing proxy auth challenges so probe fails fast with HTTP 407.
      callback()
      if (authInfo.isProxy) {
        req.abort()
        finish(new Error('HTTP 407'))
      }
    })

    req.on('response', (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      })
      response.on('error', (error) => {
        finish(error instanceof Error ? error : new Error(String(error)))
      })
      response.on('end', () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          finish(new Error(`HTTP ${response.statusCode}`))
          return
        }
        const text = Buffer.concat(chunks).toString('utf8')
        const ip = parseEgressIpFromResponse(text)
        if (!ip) {
          finish(new Error('未能从探测响应中解析出出口 IP'))
          return
        }
        finish(null, { ip, latencyMs: Math.max(1, Date.now() - startedAt) })
      })
    })

    req.on('error', (error) => {
      finish(error instanceof Error ? error : new Error(String(error)))
    })

    req.end()
  })
}

export async function testProxyConnectivity(
  request?: ProxyConnectivityTestRequest
): Promise<ProxyConnectivityTestResult> {
  const normalizedUrl = normalizeProxyUrl(request?.httpProxyUrl)
  if (!normalizedUrl.ok) {
    return {
      ok: false,
      mode: 'configured',
      egressIp: null,
      latencyMs: null,
      endpoint: null,
      error: '代理地址格式无效，请检查协议（http / https / socks5）与端口。'
    }
  }

  const mode = normalizedUrl.value ? 'configured' : 'system'
  const bypassRules = normalizeProxyBypassRules(request?.httpProxyBypassRules)

  if (mode === 'configured') {
    const parsed = new URL(normalizedUrl.value)
    if (SOCKS_PROTOCOLS.has(parsed.protocol) && (parsed.username || parsed.password)) {
      return {
        ok: false,
        mode: 'configured',
        egressIp: null,
        latencyMs: null,
        endpoint: null,
        error:
          'Chromium 原生网络栈暂不支持带账号密码的 SOCKS 代理，请改用 http:// 或 https:// 代理，或使用本地无密码 SOCKS5 转发。'
      }
    }
  }

  return enqueueProbe(async () => {
    const probeSession = session.fromPartition(PROBE_PARTITION, { cache: false })
    let probeCredentials: ElectronProxyCredentials | null = null
    try {
      if (mode === 'configured') {
        const { proxyRules, credentials } = separateElectronProxyCredentials(normalizedUrl.value)
        probeCredentials = credentials
        setElectronProxyCredentialsForSession(probeSession, credentials)
        setActiveProxyProbeCredentials(credentials, 1)
        await probeSession.setProxy({
          mode: 'fixed_servers',
          proxyRules,
          proxyBypassRules: bypassRules || '<local>'
        })
      } else {
        setElectronProxyCredentialsForSession(probeSession, null)
        clearActiveProxyProbeCredentials()
        await probeSession.setProxy({ mode: 'system' })
      }
      await probeSession.closeAllConnections().catch(() => {})

      let lastError = '无法连接到出口 IP 探测服务'
      for (const endpoint of EGRESS_IP_ENDPOINTS) {
        try {
          const { ip, latencyMs } = await probeEndpointWithSession(
            probeSession,
            endpoint,
            probeCredentials
          )
          return {
            ok: true,
            mode,
            egressIp: ip,
            latencyMs,
            endpoint,
            error: null
          }
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err)
          if (isDeterministicProxyFailure(lastError)) {
            break
          }
        }
      }

      return {
        ok: false,
        mode,
        egressIp: null,
        latencyMs: null,
        endpoint: null,
        error: formatProxyConnectivityError(lastError)
      }
    } finally {
      clearActiveProxyProbeCredentials()
      clearElectronProxyCredentialsForSession(probeSession)
      await probeSession.closeAllConnections().catch(() => {})
    }
  })
}
