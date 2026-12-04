import { describe, expect, it, vi } from 'vitest'
import {
  formatSanitizedHealthReport,
  runCocoHealthCheck,
  type CocoHealthCheckDeps
} from './coco-health-center'

function makeDeps(overrides?: Partial<CocoHealthCheckDeps>): CocoHealthCheckDeps {
  return {
    runDoctor: vi.fn(async () => ({
      worktreePath: 'D:\\work\\demo',
      ok: true,
      checks: [
        {
          category: 'tools' as const,
          id: 'tool.git',
          status: 'pass' as const,
          message: 'git is installed.'
        },
        {
          category: 'agents' as const,
          id: 'agent.codex',
          status: 'pass' as const,
          message: 'Codex is signed in.'
        }
      ]
    })),
    detectLegacyGlobalTeamSkill: vi.fn(async () => false),
    probeNetwork: vi.fn(async () => ({
      ok: true,
      latencyMs: 120,
      statusCode: 200
    })),
    getProxyEnvSummary: vi.fn(() => ({
      hasHttpProxy: false,
      hasHttpsProxy: false
    })),
    checkProjectDirExists: vi.fn(async () => true),
    ...overrides
  }
}

describe('coco-health-center', () => {
  it('aggregates doctor checks and flags legacy global coco-multi-model-team with auto-fix action', async () => {
    const deps = makeDeps({
      detectLegacyGlobalTeamSkill: vi.fn(async () => true)
    })

    const report = await runCocoHealthCheck({ projectDir: 'D:\\work\\demo' }, deps)

    expect(report.items.some((item) => item.id === 'tool.git' && item.status === 'pass')).toBe(true)
    const legacyItem = report.items.find((item) => item.id === 'coco.legacy-global-skill')
    expect(legacyItem).toBeDefined()
    expect(legacyItem?.status).toBe('warn')
    expect(legacyItem?.fixAction?.kind).toBe('clean-legacy-skill')
  })

  it('reports actionable proxy guidance when GitHub connectivity probe fails or times out', async () => {
    const deps = makeDeps({
      probeNetwork: vi.fn(async () => ({
        ok: false,
        latencyMs: 5000,
        error: 'ETIMEDOUT'
      })),
      getProxyEnvSummary: vi.fn(() => ({
        hasHttpProxy: false,
        hasHttpsProxy: false
      }))
    })

    const report = await runCocoHealthCheck({ projectDir: 'D:\\work\\demo' }, deps)

    const netItem = report.items.find((item) => item.id === 'coco.network.github')
    expect(netItem?.status).toBe('fail')
    expect(netItem?.remediation).toContain('代理')
    expect(report.overallStatus).toBe('fail')
  })

  it('sanitizes secrets and tokens in exported diagnostic report', async () => {
    const deps = makeDeps({
      probeNetwork: vi.fn(async () => ({
        ok: false,
        latencyMs: 300,
        error:
          'Bearer ghp_1234567890abcdef1234567890abcdef failed at https://user:secretpass@proxy.local:7890'
      }))
    })

    const report = await runCocoHealthCheck({ projectDir: 'D:\\work\\demo' }, deps)
    const text = formatSanitizedHealthReport(report)

    expect(text).not.toContain('ghp_1234567890abcdef1234567890abcdef')
    expect(text).not.toContain('secretpass')
    expect(text).toContain('[REDACTED]')
  })
})
