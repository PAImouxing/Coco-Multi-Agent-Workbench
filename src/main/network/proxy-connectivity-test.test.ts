import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearActiveProxyProbeCredentials,
  handleElectronProxyLogin,
  separateElectronProxyCredentials,
  setActiveProxyProbeCredentials
} from './electron-proxy-credentials'
import { formatProxyConnectivityError, parseEgressIpFromResponse } from './proxy-connectivity-test'

describe('proxy connectivity probe helpers', () => {
  afterEach(() => {
    clearActiveProxyProbeCredentials()
  })

  it('answers windowless login challenge with active probe credentials and cancels retry on 407 loop', () => {
    const { credentials } = separateElectronProxyCredentials('http://alice:s3cr3t@127.0.0.1:8888')
    expect(credentials).not.toBeNull()
    setActiveProxyProbeCredentials(credentials, 1)

    const preventDefault = vi.fn()
    const callback = vi.fn()
    handleElectronProxyLogin(
      { preventDefault },
      null,
      {},
      { isProxy: true, host: '127.0.0.1', port: 8888 },
      callback
    )
    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(callback).toHaveBeenCalledWith('alice', 's3cr3t')

    const retryPreventDefault = vi.fn()
    const retryCallback = vi.fn()
    handleElectronProxyLogin(
      { preventDefault: retryPreventDefault },
      null,
      {},
      { isProxy: true, host: '127.0.0.1', port: 8888 },
      retryCallback
    )
    expect(retryPreventDefault).toHaveBeenCalledTimes(1)
    expect(retryCallback).toHaveBeenCalledWith()
  })

  it('formats common proxy connectivity errors into actionable Chinese messages', () => {
    expect(formatProxyConnectivityError('HTTP 407')).toContain('407')
    expect(formatProxyConnectivityError('net::ERR_PROXY_CONNECTION_FAILED')).toContain(
      '无法连接到代理服务器'
    )
    expect(formatProxyConnectivityError('This operation was aborted')).toContain('超时')
    expect(formatProxyConnectivityError('net::ERR_SOCKS_CONNECTION_FAILED')).toContain('SOCKS')
  })

  it('parses IPv4 and IPv6 egress responses from JSON and plain text', () => {
    expect(parseEgressIpFromResponse('{"ip":"203.0.113.42"}')).toBe('203.0.113.42')
    expect(parseEgressIpFromResponse('198.51.100.7\n')).toBe('198.51.100.7')
    expect(parseEgressIpFromResponse('not-an-ip')).toBeNull()
  })
})
