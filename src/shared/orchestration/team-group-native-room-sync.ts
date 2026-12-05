import type { BotLaunch } from '../bots/bot-launch'
import type { BotProposalSeed } from '../bots/bot-proposal'
import { buildBotLaunchFromModelEffort } from './team-group-model-options'
import type { MultiModelTeamWorkspaceState, TeamBotEmployee } from './multi-model-team-groups'
import {
  buildManagedBotSeed,
  resolveNativeBotReplyMode,
  sanitizeBotName,
  toSupportedNativeBotAgent,
  type NativeBotRoomSyncDeps,
  type NativeBotRoomSyncResult,
  type NativeBotSummary,
  type SupportedNativeBotAgent
} from './team-group-native-room-types'

export * from './team-group-native-room-types'

function isBotNameTakenError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err)
  return text.includes('bot_name_taken')
}

async function createBotWithNameRetry(
  baseName: string,
  agent: SupportedNativeBotAgent,
  launch: BotLaunch | undefined,
  seed: BotProposalSeed,
  deps: NativeBotRoomSyncDeps
): Promise<NativeBotSummary> {
  const candidates = [
    sanitizeBotName(baseName),
    sanitizeBotName(`${baseName} 2`),
    sanitizeBotName(`${baseName} 3`),
    sanitizeBotName(`${baseName} ${Date.now().toString(36).slice(-3)}`)
  ]
  let lastError: unknown
  for (const name of candidates) {
    try {
      return await deps.createBot({ name, agent, ...(launch ? { launch } : {}), seed })
    } catch (err) {
      lastError = err
      if (!isBotNameTakenError(err)) {
        throw err
      }
    }
  }
  throw lastError
}

