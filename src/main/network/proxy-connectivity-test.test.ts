import { describe, expect, it } from 'vitest'
import { parseEgressIpFromResponse } from './proxy-connectivity-test'

describe('parseEgressIpFromResponse', () => {
  it('parses IPv4 and IPv6 from JSON responses', () => {
    expect(parseEgressIpFromResponse('{"ip":"203.0.113.42"}')).toBe('203.0.113.42')
    expect(parseEgressIpFromResponse('{"ip":"2001:db8::1"}')).toBe('2001:db8::1')
  })

  it('parses plain text responses and rejects HTML or malformed payloads', () => {
    expect(parseEgressIpFromResponse('198.51.100.8\n')).toBe('198.51.100.8')
    expect(parseEgressIpFromResponse('<html>502 Bad Gateway</html>')).toBeNull()
    expect(parseEgressIpFromResponse('{"ip":"not-an-ip"}')).toBeNull()
    expect(parseEgressIpFromResponse('   ')).toBeNull()
  })
})
