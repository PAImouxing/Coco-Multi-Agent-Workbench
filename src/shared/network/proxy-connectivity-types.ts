export type ProxyConnectivityTestRequest = {
  httpProxyUrl?: string
  httpProxyBypassRules?: string
}

export type ProxyConnectivityTestResult = {
  ok: boolean
  mode: 'configured' | 'system'
  egressIp: string | null
  latencyMs: number | null
  endpoint: string | null
  error: string | null
}
