import { describe, expect, it, vi } from 'vitest'
import type { Automation } from '../../../../shared/automations/automation-definition'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'
import {
  buildCocoAutomationCreateInput,
  buildCocoAutomationRrule,
  COCO_AUTOMATION_TEMPLATES,
  createCocoAutomationFromDraft,
  formatCocoAutomationScheduleSummary
} from './coco-automations-helper'
import {
  formatTeamRoleMeta,
  matchGroupRepoAndWorktrees,
  normalizeFsPathForMatch
} from './coco-team-room-helper'

function makeRepo(id: string, displayName: string, path: string): Repo {
  return {
    id,
    displayName,
    path,
    badgeColor: '#2563eb',
    addedAt: 1_700_000_000_000
  }
}

function makeWorktree(
  id: string,
  repoId: string,
  branch: string,
  path: string,
  isMainWorktree: boolean
): Worktree {
  return {
    id,
    repoId,
    path,
    head: 'abc123',
    branch,
    isBare: false,
    isMainWorktree,
    displayName: branch,
    comment: '',
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 1_700_000_000_000,
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null
  }
}

describe('coco stage 2 automations backend contract', () => {
  it('enforces 2026 ToS gate: refuses enabling automation without API key confirmation', () => {
    expect(() =>
      buildCocoAutomationCreateInput({
        name: '工作日巡检',
        prompt: '只读检查依赖',
        repoId: 'repo-1',
        workspaceMode: 'new_per_run',
        agentId: 'codex',
        preset: 'weekdays',
        time: '09:00',
        enableImmediately: true,
        tosApiKeyConfirmed: false,
        now: 1_700_000_000_000
      })
    ).toThrow(/官方 API Key/)
  })

  it('allows saving paused draft without ToS enablement and generates canonical RRULE', () => {
    const input = buildCocoAutomationCreateInput({
      name: '工作日巡检',
      prompt: '只读检查依赖',
      repoId: 'repo-1',
      workspaceMode: 'new_per_run',
      workspaceId: 'wt-ignored',
      agentId: 'codex',
      preset: 'weekdays',
      time: '09:30',
      timezone: 'Asia/Shanghai',
      enableImmediately: false,
      tosApiKeyConfirmed: false,
      now: 1_700_000_000_000
    })

    expect(input.enabled).toBe(false)
    expect(input.workspaceId).toBeNull()
    expect(input.rrule).toBe('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=30')
    expect(input.timezone).toBe('Asia/Shanghai')
    expect(input.dtstart).toBe(1_700_000_000_000)
  })

  it('creates enabled automation via mocked RPC when ToS API Key gate is confirmed', async () => {
    const createMock = vi.fn(
      async (_target, input) =>
        ({
          ...input,
          id: 'auto-created-1',
          enabled: Boolean(input.enabled),
          createdAt: 1_700_000_000_000,
          updatedAt: 1_700_000_000_000,
          nextRunAt: 1_700_003_600_000
        }) as Automation
    )

    const saved = await createCocoAutomationFromDraft(
      { kind: 'local' },
      {
        name: '每日日报',
        prompt: '汇总提交',
        repoId: 'repo-1',
        workspaceMode: 'existing',
        workspaceId: 'wt-main',
        agentId: 'claude',
        preset: 'daily',
        time: '18:30',
        timezone: 'Asia/Shanghai',
        enableImmediately: true,
        tosApiKeyConfirmed: true,
        now: 1_700_000_000_000
      },
      { createAutomation: createMock }
    )

    expect(createMock).toHaveBeenCalledTimes(1)
    expect(saved.id).toBe('auto-created-1')
    expect(saved.enabled).toBe(true)
    expect(saved.rrule).toBe('FREQ=DAILY;BYHOUR=18;BYMINUTE=30')
    expect(saved.workspaceId).toBe('wt-main')
  })

  it('requires workspaceId when workspaceMode is existing and formats template RRULEs cleanly', () => {
    expect(() =>
      buildCocoAutomationCreateInput({
        name: '测试',
        prompt: '检查',
        repoId: 'repo-1',
        workspaceMode: 'existing',
        workspaceId: '',
        agentId: 'codex',
        preset: 'hourly',
        time: '00:15',
        enableImmediately: false,
        tosApiKeyConfirmed: false
      })
    ).toThrow(/Worktree/)

    for (const tpl of COCO_AUTOMATION_TEMPLATES) {
      const rrule = buildCocoAutomationRrule({
        preset: tpl.preset,
        time: tpl.time,
        dayOfWeek: tpl.dayOfWeek
      })
      expect(rrule.startsWith('FREQ=')).toBe(true)
      expect(formatCocoAutomationScheduleSummary(rrule).length).toBeGreaterThan(2)
    }
  })
})

describe('coco stage 2 team room real worktree mapper', () => {
  it('matches bound Windows projectDir case-insensitively and sorts main worktree first', () => {
    const repoA = makeRepo('repo-coco', 'Coco', 'D:\\软件\\coco')
    const repoB = makeRepo('repo-other', 'Other', 'D:\\Projects\\other')
    const wtFeature = makeWorktree(
      'wt-feat',
      'repo-coco',
      'feat/stage2',
      'D:\\软件\\coco-wt\\s2',
      false
    )
    const wtMain = makeWorktree('wt-main', 'repo-coco', 'main', 'D:\\软件\\coco', true)

    expect(normalizeFsPathForMatch('D:\\软件\\coco\\')).toBe('d:/软件/coco')

    const matched = matchGroupRepoAndWorktrees({
      group: { projectDir: 'd:/软件/COCO/' },
      repos: [repoB, repoA],
      worktreesByRepo: { 'repo-coco': [wtFeature, wtMain], 'repo-other': [] },
      activeWorktreeId: null
    })

    expect(matched.explicitlyBound).toBe(true)
    expect(matched.repo?.id).toBe('repo-coco')
    expect(matched.worktrees.map((w) => w.id)).toEqual(['wt-main', 'wt-feat'])
  })

  it('reports empty worktrees honestly when bound projectDir is not imported into host repos', () => {
    const repoA = makeRepo('repo-coco', 'Coco', 'D:\\软件\\coco')
    const matched = matchGroupRepoAndWorktrees({
      group: { projectDir: 'D:\\Projects\\not-imported' },
      repos: [repoA],
      worktreesByRepo: { 'repo-coco': [] },
      activeWorktreeId: null
    })

    expect(matched.explicitlyBound).toBe(true)
    expect(matched.repo).toBeNull()
    expect(matched.worktrees).toEqual([])
  })

  it('falls back to active worktree repo with explicitlyBound=false when group has no projectDir', () => {
    const repoA = makeRepo('repo-a', 'A', 'D:\\a')
    const repoB = makeRepo('repo-b', 'B', 'D:\\b')
    const wtB = makeWorktree('wt-b', 'repo-b', 'main', 'D:\\b', true)

    const matched = matchGroupRepoAndWorktrees({
      group: { projectDir: null },
      repos: [repoA, repoB],
      worktreesByRepo: { 'repo-a': [], 'repo-b': [wtB] },
      activeWorktreeId: 'wt-b'
    })

    expect(matched.explicitlyBound).toBe(false)
    expect(matched.repo?.id).toBe('repo-b')
    expect(matched.worktrees.map((w) => w.id)).toEqual(['wt-b'])
    expect(formatTeamRoleMeta({ modelId: 'gpt-5.4', effort: 'high' })).toBe('gpt-5.4 · 思考:high')
    expect(formatTeamRoleMeta({})).toBe('遵循本机默认模型')
  })
})
