import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../shared/bot-types'
import {
  filterByKeyword,
  mapDiscoveredSkills,
  mapRealBots,
  mapRealPlugins,
  mapRealSkills,
  mergeRealSkills
} from './coco-customize-helper'

function makeBot(id: string, name: string, agent: Bot['agent'], model?: string): Bot {
  return {
    id,
    name,
    hostId: 'local',
    folder: id,
    folderWorkspaceId: `fw-${id}`,
    agent,
    avatar: null,
    paused: false,
    launch: model ? { model } : undefined,
    notifications: {},
    members: [],
    slack: null,
    linear: null,
    github: null,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000
  } as unknown as Bot
}

describe('coco stage 3 customize real backend mapper', () => {
  it('returns empty arrays with zero fabricated fallbacks for empty or malformed inputs', () => {
    expect(mapRealPlugins([])).toEqual([])
    expect(mapRealPlugins(null)).toEqual([])
    expect(mapRealPlugins([{ pluginKey: '' }])).toEqual([])

    expect(mapRealSkills([])).toEqual([])
    expect(mapRealSkills(undefined)).toEqual([])
    expect(mapRealSkills([{ packageId: '   ' }])).toEqual([])

    expect(mapRealBots([])).toEqual([])
  })

  it('normalizes real plugins, managed skills and native bots cleanly', () => {
    const plugins = mapRealPlugins([
      {
        pluginKey: 'antigravity/github',
        name: 'GitHub',
        description: 'PR tools',
        status: 'enabled'
      },
      { pluginKey: 'local/db', status: 'disabled' }
    ])
    expect(plugins).toEqual([
      { pluginKey: 'antigravity/github', name: 'GitHub', description: 'PR tools', enabled: true },
      { pluginKey: 'local/db', name: 'local/db', description: '已安装的本机插件', enabled: false }
    ])

    const skills = mapRealSkills([
      {
        packageId: 'impeccable',
        name: 'impeccable',
        scope: 'global',
        state: 'installed',
        destinationIdentity: 'global',
        versionId: 'v2'
      }
    ])
    expect(skills[0]).toMatchObject({
      name: 'impeccable',
      scopeLabel: '全局',
      stateLabel: 'installed',
      version: 'v2'
    })

    const bots = mapRealBots([makeBot('reviewer', '审查官', 'codex', 'gpt-5.4')])
    expect(bots[0]).toMatchObject({
      id: 'reviewer',
      name: '审查官',
      agent: 'codex',
      modelLabel: 'codex · gpt-5.4',
      paused: false
    })
  })

  it('filters real rows by keyword case-insensitively across name and description', () => {
    const plugins = mapRealPlugins([
      { pluginKey: 'p1', name: 'GitHub MCP', description: 'Issues and PRs', status: 'enabled' },
      { pluginKey: 'p2', name: 'SQLite', description: 'Local database query', status: 'enabled' }
    ])
    expect(filterByKeyword(plugins, 'pr')).toHaveLength(1)
    expect(filterByKeyword(plugins, 'sqlite')[0]?.pluginKey).toBe('p2')
    expect(filterByKeyword(plugins, '   ')).toHaveLength(2)
  })

  it('maps locally discovered skills and merges with managed skills without duplicates', () => {
    expect(mapDiscoveredSkills(null)).toEqual([])
    expect(mapDiscoveredSkills({ skills: [{ name: '   ' }] })).toEqual([])

    const discovered = mapDiscoveredSkills({
      skills: [
        {
          id: 'home:impeccable',
          name: 'impeccable',
          description: 'Frontend UI audit & polish',
          sourceKind: 'home',
          sourceLabel: '本机 · .gemini'
        },
        {
          id: 'repo:coco-team-default',
          name: 'coco-team-default',
          description: null,
          sourceKind: 'repo',
          sourceLabel: '',
          directoryPath: 'D:/软件/coco/.agents/skills/coco-team-default'
        }
      ]
    })
    expect(discovered).toHaveLength(2)
    expect(discovered[0]).toMatchObject({
      name: 'impeccable',
      sourceKind: 'discovered',
      scopeLabel: '本机 · .gemini',
      stateLabel: '已发现',
      description: 'Frontend UI audit & polish'
    })
    expect(discovered[1]).toMatchObject({
      name: 'coco-team-default',
      sourceKind: 'discovered',
      scopeLabel: '项目仓库'
    })

    const managed = mapRealSkills([
      {
        packageId: 'impeccable',
        name: 'impeccable',
        scope: 'global',
        state: '已安装',
        destinationIdentity: 'global',
        versionId: 'v2.1'
      },
      {
        packageId: 'parallel-agents',
        name: 'parallel-agents',
        scope: 'global',
        state: '已安装',
        versionId: 'v1.0'
      }
    ])

    const merged = mergeRealSkills(discovered, managed)
    expect(merged.map((s) => s.name)).toEqual([
      'coco-team-default',
      'impeccable',
      'parallel-agents'
    ])
    const dup = merged.find((s) => s.name === 'impeccable')
    expect(dup).toMatchObject({
      sourceKind: 'managed',
      version: 'v2.1',
      description: 'Frontend UI audit & polish'
    })
  })
})
