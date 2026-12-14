import { describe, expect, it } from 'vitest'
import { acpLaunchSpecFor } from '../acp/launch/acp-launch-registry'
import { isNativeChatAgent } from '../../shared/agent-launch/permissions/agent-chat-permission-support'
import { isTuiAgent } from '../../shared/agent-launch/catalog/tui-agent-config'

describe('GEMINI_LAUNCH_SPEC', () => {
  it('registers official gemini CLI as a first-class native ACP chat agent', () => {
    expect(isTuiAgent('gemini')).toBe(true)
    expect(isNativeChatAgent('gemini')).toBe(true)

    const spec = acpLaunchSpecFor('gemini')
    expect(spec).not.toBeNull()
    expect(spec?.command).toBe('gemini')
    expect(spec?.args({ fullAccess: false, pluginDirs: [] })).toEqual(['--acp'])
    expect(spec?.permissionModeConfig).toBeUndefined()
  })
})
