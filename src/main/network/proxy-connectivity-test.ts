import { session } from 'electron'
import { normalizeProxyBypassRules, normalizeProxyUrl } from '../../shared/network/network-proxy'
import type {
  ProxyConnectivityTestRequest,
  ProxyConnectivityTestResult
} from '../../shared/network/proxy-connectivity-types'
import {
  clearElectronProxyCredentialsForSession,
  separateElectronProxyCredentials,
  setElectronProxyCredentialsForSession
} from './electron-proxy-credentials'

const EGRESS_IP_ENDPOINTS = ['https://api.ipify.org?format=json', 'https://ifconfig.me/ip'] as const

const PROBE_TIMEOUT_MS = 8_000
const IPV4_OR_IPV6_RE = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-fA-F:]{3,45})$/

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
  endpoint: string
): Promise<{ ip: string; latencyMs: number }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  const startedAt = Date.now()
  try {
    const response = await probeSession.fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json, text/plain' },
      signal: controller.signal
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const text = await response.text()
    const ip = parseEgressIpFromResponse(text)
    if (!ip) {
      throw new Error('未能从探测响应中解析出出口 IP')
    }
    return { ip, latencyMs: Math.max(1, Date.now() - startedAt) }
  } finally {
    clearTimeout(timer)
  }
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
  const probeSession = session.fromPartition(`coco-proxy-probe-${Date.now()}`, { cache: false })

  try {
    if (mode === 'configured') {
      const { proxyRules, credentials } = separateElectronProxyCredentials(normalizedUrl.value)
      if (credentials) {
        setElectronProxyCredentialsForSession(probeSession, credentials)
      }
      await probeSession.setProxy({
        mode: 'fixed_servers',
        proxyRules,
        proxyBypassRules: bypassRules || '<local>'
      })
    } else {
      await probeSession.setProxy({ mode: 'system' })
    }

    let lastError = '无法连接到出口 IP 探测服务'
    for (const endpoint of EGRESS_IP_ENDPOINTS) {
      try {
        const { ip, latencyMs } = await probeEndpointWithSession(probeSession, endpoint)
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
      }
    }

    return {
      ok: false,
      mode,
      egressIp: null,
      latencyMs: null,
      endpoint: null,
      error: lastError
    }
  } finally {
    clearElectronProxyCredentialsForSession(probeSession)
    await probeSession.closeAllConnections().catch(() => {})
  }
}
