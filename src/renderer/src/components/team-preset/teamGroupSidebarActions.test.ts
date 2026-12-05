import { describe, expect, it, vi } from 'vitest'
import {
  createTeamGroupWithStarterBots,
  type MultiModelTeamWorkspaceState
} from '../../../../shared/orchestration/multi-model-team-groups'
import {
  createSidebarTeamGroupOpener,
  findManagedTeamGroupForNativeGroup,
  isSidebarTeamGroupHighlighted,
  type SidebarTeamGroupOpenDeps
} from './teamGroupSidebarActions'

const EMPTY_WORKSPACE: MultiModelTeamWorkspaceState = {
  activeGroupId: '',
  groups: [],
  employees: []
}

function makeWorkspaceWithGroup(nativeBotGroupId?: string) {
  const created = createTeamGroupWithStarterBots(EMPTY_WORKSPACE, {
    name: '测试群',
    commanderAgent: 'antigravity',
    advisorAgent: 'codex',
    executorAgent: 'codex'
  })
  const group = {
    ...created.group,
    nativeBotGroupId
  }
  const workspace: MultiModelTeamWorkspaceState = {
    ...created.workspace,
    groups: created.workspace.groups.map((item) => (item.id === group.id ? group : item))
  }
  return { workspace, group }
}

describe('teamGroupSidebarActions', () => {
  it('fast-opens existing native bot group without re-running sync RPC when already materialized', async () => {
    const { group } = makeWorkspaceWithGroup('native-group-1')
    const opener = createSidebarTeamGroupOpener()
    const openExistingNativeGroup = vi.fn(async () => true)
    const syncAndOpenNativeRoom = vi.fn(async () => true)
    const openGroupSettings = vi.fn()

    const deps: SidebarTeamGroupOpenDeps = {
      group,
      findExistingNativeGroup: (id) => (id === 'native-group-1' ? { id } : null),
      openExistingNativeGroup,
      syncAndOpenNativeRoom,
      openGroupSettings
    }

    const result = await opener.open(deps)

    expect(result).toBe('fast-opened')
    expect(openExistingNativeGroup).toHaveBeenCalledTimes(1)
    expect(syncAndOpenNativeRoom).not.toHaveBeenCalled()
    expect(openGroupSettings).not.toHaveBeenCalled()
  })

  it('syncs and opens native room when group is not yet materialized or native group was deleted', async () => {
    const { group } = makeWorkspaceWithGroup('deleted-native-group')
    const opener = createSidebarTeamGroupOpener()
    const openExistingNativeGroup = vi.fn(async () => true)
    const syncAndOpenNativeRoom = vi.fn(async () => true)
    const openGroupSettings = vi.fn()

    const result = await opener.open({
      group,
      findExistingNativeGroup: () => null,
      openExistingNativeGroup,
      syncAndOpenNativeRoom,
      openGroupSettings
    })

    expect(result).toBe('synced-and-opened')
    expect(openExistingNativeGroup).not.toHaveBeenCalled()
    expect(syncAndOpenNativeRoom).toHaveBeenCalledTimes(1)
    expect(openGroupSettings).not.toHaveBeenCalled()
  })

  it('falls back to group settings page when sync fails (e.g. unsupported native bot agent)', async () => {
    const { group } = makeWorkspaceWithGroup(undefined)
    const opener = createSidebarTeamGroupOpener()
    const openGroupSettings = vi.fn()

    const result = await opener.open({
      group,
      findExistingNativeGroup: () => null,
      openExistingNativeGroup: vi.fn(async () => true),
      syncAndOpenNativeRoom: vi.fn(async () => false),
      openGroupSettings
    })

    expect(result).toBe('fallback-to-settings')
    expect(openGroupSettings).toHaveBeenCalledTimes(1)
    expect(openGroupSettings).toHaveBeenCalledWith(group.id)
  })

  it('deduplicates rapid double-clicks with an in-flight lock and always releases on error', async () => {
    const { group } = makeWorkspaceWithGroup(undefined)
    const opener = createSidebarTeamGroupOpener()

    let resolveSync!: (value: boolean) => void
    const syncAndOpenNativeRoom = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSync = resolve
        })
    )
    const openGroupSettings = vi.fn()

    const firstPromise = opener.open({
      group,
      findExistingNativeGroup: () => null,
      openExistingNativeGroup: vi.fn(async () => true),
      syncAndOpenNativeRoom,
      openGroupSettings
    })

    const secondResult = await opener.open({
      group,
      findExistingNativeGroup: () => null,
      openExistingNativeGroup: vi.fn(async () => true),
      syncAndOpenNativeRoom,
      openGroupSettings
    })

    expect(secondResult).toBe('ignored-in-flight')
    expect(syncAndOpenNativeRoom).toHaveBeenCalledTimes(1)

    resolveSync(true)
    expect(await firstPromise).toBe('synced-and-opened')
    expect(opener.isOpening(group.id)).toBe(false)

    // Verify lock also releases cleanly after an unexpected exception
    const throwingSync = vi.fn(async () => {
      throw new Error('rpc timeout')
    })
    await expect(
      opener.open({
        group,
        findExistingNativeGroup: () => null,
        openExistingNativeGroup: vi.fn(async () => true),
        syncAndOpenNativeRoom: throwingSync,
        openGroupSettings
      })
    ).rejects.toThrow('rpc timeout')
    expect(opener.isOpening(group.id)).toBe(false)
  })

  it('highlights active team group in both native chat view and settings view and resolves managed native groups', () => {
    const { workspace, group } = makeWorkspaceWithGroup('native-room-42')

    expect(
      isSidebarTeamGroupHighlighted({
        group,
        activeView: 'terminal',
        activeTeamGroupId: 'other-group',
        activeNativeBotGroupId: 'native-room-42'
      })
    ).toBe(true)

    expect(
      isSidebarTeamGroupHighlighted({
        group,
        activeView: 'terminal',
        activeTeamGroupId: group.id,
        activeNativeBotGroupId: 'unrelated-native-room'
      })
    ).toBe(false)

    expect(
      isSidebarTeamGroupHighlighted({
        group,
        activeView: 'team',
        activeTeamGroupId: group.id,
        activeNativeBotGroupId: null
      })
    ).toBe(true)

    expect(findManagedTeamGroupForNativeGroup(workspace, 'native-room-42')?.id).toBe(group.id)
    expect(findManagedTeamGroupForNativeGroup(workspace, 'unmanaged-group')).toBeNull()
  })
})
