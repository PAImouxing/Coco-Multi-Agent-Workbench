import { describe, expect, it } from 'vitest'
import {
  buildGroupLaunchPrompt,
  createTeamGroupWithStarterBots,
  deleteEmployeePermanently,
  deleteTeamGroupAndCleanup,
  exportTeamGroupTemplateJson,
  hasSharedProjectDir,
  importTeamGroupTemplateJson,
  normalizeMultiModelTeamWorkspace,
  removeEmployeeFromGroup,
  syncEmployeeUpdateWithGroup,
  syncGroupCoreRoleAgent
} from './multi-model-team-groups'
import { renderTeamGroupSkillMarkdown } from './multi-model-team-group-skill'

describe('multi-model-team-groups', () => {
  it('auto-creates group with 3 starter Bot employees, safe slug for Chinese names, and all 8 rules enabled', () => {
    const base = normalizeMultiModelTeamWorkspace(undefined, undefined)
    const created = createTeamGroupWithStarterBots(base, {
      name: '跨境主力群',
      templateId: 'tri-model-gold',
      commanderAgent: 'claude',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      projectDir: 'D:\\work\\ecom-shop'
    })

    expect(created.group.name).toBe('跨境主力群')
    expect(created.group.skillId).toMatch(/^coco-team-[a-z0-9-]+$/)
    expect(created.group.memberEmployeeIds).toHaveLength(3)
    expect(created.group.rules.oneTurnAlignmentAndThreeQuestions).toBe(true)
    expect(created.group.rules.githubFirstReuse).toBe(true)
    expect(created.group.rules.aiComplianceAndSafety).toBe(true)
    expect(created.group.rules.projectMemoryLoop).toBe(true)

    const starters = created.workspace.employees.filter((e) =>
      created.group.memberEmployeeIds.includes(e.id)
    )
    expect(starters).toHaveLength(3)
    expect(starters.some((e) => e.readOnly)).toBe(true)

    // Creating a second group with the exact same Chinese name produces a distinct skillId
    const second = createTeamGroupWithStarterBots(created.workspace, {
      name: '跨境主力群',
      templateId: 'dual-model-practical',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      projectDir: null
    })
    expect(second.group.id).not.toBe(created.group.id)
    expect(second.group.skillId).not.toBe(created.group.skillId)
  })

  it('isolates group members, distinguishes remove-from-group vs permanent delete, and renders scoped SKILL.md', () => {
    const initial = normalizeMultiModelTeamWorkspace(undefined, undefined)
    const g1 = createTeamGroupWithStarterBots(initial, {
      name: '财务对账群',
      commanderAgent: 'claude',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      projectDir: 'D:\\work\\finance'
    })
    const sharedEmpId = g1.group.memberEmployeeIds[0]!
    const g2 = createTeamGroupWithStarterBots(g1.workspace, {
      name: '选品分析群',
      commanderAgent: 'antigravity',
      advisorAgent: 'gemini',
      executorAgent: 'codex',
      projectDir: null
    })
    // Pull sharedEmpId into g2 as well
    const bothWorkspace = {
      ...g2.workspace,
      groups: g2.workspace.groups.map((g) =>
        g.id === g2.group.id
          ? { ...g, memberEmployeeIds: [...g.memberEmployeeIds, sharedEmpId] }
          : g
      )
    }

    // Remove from g1 only -> g2 still keeps it
    const removedOnlyG1 = removeEmployeeFromGroup(bothWorkspace, g1.group.id, sharedEmpId)
    expect(removedOnlyG1.groups.find((g) => g.id === g1.group.id)?.memberEmployeeIds).not.toContain(
      sharedEmpId
    )
    expect(removedOnlyG1.groups.find((g) => g.id === g2.group.id)?.memberEmployeeIds).toContain(
      sharedEmpId
    )

    // Permanent delete removes employee from catalog and all groups
    const deletedAll = deleteEmployeePermanently(bothWorkspace, sharedEmpId)
    expect(deletedAll.employees.some((e) => e.id === sharedEmpId)).toBe(false)
    expect(deletedAll.groups.every((g) => !g.memberEmployeeIds.includes(sharedEmpId))).toBe(true)

    const md1 = renderTeamGroupSkillMarkdown(
      g1.group,
      g1.workspace.employees.filter((e) => g1.group.memberEmployeeIds.includes(e.id)),
      {
        memoryDir: 'D:\\work\\finance\\.project-memory',
        baselinePath: 'D:\\work\\finance\\.project-memory\\BASELINE.md',
        stateLogPath: 'D:\\work\\finance\\.project-memory\\STATE_LOG.md'
      }
    )
    expect(md1).toContain(`name: ${g1.group.skillId}`)
    expect(md1).toContain('D:\\work\\finance')
    expect(md1).toContain('严禁在其他目录或未点名本群时自动激活')
    expect(md1).toContain('一轮合一')
    expect(md1).toContain('GitHub 优先复用适配')
    expect(md1).toContain('在群 Bot 员工编排表')

    const launchPrompt = buildGroupLaunchPrompt(g1.group, 'D:\\work\\finance\\.project-memory')
    expect(launchPrompt).toContain(`/${g1.group.skillId}`)
    expect(launchPrompt).toContain('财务对账群')
  })

  it('migrates legacy single preset losslessly and strips local projectDir on template export/import', () => {
    const migrated = normalizeMultiModelTeamWorkspace(undefined, {
      templateId: 'dual-model-practical',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      dualDraftPlans: false,
      advisorCopyReview: true,
      twoTierCodeReview: true,
      maxReviewRounds: 3,
      defaultReviewDepth: 'xhigh',
      hardenMistakesIntoChecks: true
    })
    expect(migrated.groups).toHaveLength(1)
    expect(migrated.groups[0]?.commanderAgent).toBe('antigravity')
    expect(migrated.groups[0]?.rules.dualDraftPlans).toBe(false)
    expect(migrated.groups[0]?.rules.oneTurnAlignmentAndThreeQuestions).toBe(true)
    expect(migrated.groups[0]?.memberEmployeeIds.length).toBe(3)

    const withProject = {
      ...migrated.groups[0]!,
      projectDir: 'C:\\secret\\local-repo'
    }
    const json = exportTeamGroupTemplateJson(withProject, migrated.employees)
    expect(json).not.toContain('C:\\\\secret\\\\local-repo')

    const imported = importTeamGroupTemplateJson(json, migrated)
    expect(imported.ok).toBe(true)
    if (imported.ok) {
      expect(imported.group.projectDir).toBeNull()
      expect(imported.group.id).not.toBe(withProject.id)
      expect(imported.group.skillId).not.toBe(withProject.skillId)
      expect(imported.workspace.groups).toHaveLength(2)
    }

    const invalid = importTeamGroupTemplateJson('{not valid json', migrated)
    expect(invalid.ok).toBe(false)
  })

  it('keeps core roles and starter employees in sync, cleans up owned employees on group delete, and detects shared projectDir', () => {
    const initial = normalizeMultiModelTeamWorkspace(undefined, undefined)
    const g1 = createTeamGroupWithStarterBots(initial, {
      name: '研发主力群',
      commanderAgent: 'antigravity',
      advisorAgent: 'gemini',
      executorAgent: 'codex',
      projectDir: 'D:\\Work\\Shop\\'
    })

    // 1) Updating core role agent syncs the group's owned commander employee automatically
    const syncedCommander = syncGroupCoreRoleAgent(g1.workspace, g1.group.id, 'commander', 'claude')
    const updatedG1 = syncedCommander.groups.find((g) => g.id === g1.group.id)!
    const commanderEmp = syncedCommander.employees.find(
      (e) => e.ownerGroupId === g1.group.id && e.coreRole === 'commander'
    )
    expect(updatedG1.commanderAgent).toBe('claude')
    expect(commanderEmp?.agentId).toBe('claude')

    // 2) Editing the owned core employee agent syncs back to the group's core role
    const backSynced = syncEmployeeUpdateWithGroup(syncedCommander, {
      ...commanderEmp!,
      agentId: 'cursor'
    })
    expect(backSynced.groups.find((g) => g.id === g1.group.id)?.commanderAgent).toBe('cursor')

    // 3) Shared projectDir detection is case-insensitive and ignores trailing slashes
    const g2 = createTeamGroupWithStarterBots(backSynced, {
      name: '运营文案群',
      commanderAgent: 'antigravity',
      advisorAgent: 'gemini',
      executorAgent: 'codex',
      projectDir: 'd:/work/shop'
    })
    expect(hasSharedProjectDir(g2.workspace.groups, g1.group.id)).toBe(true)
    expect(hasSharedProjectDir(g2.workspace.groups, g2.group.id)).toBe(true)

    // 4) Deleting g2 cleans up g2-owned employees unless referenced by another group
    const borrowedFromG2 = g2.group.memberEmployeeIds[0]!
    const g2Exclusive = g2.group.memberEmployeeIds[1]!
    const withBorrow = {
      ...g2.workspace,
      groups: g2.workspace.groups.map((g) =>
        g.id === g1.group.id
          ? { ...g, memberEmployeeIds: [...g.memberEmployeeIds, borrowedFromG2] }
          : g
      )
    }
    const afterDelete = deleteTeamGroupAndCleanup(withBorrow, g2.group.id)
    expect(afterDelete.groups.some((g) => g.id === g2.group.id)).toBe(false)
    expect(afterDelete.employees.some((e) => e.id === g2Exclusive)).toBe(false)
    expect(afterDelete.employees.some((e) => e.id === borrowedFromG2)).toBe(true)
  })

  it('creates custom groups with arbitrary member counts, sanitizes dirty entries, and cleans up on delete', () => {
    const initial = normalizeMultiModelTeamWorkspace(undefined, undefined)

    // 1) Custom group with 2 members (first writable becomes commander)
    const twoMember = createTeamGroupWithStarterBots(initial, {
      name: '文案设计群',
      templateId: 'custom',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      customMembers: [
        { name: '文案策划', agentId: 'antigravity', readOnly: true, duties: '撰写与润色文案' },
        { name: '前端落地', agentId: 'codex', readOnly: false, duties: '实现页面交互' }
      ]
    })
    expect(twoMember.group.templateId).toBe('custom')
    expect(twoMember.group.memberEmployeeIds).toHaveLength(2)
    expect(twoMember.group.commanderAgent).toBe('codex')
    expect(twoMember.group.advisorAgent).toBe('antigravity')
    expect(twoMember.group.executorAgent).toBe('codex')
    const createdEmps = twoMember.workspace.employees.filter((e) =>
      twoMember.group.memberEmployeeIds.includes(e.id)
    )
    expect(createdEmps.map((e) => [e.name, e.agentId, e.readOnly, e.coreRole])).toEqual([
      ['文案策划', 'antigravity', true, undefined],
      ['前端落地', 'codex', false, 'commander']
    ])

    // 2) Custom group with 1 member + blank name + dirty empty-agent entry filtered out
    const singleMember = createTeamGroupWithStarterBots(twoMember.workspace, {
      name: '单兵群',
      templateId: 'custom',
      commanderAgent: '',
      advisorAgent: '',
      executorAgent: '',
      customMembers: [
        { name: '   ', agentId: '   ', readOnly: false },
        { name: '   ', agentId: 'codex', readOnly: false }
      ]
    })
    expect(singleMember.group.memberEmployeeIds).toHaveLength(1)
    expect(singleMember.group.commanderAgent).toBe('codex')
    expect(singleMember.group.advisorAgent).toBe('codex')
    expect(singleMember.group.executorAgent).toBe('codex')
    const soloEmp = singleMember.workspace.employees.find(
      (e) => e.id === singleMember.group.memberEmployeeIds[0]
    )
    expect(soloEmp?.name.trim().length).toBeGreaterThan(0)
    expect(soloEmp?.coreRole).toBe('commander')

    // 3) Empty customMembers falls back safely to starter bots (never creates 0-member dead group)
    const fallbackGroup = createTeamGroupWithStarterBots(singleMember.workspace, {
      name: '空列表兜底群',
      templateId: 'custom',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      customMembers: []
    })
    expect(fallbackGroup.group.memberEmployeeIds).toHaveLength(3)

    // 4) Deleting custom group cleans up its owned custom members cleanly
    const deleted = deleteTeamGroupAndCleanup(fallbackGroup.workspace, twoMember.group.id)
    expect(deleted.groups.some((g) => g.id === twoMember.group.id)).toBe(false)
    for (const empId of twoMember.group.memberEmployeeIds) {
      expect(deleted.employees.some((e) => e.id === empId)).toBe(false)
    }
  })
})
