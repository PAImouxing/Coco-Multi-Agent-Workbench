import { describe, expect, it, vi } from 'vitest'
import {
  createTeamGroupWithStarterBots,
  deleteTeamGroupAndCleanup,
  normalizeMultiModelTeamWorkspace,
  syncGroupCoreRoleAgent,
  type MultiModelTeamWorkspaceState
} from './multi-model-team-groups'
import {
  syncTeamGroupToNativeBotRoom,
  type NativeBotRoomSyncDeps
} from './team-group-native-room-sync'
import {
  resolveTeamAgentEffortChoices,
  resolveTeamAgentModelOptions
} from './team-group-model-options'

const EMPTY_WORKSPACE: MultiModelTeamWorkspaceState = {
  activeGroupId: '',
  groups: [],
  employees: []
}

function makeSyncDeps(overrides?: Partial<NativeBotRoomSyncDeps>): NativeBotRoomSyncDeps {
  let seq = 0
  return {
    existingBots: [],
    existingGroups: [],
    createBot: vi.fn(async (params) => ({
      id: `native-bot-${++seq}`,
      name: params.name,
      agent: params.agent
    })),
    updateBot: vi.fn(async (botId, updates) => ({
      id: botId,
      name: updates.name ?? 'updated',
      agent: updates.agent ?? 'claude'
    })),
    deleteBot: vi.fn(async () => {}),
    createBotGroup: vi.fn(async (params) => ({
      id: 'native-group-1',
      name: params.name,
      revision: 1,
      botIds: params.botIds
    })),
    updateBotGroup: vi.fn(async (groupId, params) => ({
      id: groupId,
      name: params.name ?? '群',
      revision: params.revision + 1,
      botIds: params.botIds ?? []
    })),
    deleteBotGroup: vi.fn(async () => {}),
    ...overrides
  }
}