export async function syncTeamGroupToNativeBotRoom(
  params: {
    workspace: MultiModelTeamWorkspaceState
    groupId: string
    memoryDir?: string
  },
  deps: NativeBotRoomSyncDeps
): Promise<NativeBotRoomSyncResult> {
  const group = params.workspace.groups.find((g) => g.id === params.groupId)
  if (!group) {
    return { ok: false, reason: 'group-not-found', message: '未找到目标协同群组。' }
  }

  const members = group.memberEmployeeIds
    .map((id) => params.workspace.employees.find((e) => e.id === id))
    .filter((e): e is TeamBotEmployee => Boolean(e))

  if (members.length === 0) {
    return { ok: false, reason: 'no-members', message: '当前协同群组没有成员，请先添加 Bot 员工。' }
  }

  const existingBotById = new Map(deps.existingBots.map((b) => [b.id, b]))
  const unsupported: string[] = []
  for (const emp of members) {
    if (emp.source === 'coco-bot' && emp.nativeBotId && existingBotById.has(emp.nativeBotId)) {
      continue
    }
    if (!toSupportedNativeBotAgent(emp.agentId)) {
      unsupported.push(`${emp.name}（${emp.agentId}）`)
    }
  }
  if (unsupported.length > 0) {
    return {
      ok: false,
      reason: 'unsupported-bot-agent',
      message: `以下员工使用的模型暂不支持原生多 Bot 群聊：${unsupported.join('、')}。请更换为 claude / codex / antigravity / cursor 等原生支持模型后重试。`
    }
  }

  const updatedManagedIds = new Map<string, string>()
  const botIds: string[] = []
  let commanderBotId: string | null = null

  try {
    for (const emp of members) {
      let resolvedBotId: string
      if (emp.source === 'coco-bot' && emp.nativeBotId && existingBotById.has(emp.nativeBotId)) {
        resolvedBotId = emp.nativeBotId
      } else {
        const agent = toSupportedNativeBotAgent(emp.agentId)
        if (!agent) {
          continue
        }
        const desiredName = sanitizeBotName(`${group.name}·${emp.name}`)
        const launch = buildBotLaunchFromModelEffort(emp.modelId, emp.effort)
        if (emp.managedNativeBotId && existingBotById.has(emp.managedNativeBotId)) {
          await deps.updateBot(emp.managedNativeBotId, {
            name: desiredName,
            agent,
            launch: launch ?? null,
            ...(group.projectDir ? { skillProjects: [group.projectDir] } : {})
          })
          resolvedBotId = emp.managedNativeBotId
        } else {
          const seed = buildManagedBotSeed(group, emp, params.memoryDir)
          const created = await createBotWithNameRetry(desiredName, agent, launch, seed, deps)
          if (group.projectDir) {
            await deps
              .updateBot(created.id, { skillProjects: [group.projectDir] })
              .catch(() => created)
          }
          resolvedBotId = created.id
          updatedManagedIds.set(emp.id, created.id)
        }
      }

      if (!botIds.includes(resolvedBotId)) {
        botIds.push(resolvedBotId)
      }
      if (emp.coreRole === 'commander' && !commanderBotId) {
        commanderBotId = resolvedBotId
      }
    }

    if (!commanderBotId) {
      commanderBotId = botIds[0] ?? null
    }

    const replyMode = resolveNativeBotReplyMode(group.chatReplyMode, commanderBotId)
    const existingGroup = group.nativeBotGroupId
      ? deps.existingGroups.find((g) => g.id === group.nativeBotGroupId)
      : undefined

    let nativeBotGroupId: string
    if (existingGroup) {
      const updated = await deps.updateBotGroup(existingGroup.id, {
        revision: existingGroup.revision,
        name: sanitizeBotName(group.name),
        botIds,
        replyMode
      })
      nativeBotGroupId = updated.id
    } else {
      const created = await deps.createBotGroup({
        name: sanitizeBotName(group.name),
        botIds
      })
      await deps.updateBotGroup(created.id, {
        revision: created.revision,
        replyMode
      })
      nativeBotGroupId = created.id
    }

    const nextWorkspace: MultiModelTeamWorkspaceState = {
      ...params.workspace,
      employees: params.workspace.employees.map((emp) => {
        const managedId = updatedManagedIds.get(emp.id)
        return managedId ? { ...emp, managedNativeBotId: managedId } : emp
      }),
      groups: params.workspace.groups.map((g) =>
        g.id === group.id ? { ...g, nativeBotGroupId } : g
      )
    }

    return {
      ok: true,
      workspace: nextWorkspace,
      nativeBotGroupId,
      botIds,
      commanderBotId
    }
  } catch (err) {
    return {
      ok: false,
      reason: 'rpc-error',
      message: `同步原生多 Bot 群聊失败：${err instanceof Error ? err.message : String(err)}`
    }
  }
}

export async function cleanupManagedNativeResourcesForDeletedGroup(
  workspaceBeforeDelete: MultiModelTeamWorkspaceState,
  deletedGroupId: string,
  deps: Pick<
    NativeBotRoomSyncDeps,
    'existingBots' | 'existingGroups' | 'deleteBot' | 'deleteBotGroup'
  >
): Promise<void> {
  const targetGroup = workspaceBeforeDelete.groups.find((g) => g.id === deletedGroupId)
  if (!targetGroup) {
    return
  }

  if (
    targetGroup.nativeBotGroupId &&
    deps.existingGroups.some((g) => g.id === targetGroup.nativeBotGroupId)
  ) {
    await deps.deleteBotGroup(targetGroup.nativeBotGroupId).catch(() => {})
  }

  const remainingGroups = workspaceBeforeDelete.groups.filter((g) => g.id !== deletedGroupId)
  const stillReferencedEmpIds = new Set(remainingGroups.flatMap((g) => g.memberEmployeeIds))
  const existingBotIds = new Set(deps.existingBots.map((b) => b.id))

  for (const empId of targetGroup.memberEmployeeIds) {
    if (stillReferencedEmpIds.has(empId)) {
      continue
    }
    const emp = workspaceBeforeDelete.employees.find((e) => e.id === empId)
    if (!emp || emp.source === 'coco-bot' || !emp.managedNativeBotId) {
      continue
    }
    if (existingBotIds.has(emp.managedNativeBotId)) {
      await deps.deleteBot(emp.managedNativeBotId).catch(() => {})
    }
  }
}
