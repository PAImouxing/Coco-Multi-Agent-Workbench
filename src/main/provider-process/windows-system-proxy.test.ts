import { describe, expect, it } from 'vitest'
import {
  applyWindowsSystemProxyFallback,
  parseWindowsInternetSettingsProxy
} from './windows-system-proxy'

describe('parseWindowsInternetSettingsProxy', () => {
  it('parses enabled host:port proxy and prepends http scheme', () => {
    const regOutput = [
      'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
      '    ProxyEnable    REG_DWORD    0x1',
      '    ProxyServer    REG_SZ    127.0.0.1:10808'
    ].join('\r\n')
    expect(parseWindowsInternetSettingsProxy(regOutput)).toBe('http://127.0.0.1:10808')
  })

  it('preserves explicit http scheme in ProxyServer', () => {
    const regOutput = [
      '    ProxyEnable    REG_DWORD    0x1',
      '    ProxyServer    REG_SZ    http://127.0.0.1:7890'
    ].join('\n')
    expect(parseWindowsInternetSettingsProxy(regOutput)).toBe('http://127.0.0.1:7890')
  })

  it('parses per-protocol ProxyServer entries', () => {
    const regOutput = [
      '    ProxyEnable    REG_DWORD    0x1',
      '    ProxyServer    REG_SZ    http=127.0.0.1:10808;https=127.0.0.1:10808'
    ].join('\n')
    expect(parseWindowsInternetSettingsProxy(regOutput)).toBe('http://127.0.0.1:10808')
  })

  it('returns null when ProxyEnable is disabled, missing, or ProxyServer is malformed', () => {
    expect(
      parseWindowsInternetSettingsProxy(
        '    ProxyEnable    REG_DWORD    0x0\n    ProxyServer    REG_SZ    127.0.0.1:10808'
      )
    ).toBeNull()
    expect(
      parseWindowsInternetSettingsProxy('    ProxyServer    REG_SZ    127.0.0.1:10808')
    ).toBeNull()
    expect(
      parseWindowsInternetSettingsProxy(
        '    ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    not a valid proxy'
      )
    ).toBeNull()
    expect(parseWindowsInternetSettingsProxy('')).toBeNull()
  })
})

describe('applyWindowsSystemProxyFallback', () => {
  it('injects proxy variables when childEnv has no explicit proxy', () => {
    const childEnv: NodeJS.ProcessEnv = { PATH: 'C:\\Windows\\System32' }
    applyWindowsSystemProxyFallback(childEnv, 'http://127.0.0.1:10808')
    expect(childEnv).toEqual({
      PATH: 'C:\\Windows\\System32',
      HTTP_PROXY: 'http://127.0.0.1:10808',
      HTTPS_PROXY: 'http://127.0.0.1:10808',
      ALL_PROXY: 'http://127.0.0.1:10808',
      NO_PROXY: 'localhost,127.0.0.1,::1',
      NODE_USE_ENV_PROXY: '1'
    })
  })

  it('does not override existing HTTP_PROXY or other explicit proxy env vars', () => {
    const childEnv: NodeJS.ProcessEnv = { HTTP_PROXY: 'http://10.0.0.1:8080' }
    applyWindowsSystemProxyFallback(childEnv, 'http://127.0.0.1:10808')
    expect(childEnv).toEqual({ HTTP_PROXY: 'http://10.0.0.1:8080' })
  })

  it('is a no-op when cachedProxy is null', () => {
    const childEnv: NodeJS.ProcessEnv = { PATH: 'C:\\Windows\\System32' }
    applyWindowsSystemProxyFallback(childEnv, null)
    expect(childEnv).toEqual({ PATH: 'C:\\Windows\\System32' })
  })
})