describe('team-group model and effort support', () => {
  it('persists trimmed modelId and effort on custom group members and drops empty strings', () => {
    const created = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '模型定制群',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      customMembers: [
        {
          name: '主控',
          agentId: 'antigravity',
          modelId: '  gemini-3.1-pro  ',
          effort: ' high ',
          readOnly: false
        },
        {
          name: '后端',
          agentId: 'codex',
          modelId: '   ',
          effort: 'xhigh',
          readOnly: false
        }
      ]
    })

    const members = created.workspace.employees.filter((e) =>
      created.group.memberEmployeeIds.includes(e.id)
    )
    expect(members[0]?.modelId).toBe('gemini-3.1-pro')
    expect(members[0]?.effort).toBe('high')
    expect(members[1]?.modelId).toBeUndefined()
    expect(members[1]?.effort).toBe('xhigh')

    const normalized = normalizeMultiModelTeamWorkspace(created.workspace, undefined)
    expect(normalized.employees[0]?.modelId).toBe('gemini-3.1-pro')
    expect(normalized.employees[0]?.effort).toBe('high')
  })

  it('persists modelId and effort across preset starter roles and group config', () => {
    const created = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '预设微调群',
      templateId: 'tri-model-gold',
      commanderAgent: 'claude',
      commanderModelId: 'claude-opus-4-6',
      commanderEffort: 'high',
      advisorAgent: 'antigravity',
      advisorModelId: 'gemini-3.1-pro',
      advisorEffort: 'medium',
      executorAgent: 'codex',
      executorModelId: 'gpt-5.4',
      executorEffort: 'xhigh'
    })

    expect(created.group.commanderModelId).toBe('claude-opus-4-6')
    expect(created.group.commanderEffort).toBe('high')
    expect(created.group.executorModelId).toBe('gpt-5.4')
    expect(created.group.executorEffort).toBe('xhigh')

    const commander = created.workspace.employees.find((e) => e.coreRole === 'commander')
    const advisor = created.workspace.employees.find((e) => e.coreRole === 'advisor')
    const executor = created.workspace.employees.find((e) => e.coreRole === 'executor')
    expect(commander?.modelId).toBe('claude-opus-4-6')
    expect(commander?.effort).toBe('high')
    expect(advisor?.modelId).toBe('gemini-3.1-pro')
    expect(advisor?.effort).toBe('medium')
    expect(executor?.modelId).toBe('gpt-5.4')
    expect(executor?.effort).toBe('xhigh')
  })

  it('clears stale modelId and effort automatically when switching a core role agent', () => {
    const created = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '防脏模型群',
      commanderAgent: 'codex',
      commanderModelId: 'gpt-5.4',
      commanderEffort: 'xhigh',
      advisorAgent: 'antigravity',
      executorAgent: 'codex'
    })

    const switched = syncGroupCoreRoleAgent(
      created.workspace,
      created.group.id,
      'commander',
      'antigravity'
    )
    const groupAfter = switched.groups.find((g) => g.id === created.group.id)
    const commanderAfter = switched.employees.find(
      (e) => e.ownerGroupId === created.group.id && e.coreRole === 'commander'
    )

    expect(groupAfter?.commanderAgent).toBe('antigravity')
    expect(groupAfter?.commanderModelId).toBeUndefined()
    expect(groupAfter?.commanderEffort).toBeUndefined()
    expect(commanderAfter?.agentId).toBe('antigravity')
    expect(commanderAfter?.modelId).toBeUndefined()
    expect(commanderAfter?.effort).toBeUndefined()
  })

  it('passes launch.model and launch.options.effort to createBot and updateBot without empty keys', async () => {
    const created = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '真实模型群',
      commanderAgent: 'antigravity',
      advisorAgent: 'codex',
      executorAgent: 'claude',
      customMembers: [
        {
          name: '全指定',
          agentId: 'antigravity',
          modelId: 'gemini-3.1-pro',
          effort: 'high',
          readOnly: false
        },
        {
          name: '仅模型',
          agentId: 'codex',
          modelId: 'gpt-5.4',
          readOnly: false
        },
        {
          name: '仅深度',
          agentId: 'claude',
          effort: 'medium',
          readOnly: true
        }
      ]
    })

    const deps = makeSyncDeps()
    const res = await syncTeamGroupToNativeBotRoom(
      { workspace: created.workspace, groupId: created.group.id },
      deps
    )
    expect(res.ok).toBe(true)

    const calls = vi.mocked(deps.createBot).mock.calls
    expect(calls[0]?.[0].launch).toEqual({ model: 'gemini-3.1-pro', options: { effort: 'high' } })
    expect(calls[1]?.[0].launch).toEqual({ model: 'gpt-5.4' })
    expect(calls[2]?.[0].launch).toEqual({ options: { effort: 'medium' } })
  })

  it('explicitly sends launch: null on updateBot when both modelId and effort are cleared back to default', async () => {
    const created = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '重置默认群',
      commanderAgent: 'codex',
      advisorAgent: 'codex',
      executorAgent: 'codex',
      customMembers: [{ name: '单人', agentId: 'codex', readOnly: false }]
    })
    const boundEmployees = created.workspace.employees.map((emp) => ({
      ...emp,
      managedNativeBotId: 'bot-existing-1'
    }))
    const ws: MultiModelTeamWorkspaceState = {
      ...created.workspace,
      employees: boundEmployees
    }
    const deps = makeSyncDeps({
      existingBots: [{ id: 'bot-existing-1', name: '单人', agent: 'codex' }]
    })

    const res = await syncTeamGroupToNativeBotRoom(
      { workspace: ws, groupId: created.group.id },
      deps
    )
    expect(res.ok).toBe(true)
    expect(deps.updateBot).toHaveBeenCalledWith(
      'bot-existing-1',
      expect.objectContaining({
        agent: 'codex',
        launch: null
      })
    )
  })

  it('resolves model options with fallback for saved custom modelId and derives effort choices per agent/model', () => {
    const models = resolveTeamAgentModelOptions(
      'antigravity',
      [{ id: 'gemini-3.1-pro', label: 'Gemini 3.1 Pro' }],
      'custom-saved-model'
    )
    expect(models.map((m) => m.id)).toEqual(['gemini-3.1-pro', 'custom-saved-model'])

    const agyEfforts = resolveTeamAgentEffortChoices('antigravity', 'gemini-3.1-pro')
    expect(agyEfforts.map((e) => e.value)).toContain('high')

    const unknownAgentEfforts = resolveTeamAgentEffortChoices('gemini', undefined)
    expect(unknownAgentEfforts).toEqual([])
  })

  it('allows deleting the last remaining group and keeps empty groups after normalization', () => {
    const created = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '唯一测试群',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex'
    })
    expect(created.workspace.groups).toHaveLength(1)

    const afterDelete = deleteTeamGroupAndCleanup(created.workspace, created.group.id)
    expect(afterDelete.groups).toHaveLength(0)
    expect(afterDelete.activeGroupId).toBe('')
    expect(afterDelete.employees).toHaveLength(0)

    const reloaded = normalizeMultiModelTeamWorkspace(afterDelete, undefined)
    expect(reloaded.groups).toHaveLength(0)
    expect(reloaded.activeGroupId).toBe('')
  })
})
