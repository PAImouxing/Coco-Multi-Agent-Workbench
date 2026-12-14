import { describe, expect, it, vi } from 'vitest'
import {
  createTeamGroupWithStarterBots,
  normalizeMultiModelTeamWorkspace,
  type MultiModelTeamWorkspaceState,
  type TeamBotEmployee
} from './multi-model-team-groups'
import {
  cleanupManagedNativeResourcesForDeletedGroup,
  syncTeamGroupToNativeBotRoom,
  type NativeBotRoomSyncDeps
} from './team-group-native-room-sync'

const EMPTY_WORKSPACE: MultiModelTeamWorkspaceState = {
  activeGroupId: '',
  groups: [],
  employees: []
}

function makeDeps(overrides?: Partial<NativeBotRoomSyncDeps>): NativeBotRoomSyncDeps {
  let botSeq = 0
  return {
    existingBots: [],
    existingGroups: [],
    createBot: vi.fn(async (params) => ({
      id: `native-bot-${++botSeq}`,
      name: params.name,
      agent: params.agent ?? 'claude'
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

describe('team-group-native-room-sync', () => {
  it('materializes starter bots with role seeds and defaults replyMode to commander bot', async () => {
    const { workspace, group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '核心研发群',
      projectDir: 'D:\\work\\demo',
      commanderAgent: 'claude',
      advisorAgent: 'antigravity',
      executorAgent: 'codex'
    })
    const deps = makeDeps()

    const result = await syncTeamGroupToNativeBotRoom(
      { workspace, groupId: group.id, memoryDir: 'D:\\work\\demo\\.project-memory' },
      deps
    )

    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(deps.createBot).toHaveBeenCalledTimes(3)
    expect(deps.createBotGroup).toHaveBeenCalledTimes(1)
    const commanderEmp = result.workspace.employees.find(
      (e) => e.ownerGroupId === group.id && e.coreRole === 'commander'
    )
    expect(commanderEmp?.managedNativeBotId).toBeTruthy()
    expect(deps.updateBotGroup).toHaveBeenCalledWith(
      'native-group-1',
      expect.objectContaining({
        replyMode: { kind: 'bot', botId: commanderEmp?.managedNativeBotId }
      })
    )
    const calls = vi.mocked(deps.createBot).mock.calls
    expect(calls[0]?.[0].seed?.does).toContain('并发写冲突')
    expect(calls[1]?.[0].seed?.does).toContain('只读')
    expect(calls[1]?.[0].permissionMode).toBe('ask')
    expect(calls[0]?.[0].name).not.toContain('·')
  })

  it('reuses pulled native-bot employees without creating duplicate bots', async () => {
    const { workspace, group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '复用群',
      projectDir: 'D:\\work\\demo',
      commanderAgent: 'claude',
      advisorAgent: 'antigravity',
      executorAgent: 'codex'
    })
    const pulled: TeamBotEmployee = {
      id: 'emp-native-1',
      name: '老员工',
      roleTitle: '领域专家',
      agentId: 'codex',
      readOnly: true,
      duties: '负责审核',
      customRules: '',
      source: 'coco-bot',
      nativeBotId: 'existing-native-99'
    }
    const ws: MultiModelTeamWorkspaceState = {
      ...workspace,
      employees: [...workspace.employees, pulled],
      groups: workspace.groups.map((g) =>
        g.id === group.id ? { ...g, memberEmployeeIds: [...g.memberEmployeeIds, pulled.id] } : g
      )
    }
    const deps = makeDeps({
      existingBots: [{ id: 'existing-native-99', name: '老员工', agent: 'codex' }]
    })

    const result = await syncTeamGroupToNativeBotRoom({ workspace: ws, groupId: group.id }, deps)

    expect(result.ok).toBe(true)
    expect(deps.createBot).toHaveBeenCalledTimes(3)
    expect(deps.createBotGroup).toHaveBeenCalledWith(
      expect.objectContaining({
        botIds: expect.arrayContaining(['existing-native-99'])
      })
    )
  })

  it('updates existing native bots and group incrementally without duplicating room', async () => {
    const { workspace, group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '增量群',
      projectDir: 'D:\\work\\demo',
      commanderAgent: 'claude',
      advisorAgent: 'antigravity',
      executorAgent: 'codex'
    })
    const boundEmployees = workspace.employees.map((emp, idx) => ({
      ...emp,
      managedNativeBotId: `bot-${idx + 1}`
    }))
    const ws: MultiModelTeamWorkspaceState = {
      ...workspace,
      employees: boundEmployees,
      groups: workspace.groups.map((g) =>
        g.id === group.id
          ? { ...g, nativeBotGroupId: 'grp-existing', chatReplyMode: 'mentions' as const }
          : g
      )
    }
    const deps = makeDeps({
      existingBots: boundEmployees.map((emp) => ({
        id: emp.managedNativeBotId!,
        name: emp.name,
        agent: emp.agentId
      })),
      existingGroups: [
        {
          id: 'grp-existing',
          name: '增量群',
          revision: 4,
          botIds: boundEmployees.map((emp) => emp.managedNativeBotId!)
        }
      ]
    })

    const result = await syncTeamGroupToNativeBotRoom({ workspace: ws, groupId: group.id }, deps)

    expect(result.ok).toBe(true)
    expect(deps.createBot).not.toHaveBeenCalled()
    expect(deps.createBotGroup).not.toHaveBeenCalled()
    expect(deps.updateBot).toHaveBeenCalledTimes(3)
    const updateCalls = vi.mocked(deps.updateBot).mock.calls
    expect(updateCalls[1]?.[1].permissionMode).toBe('ask')
    expect(updateCalls[1]?.[1].seed?.does).toContain('只读')
    expect(deps.updateBotGroup).toHaveBeenCalledWith(
      'grp-existing',
      expect.objectContaining({
        revision: 4,
        replyMode: { kind: 'mentions' },
        maxAutoHops: 3
      })
    )
  })

  it('retries with suffixed name when createBot throws bot_name_taken', async () => {
    const { workspace, group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '重名测试',
      projectDir: 'D:\\work\\demo',
      commanderAgent: 'claude',
      advisorAgent: 'antigravity',
      executorAgent: 'codex'
    })
    let attempts = 0
    const deps = makeDeps({
      createBot: vi.fn(async (params) => {
        attempts += 1
        if (attempts === 1) {
          throw new Error('bot_name_taken')
        }
        return { id: `bot-ok-${attempts}`, name: params.name, agent: params.agent ?? 'claude' }
      })
    })

    const result = await syncTeamGroupToNativeBotRoom({ workspace, groupId: group.id }, deps)

    expect(result.ok).toBe(true)
    expect(deps.createBot).toHaveBeenCalledTimes(4)
  })

  it('rejects unsupported native bot agents without silent fallback', async () => {
    const { workspace, group } = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: '不兼容模型群',
      projectDir: 'D:\\work\\demo',
      commanderAgent: 'claude',
      advisorAgent: 'gemini',
      executorAgent: 'codex'
    })
    const deps = makeDeps()

    const result = await syncTeamGroupToNativeBotRoom({ workspace, groupId: group.id }, deps)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe('unsupported-bot-agent')
      expect(result.message).toContain('gemini')
    }
    expect(deps.createBot).not.toHaveBeenCalled()
    expect(deps.createBotGroup).not.toHaveBeenCalled()
  })

  it('deletes native group and only unreferenced managed bots when deleting a team group', async () => {
    const sharedBot: TeamBotEmployee = {
      id: 'emp-shared',
      name: '共享员工',
      roleTitle: '架构师',
      agentId: 'codex',
      readOnly: true,
      duties: '共享',
      customRules: '',
      source: 'custom',
      managedNativeBotId: 'native-shared'
    }
    const ownedBot: TeamBotEmployee = {
      id: 'emp-owned',
      name: '专属员工',
      roleTitle: '执行官',
      agentId: 'codex',
      readOnly: false,
      duties: '专属',
      customRules: '',
      source: 'custom',
      ownerGroupId: 'g1',
      managedNativeBotId: 'native-owned'
    }
    const pulledNativeBot: TeamBotEmployee = {
      id: 'emp-pulled',
      name: '外部原生Bot',
      roleTitle: '顾问',
      agentId: 'claude',
      readOnly: true,
      duties: '原生',
      customRules: '',
      source: 'coco-bot',
      nativeBotId: 'native-external'
    }
    const defaultRules = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
      name: 'seed',
      commanderAgent: 'claude',
      advisorAgent: 'codex',
      executorAgent: 'codex'
    }).group.rules
    const workspaceBefore: MultiModelTeamWorkspaceState = {
      activeGroupId: 'g1',
      employees: [sharedBot, ownedBot, pulledNativeBot],
      groups: [
        {
          id: 'g1',
          name: '群1',
          description: '',
          skillId: 'coco-team-g1',
          projectDir: null,
          templateId: 'custom',
          commanderAgent: 'claude',
          advisorAgent: 'codex',
          executorAgent: 'codex',
          memberEmployeeIds: ['emp-shared', 'emp-owned', 'emp-pulled'],
          nativeBotGroupId: 'native-room-1',
          rules: defaultRules,
          createdAt: 1
        },
        {
          id: 'g2',
          name: '群2',
          description: '',
          skillId: 'coco-team-g2',
          projectDir: null,
          templateId: 'custom',
          commanderAgent: 'claude',
          advisorAgent: 'codex',
          executorAgent: 'codex',
          memberEmployeeIds: ['emp-shared'],
          rules: defaultRules,
          createdAt: 2
        }
      ]
    }
    const deps = makeDeps({
      existingBots: [
        { id: 'native-shared', name: '共享员工', agent: 'codex' },
        { id: 'native-owned', name: '专属员工', agent: 'codex' },
        { id: 'native-external', name: '外部原生Bot', agent: 'claude' }
      ],
      existingGroups: [{ id: 'native-room-1', name: '群1', revision: 1, botIds: [] }]
    })

    await cleanupManagedNativeResourcesForDeletedGroup(workspaceBefore, 'g1', deps)

    expect(deps.deleteBotGroup).toHaveBeenCalledWith('native-room-1')
    expect(deps.deleteBot).toHaveBeenCalledTimes(1)
    expect(deps.deleteBot).toHaveBeenCalledWith('native-owned')
  })

  it('normalizeMultiModelTeamWorkspace preserves nativeBotGroupId, chatReplyMode and maxAutoHops', () => {
    const base = normalizeMultiModelTeamWorkspace(undefined)
    const raw = {
      ...base,
      groups: base.groups.map((g, idx) =>
        idx === 0
          ? {
              ...g,
              nativeBotGroupId: 'native-room-xyz',
              chatReplyMode: 'mentions',
              maxAutoHops: 5
            }
          : g
      )
    }
    const normalized = normalizeMultiModelTeamWorkspace(raw)
    expect(normalized.groups[0]?.nativeBotGroupId).toBe('native-room-xyz')
    expect(normalized.groups[0]?.chatReplyMode).toBe('mentions')
    expect(normalized.groups[0]?.maxAutoHops).toBe(5)

    // 测谎仪边界：非法 chatReplyMode 丢弃，越界 maxAutoHops 钳位到 [1, 10]
    const clamped = normalizeMultiModelTeamWorkspace({
      ...base,
      groups: base.groups.map((g, idx) =>
        idx === 0 ? { ...g, chatReplyMode: 'invalid-mode', maxAutoHops: 99 } : g
      )
    })
    expect(clamped.groups[0]?.chatReplyMode).toBeUndefined()
    expect(clamped.groups[0]?.maxAutoHops).toBe(10)
  })
})
