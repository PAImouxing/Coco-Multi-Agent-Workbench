import { describe, expect, it } from 'vitest'
import {
  buildGuardedExtraAgentArgs,
  countRecentConsecutiveFailures,
  evaluateCocoAutomationLaunchGuard,
  isForbiddenAutomationAgent
} from './coco-automation-guard'

describe('coco-automation-guard', () => {
  it('未配置 cocoGuard 时不阻断原有宿主调度', () => {
    expect(
      evaluateCocoAutomationLaunchGuard({
        agentId: 'claude',
        guard: undefined,
        env: {}
      })
    ).toEqual({ allowed: true })
  })

  it('启用 requireApiKey 时缺少对应厂商官方 API Key 立即主进程熔断', () => {
    const blocked = evaluateCocoAutomationLaunchGuard({
      agentId: 'claude',
      guard: { requireApiKey: true, maxTurns: 8, maxConsecutiveFailures: 3 },
      env: {}
    })
    expect(blocked.allowed).toBe(false)
    if (!blocked.allowed) {
      expect(blocked.reason).toBe('missing_api_key')
      expect(blocked.message).toContain('ANTHROPIC_API_KEY')
    }

    const passed = evaluateCocoAutomationLaunchGuard({
      agentId: 'claude',
      guard: { requireApiKey: true, maxTurns: 8, maxConsecutiveFailures: 3 },
      env: { ANTHROPIC_API_KEY: 'sk-ant-test' }
    })
    expect(passed).toEqual({ allowed: true })
  })

  it('连续失败达到阈值时自动熔断，成功后归零', () => {
    const recentRuns = [
      { id: 'r1', status: 'completed' as const, createdAt: 100 },
      { id: 'r2', status: 'dispatch_failed' as const, createdAt: 200 },
      { id: 'r3', status: 'dispatch_failed' as const, createdAt: 300 },
      { id: 'r4', status: 'dispatch_failed' as const, createdAt: 400 }
    ]
    expect(countRecentConsecutiveFailures(recentRuns)).toBe(3)

    const blocked = evaluateCocoAutomationLaunchGuard({
      agentId: 'codex',
      guard: { requireApiKey: true, maxTurns: 8, maxConsecutiveFailures: 3 },
      recentRuns,
      env: { OPENAI_API_KEY: 'sk-openai-test' }
    })
    expect(blocked.allowed).toBe(false)
    if (!blocked.allowed) {
      expect(blocked.reason).toBe('consecutive_failures')
    }
  })

  it('对 Claude CLI 自动注入 --max-turns 轮数上限且不重复注入', () => {
    expect(buildGuardedExtraAgentArgs({ agentId: 'claude', maxTurns: 6 })).toBe('--max-turns 6')
    expect(
      buildGuardedExtraAgentArgs({
        agentId: 'claude',
        existingArgs: '--max-turns 12 --verbose',
        maxTurns: 6
      })
    ).toBe('--max-turns 12 --verbose')
    expect(buildGuardedExtraAgentArgs({ agentId: 'codex', maxTurns: 6 })).toBeUndefined()
  })

  it('覆盖 antigravity/agy 校验，并支持识别主进程已启用的加密官方 API 令牌', () => {
    const blocked = evaluateCocoAutomationLaunchGuard({
      agentId: 'antigravity',
      guard: { requireApiKey: true, maxTurns: 8, maxConsecutiveFailures: 3 },
      env: {}
    })
    expect(blocked.allowed).toBe(false)
    if (!blocked.allowed) {
      expect(blocked.reason).toBe('missing_api_key')
      expect(blocked.message).toContain('GEMINI_API_KEY')
    }

    const allowedByStoredToken = evaluateCocoAutomationLaunchGuard({
      agentId: 'antigravity',
      guard: { requireApiKey: true, maxTurns: 8, maxConsecutiveFailures: 3 },
      env: {},
      configuredOfficialProviders: ['google']
    })
    expect(allowedByStoredToken).toEqual({ allowed: true })
  })

  it('Wave 2B 全链路拦截：无论是否配置 cocoGuard 或 API Key，均永久禁止 desktop-bridge 定时任务', () => {
    for (const forbidden of [
      'desktop-bridge',
      'gemini-desktop-bridge',
      'desktop-bridge:local',
      'GEMINI_DESKTOP_BRIDGE',
      'gemini-web',
      'gemini_web',
      'gemini:web',
      'GEMINI_WEB'
    ]) {
      expect(isForbiddenAutomationAgent(forbidden)).toBe(true)
      const resNoGuard = evaluateCocoAutomationLaunchGuard({
        agentId: forbidden,
        guard: undefined,
        env: { GEMINI_API_KEY: 'AIza-fake' },
        configuredOfficialProviders: ['google']
      })
      expect(resNoGuard.allowed).toBe(false)
      if (!resNoGuard.allowed) {
        expect(resNoGuard.reason).toBe('forbidden_channel')
      }
    }
    expect(isForbiddenAutomationAgent('gemini')).toBe(false)
    expect(isForbiddenAutomationAgent('codex')).toBe(false)
  })
})
