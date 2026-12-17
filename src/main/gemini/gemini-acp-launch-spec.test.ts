import { describe, expect, it } from 'vitest'
import { acpLaunchSpecFor } from '../acp/launch/acp-launch-registry'
import { AcpAgentError } from '../acp/transport/acp-errors'
import { isNativeChatAgent } from '../../shared/agent-launch/permissions/agent-chat-permission-support'
import { isTuiAgent } from '../../shared/agent-launch/catalog/tui-agent-config'
import {
  applyGeminiCliProxyEnvironment,
  detectWindowsGeminiDesktopInstalled,
  formatGeminiCliPromptErrorDetail,
  isGeminiCliAuthError
} from './gemini-cli-proxy-and-diagnostics'

describe('GEMINI_LAUNCH_SPEC', () => {
  it('registers official gemini CLI as a first-class native ACP chat agent', () => {
    expect(isTuiAgent('gemini')).toBe(true)
    expect(isNativeChatAgent('gemini')).toBe(true)

    const spec = acpLaunchSpecFor('gemini')
    expect(spec).not.toBeNull()
    expect(spec?.command).toBe('gemini')
    expect(spec?.args({ fullAccess: false, pluginDirs: [] })).toEqual(['--acp'])
    expect(spec?.permissionModeConfig).toBeUndefined()
    expect(spec?.scrubEnvironment).toBeTypeOf('function')
    expect(spec?.dialect.promptErrorDetail).toBe(formatGeminiCliPromptErrorDetail)
    expect(spec?.dialect.authenticationRequired).toBe(isGeminiCliAuthError)
  })

  it('propagates proxy env symmetrically without overriding explicit user proxy and preserves loopback NO_PROXY', () => {
    const env: Record<string, string> = {
      http_proxy: 'http://127.0.0.1:7890'
    }
    const inherited: NodeJS.ProcessEnv = {
      HTTPS_PROXY: 'http://127.0.0.1:10810',
      HTTP_PROXY: 'http://127.0.0.1:9999',
      NO_PROXY: 'internal.corp'
    }

    applyGeminiCliProxyEnvironment(env, inherited)

    expect(env.HTTP_PROXY).toBe('http://127.0.0.1:7890')
    expect(env.http_proxy).toBe('http://127.0.0.1:7890')
    expect(env.HTTPS_PROXY).toBe('http://127.0.0.1:10810')
    expect(env.https_proxy).toBe('http://127.0.0.1:10810')
    expect(env.NO_PROXY).toContain('internal.corp')
    expect(env.NO_PROXY).toContain('127.0.0.1')
    expect(env.NO_PROXY).toContain('localhost')
    expect(env.no_proxy).toBe(env.NO_PROXY)
  })

  it('leaves environment untouched when neither env nor inherited configures a proxy', () => {
    const env: Record<string, string> = { PATH: '/usr/bin' }
    applyGeminiCliProxyEnvironment(env, {})
    expect(env).toEqual({ PATH: '/usr/bin' })
  })

  it('surfaces real Gemini CLI failure reasons with actionable guidance', () => {
    const regionErr = new AcpAgentError(
      -32000,
      'PERMISSION_DENIED: User location is not supported for this personal account'
    )
    const regionDetail = formatGeminiCliPromptErrorDetail(regionErr)
    expect(regionDetail).toContain('账号/地区受限')
    expect(regionDetail).toContain('PERMISSION_DENIED')
    expect(regionDetail).toContain('Google Gemini 官方 API 直连')

    const authErr = new AcpAgentError(-32000, '401 UNAUTHENTICATED: missing GEMINI_API_KEY')
    expect(isGeminiCliAuthError(authErr)).toBe(true)
    expect(formatGeminiCliPromptErrorDetail(authErr)).toContain('鉴权失败或缺少密钥')

    const proxyErr = new AcpAgentError(-32000, 'fetch failed: ECONNREFUSED 127.0.0.1:10810')
    expect(isGeminiCliAuthError(proxyErr)).toBe(false)
    expect(formatGeminiCliPromptErrorDetail(proxyErr)).toContain('网络或代理连接异常')

    const rateErr = new AcpAgentError(-32000, '429 RESOURCE_EXHAUSTED: quota exceeded')
    expect(formatGeminiCliPromptErrorDetail(rateErr)).toContain('频率/配额限制')

    const unknownErr = new AcpAgentError(-32000, 'unexpected upstream payload')
    expect(formatGeminiCliPromptErrorDetail(unknownErr)).toBe('unexpected upstream payload')
  })

  it('performs read-only Windows Gemini desktop installation probe safely on clean machines', async () => {
    expect(
      await detectWindowsGeminiDesktopInstalled({
        platform: 'darwin',
        env: {},
        pathExists: () => true
      })
    ).toEqual({ installed: false, platform: 'darwin' })

    expect(
      await detectWindowsGeminiDesktopInstalled({
        platform: 'win32',
        env: {},
        pathExists: () => false
      })
    ).toEqual({ installed: false, platform: 'win32' })

    const found = await detectWindowsGeminiDesktopInstalled({
      platform: 'win32',
      env: { LOCALAPPDATA: 'C:\\Users\\Alice\\AppData\\Local' },
      pathExists: (candidate) => candidate.includes('Programs') && candidate.endsWith('Gemini.exe')
    })
    expect(found.installed).toBe(true)
    expect(found.detectedPath).toContain('Gemini.exe')

    expect(
      await detectWindowsGeminiDesktopInstalled({
        platform: 'win32',
        env: { LOCALAPPDATA: 'C:\\Users\\Locked\\AppData\\Local' },
        pathExists: () => {
          throw new Error('EACCES')
        }
      })
    ).toEqual({ installed: false, platform: 'win32' })
  })
})
