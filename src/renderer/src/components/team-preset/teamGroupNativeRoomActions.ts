import { toast } from 'sonner'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { MultiModelTeamWorkspaceState } from '../../../../shared/orchestration/multi-model-team-groups'
import {
  cleanupManagedNativeResourcesForDeletedGroup,
  syncTeamGroupToNativeBotRoom,
  type NativeBotRoomSyncDeps
} from '../../../../shared/orchestration/team-group-native-room-sync'
import { createBot, deleteBot, readBotsEnabled, updateBot } from '@/lib/bot-catalog'
import { readBots } from '@/lib/bot-catalog-snapshot'
import { deleteBotGroup, openBotGroup } from '@/lib/bot-group-catalog'
import { readBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import { botHostTarget } from '@/lib/bot-hosts'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { useAppStore } from '@/store/index'

function buildLocalNativeBotRoomDeps(): NativeBotRoomSyncDeps {
  const hostId = LOCAL_EXECUTION_HOST_ID
  const hostTarget = botHostTarget(hostId)
  const localBots = readBots().filter((b) => b.hostId === hostId)
  const localGroups = readBotGroups().filter((g) => g.hostId === hostId)

  return {
    existingBots: localBots.map((b) => ({ id: b.id, name: b.name, agent: b.agent })),
    existingGroups: localGroups.map((g) => ({
      id: g.id,
      name: g.name,
      revision: g.revision,
      botIds: g.members.map((m) => m.botId)
    })),
    createBot: async (params) => {
      const bot = await createBot(hostId, params)
      return { id: bot.id, name: bot.name, agent: bot.agent }
    },
    updateBot: async (botId, updates) => {
      const updated = await updateBot({ id: botId, hostId }, updates)
      return { id: updated.id, name: updated.name, agent: updated.agent }
    },
    deleteBot: async (botId) => {
      const target = readBots().find((b) => b.id === botId && b.hostId === hostId)
      if (target) {
        await deleteBot(target)
      }
    },
    createBotGroup: async (params) => {
      const { group } = await callRuntimeRpc<{ group: BotGroup }>(
        hostTarget,
        'bots.groups.create',
        params
      )
      await refreshBotHostGroups(hostId)
      return {
        id: group.id,
        name: group.name,
        revision: group.revision,
        botIds: group.members.map((m) => m.botId)
      }
    },
    updateBotGroup: async (groupId, params) => {
      const { group } = await callRuntimeRpc<{ group: BotGroup }>(
        hostTarget,
        'bots.groups.update',
        { groupId, ...params }
      )
      await refreshBotHostGroups(hostId)
      return {
        id: group.id,
        name: group.name,
        revision: group.revision,
        botIds: group.members.map((m) => m.botId)
      }
    },
    deleteBotGroup: async (groupId) => {
      const target = readBotGroups().find((g) => g.id === groupId && g.hostId === hostId)
      if (target) {
        await deleteBotGroup(target)
      }
    }
  }
}

export async function syncTeamGroupNativeRoomOnly(params: {
  workspace: MultiModelTeamWorkspaceState
  groupId: string
  isSynced: boolean
  isDirty: boolean
  memoryDir?: string
  syncGroupSkill: () => Promise<boolean>
  persistWorkspace: (next: MultiModelTeamWorkspaceState) => void
  silent?: boolean
}): Promise<{ ok: true; nativeBotGroupId: string } | { ok: false; message: string }> {
  if (!readBotsEnabled()) {
    const msg = '当前未启用原生 Bots 功能，请先在设置中启用 Bots 后再进入协同群聊。'
    if (!params.silent) {
      toast.error(msg)
    }
    return { ok: false, message: msg }
  }

  if (!params.isSynced || params.isDirty) {
    const synced = await params.syncGroupSkill()
    if (!synced) {
      return { ok: false, message: '同步群规范失败，请先检查群配置。' }
    }
  }

  const hostId = LOCAL_EXECUTION_HOST_ID
  await refreshBotHostGroups(hostId).catch(() => {})
  const deps = buildLocalNativeBotRoomDeps()
  const result = await syncTeamGroupToNativeBotRoom(
    {
      workspace: params.workspace,
      groupId: params.groupId,
      memoryDir: params.memoryDir
    },
    deps
  )

  if (!result.ok) {
    if (!params.silent) {
      toast.error(result.message)
    }
    return { ok: false, message: result.message }
  }

  params.persistWorkspace(result.workspace)
  await refreshBotHostGroups(hostId).catch(() => {})
  return { ok: true, nativeBotGroupId: result.nativeBotGroupId }
}

export async function openOrSyncTeamGroupNativeRoom(params: {
  workspace: MultiModelTeamWorkspaceState
  groupId: string
  isSynced: boolean
  isDirty: boolean
  memoryDir?: string
  syncGroupSkill: () => Promise<boolean>
  persistWorkspace: (next: MultiModelTeamWorkspaceState) => void
}): Promise<boolean> {
  const synced = await syncTeamGroupNativeRoomOnly(params)
  if (!synced.ok) {
    return false
  }
  const hostId = LOCAL_EXECUTION_HOST_ID
  const nativeGroup = readBotGroups().find(
    (g) => g.id === synced.nativeBotGroupId && g.hostId === hostId
  )
  if (!nativeGroup) {
    toast.error('已同步原生多 Bot 群聊，但刷新群列表失败，请稍后重试。')
    return false
  }

  useAppStore.getState().setActiveView('terminal')
  await openBotGroup(nativeGroup)
  toast.success(`已进入真实多 Bot 群聊「${nativeGroup.name}」`)
  return true
}

export async function cleanupTeamGroupNativeRoomOnDelete(
  workspaceBeforeDelete: MultiModelTeamWorkspaceState,
  deletedGroupId: string
): Promise<void> {
  if (!readBotsEnabled()) {
    return
  }
  const deps = buildLocalNativeBotRoomDeps()
  await cleanupManagedNativeResourcesForDeletedGroup(workspaceBeforeDelete, deletedGroupId, deps)
}
