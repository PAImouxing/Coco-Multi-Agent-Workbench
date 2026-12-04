import { describe, expect, it } from 'vitest'
import type { LocalUsageSessionLike } from './quota-local-usage-model'
import {
  buildTeamGroupTokenUsageRows,
  evaluateContextPressure,
  type TeamGroupUsageTarget
} from './quota-team-group-model'

describe('quota-team-group-model', () => {
  it('matches Windows paths and subdirectories to the bound team group', () => {
    const groups: TeamGroupUsageTarget[] = [
      { id: 'g1', name: 'Coco 核心群', projectDir: 'd:/Work/Coco/' }
    ]
    const sessions: LocalUsageSessionLike[] = [
      {
        agent: 'codex',
        model: 'gpt-5',
        totalTokens: 12000,
        messageCount: 8,
        cwd: 'D:\\work\\coco',
        updatedAt: '2026-12-04T09:00:00.000Z',
        modifiedAt: '2026-12-04T09:00:00.000Z'
      },
      {
        agent: 'claude',
        model: 'claude-sonnet',
        totalTokens: 8000,
        messageCount: 5,
        cwd: 'D:\\work\\coco\\packages\\app',
        updatedAt: '2026-12-04T10:00:00.000Z',
        modifiedAt: '2026-12-04T10:00:00.000Z'
      }
    ]

    const rows = buildTeamGroupTokenUsageRows(sessions, groups)

    expect(rows).toHaveLength(1)
    expect(rows[0].groupId).toBe('g1')
    expect(rows[0].tokens).toBe(20000)
    expect(rows[0].sessions).toBe(2)
  })

  it('sorts model breakdown by token descending within a group', () => {
    const groups: TeamGroupUsageTarget[] = [
      { id: 'g1', name: '核心群', projectDir: 'D:\\work\\demo' }
    ]
    const sessions: LocalUsageSessionLike[] = [
      {
        agent: 'claude',
        model: 'claude',
        totalTokens: 3000,
        messageCount: 2,
        cwd: 'D:\\work\\demo',
        updatedAt: '2026-12-04T08:00:00.000Z',
        modifiedAt: '2026-12-04T08:00:00.000Z'
      },
      {
        agent: 'codex',
        model: 'codex',
        totalTokens: 9000,
        messageCount: 6,
        cwd: 'D:\\work\\demo',
        updatedAt: '2026-12-04T09:00:00.000Z',
        modifiedAt: '2026-12-04T09:00:00.000Z'
      }
    ]

    const rows = buildTeamGroupTokenUsageRows(sessions, groups)

    expect(rows[0].topAgents[0]).toEqual({ agent: 'codex', tokens: 9000, sharePercent: 75 })
    expect(rows[0].topAgents[1]).toEqual({ agent: 'claude', tokens: 3000, sharePercent: 25 })
  })

  it('buckets unmatched sessions into other independent projects without double counting', () => {
    const groups: TeamGroupUsageTarget[] = [
      { id: 'g1', name: '核心群', projectDir: 'D:\\work\\demo' }
    ]
    const sessions: LocalUsageSessionLike[] = [
      {
        agent: 'codex',
        model: 'codex',
        totalTokens: 5000,
        messageCount: 3,
        cwd: 'D:\\work\\demo',
        updatedAt: '2026-12-04T09:00:00.000Z',
        modifiedAt: '2026-12-04T09:00:00.000Z'
      },
      {
        agent: 'claude',
        model: 'claude',
        totalTokens: 7000,
        messageCount: 4,
        cwd: 'D:\\work\\unrelated',
        updatedAt: '2026-12-04T09:30:00.000Z',
        modifiedAt: '2026-12-04T09:30:00.000Z'
      }
    ]

    const rows = buildTeamGroupTokenUsageRows(sessions, groups)

    expect(rows).toHaveLength(2)
    expect(rows[0].groupId).toBe('__other__')
    expect(rows[0].tokens).toBe(7000)
    expect(rows[1].groupId).toBe('g1')
    expect(rows[1].tokens).toBe(5000)
  })

  it('evaluates three-tier context pressure thresholds accurately', () => {
    expect(evaluateContextPressure(0.6).level).toBe('normal')
    const warn = evaluateContextPressure(0.78)
    expect(warn.level).toBe('warn')
    expect(warn.percent).toBe(78)
    expect(warn.hint).toContain('/compact')
    const critical = evaluateContextPressure(0.92)
    expect(critical.level).toBe('critical')
    expect(critical.percent).toBe(92)
  })
})
