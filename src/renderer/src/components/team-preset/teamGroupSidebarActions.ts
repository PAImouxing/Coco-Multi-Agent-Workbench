import type {
  MultiModelTeamGroup,
  MultiModelTeamWorkspaceState
} from '../../../../shared/orchestration/multi-model-team-groups'

export type SidebarTeamGroupOpenOutcome =
  | 'fast-opened'
  | 'synced-and-opened'
  | 'fallback-to-settings'
  | 'ignored-in-flight'

export type SidebarTeamGroupOpenDeps<TNativeGroup = { id: string }> = {
  group: MultiModelTeamGroup
  findExistingNativeGroup: (nativeBotGroupId: string) => TNativeGroup | null | undefined
  openExistingNativeGroup: (nativeGroup: TNativeGroup) => Promise<boolean>
  syncAndOpenNativeRoom: () => Promise<boolean>
  openGroupSettings: (groupId: string) => void
}

export type SidebarTeamGroupOpener = {
  open: <TNativeGroup>(
    deps: SidebarTeamGroupOpenDeps<TNativeGroup>
  ) => Promise<SidebarTeamGroupOpenOutcome>
  isOpening: (groupId: string) => boolean
}

export function createSidebarTeamGroupOpener(): SidebarTeamGroupOpener {
  const inFlightGroupIds = new Set<string>()

  return {
    isOpening(groupId: string): boolean {
      return inFlightGroupIds.has(groupId)
    },
    async open<TNativeGroup>(
      deps: SidebarTeamGroupOpenDeps<TNativeGroup>
    ): Promise<SidebarTeamGroupOpenOutcome> {
      const { group } = deps
      if (inFlightGroupIds.has(group.id)) {
        return 'ignored-in-flight'
      }
      inFlightGroupIds.add(group.id)
      try {
        if (group.nativeBotGroupId) {
          const existing = deps.findExistingNativeGroup(group.nativeBotGroupId)
          if (existing) {
            const opened = await deps.openExistingNativeGroup(existing)
            if (opened) {
              return 'fast-opened'
            }
          }
        }
        const synced = await deps.syncAndOpenNativeRoom()
        if (synced) {
          return 'synced-and-opened'
        }
        deps.openGroupSettings(group.id)
        return 'fallback-to-settings'
      } finally {
        inFlightGroupIds.delete(group.id)
      }
    }
  }
}

export function isSidebarTeamGroupHighlighted(params: {
  group: Pick<MultiModelTeamGroup, 'id' | 'nativeBotGroupId'>
  activeView: string
  activeTeamGroupId: string
  activeNativeBotGroupId: string | null
}): boolean {
  if (params.activeView === 'team') {
    return params.activeTeamGroupId === params.group.id
  }
  if (params.activeView === 'terminal' && params.group.nativeBotGroupId) {
    return params.activeNativeBotGroupId === params.group.nativeBotGroupId
  }
  return false
}

export function findManagedTeamGroupForNativeGroup(
  workspace: Pick<MultiModelTeamWorkspaceState, 'groups'>,
  nativeBotGroupId: string
): MultiModelTeamGroup | null {
  return workspace.groups.find((group) => group.nativeBotGroupId === nativeBotGroupId) ?? null
}
