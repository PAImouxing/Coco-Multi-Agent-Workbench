import { create } from 'zustand'

export type CocoWorkspaceMode = 'simple' | 'pro'
export type CocoCollaborationHubTab = 'group' | 'pipeline' | 'manage'

const STORAGE_KEY = 'coco.workspace.mode.v1'

export function readPersistedCocoWorkspaceMode(): CocoWorkspaceMode {
  if (typeof window === 'undefined') {
    return 'simple'
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw === 'pro' ? 'pro' : 'simple'
  } catch {
    return 'simple'
  }
}

function writePersistedCocoWorkspaceMode(mode: CocoWorkspaceMode): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // 隐私模式或存储受限时静默降级为内存态
  }
}

type CocoWorkspaceModeState = {
  mode: CocoWorkspaceMode
  collaborationHubTab: CocoCollaborationHubTab
  setMode: (mode: CocoWorkspaceMode) => void
  toggleMode: () => void
  setCollaborationHubTab: (tab: CocoCollaborationHubTab) => void
}

export const useCocoWorkspaceModeStore = create<CocoWorkspaceModeState>((set) => ({
  mode: readPersistedCocoWorkspaceMode(),
  collaborationHubTab: 'group',
  setMode: (mode) => {
    writePersistedCocoWorkspaceMode(mode)
    set({ mode })
  },
  toggleMode: () =>
    set((state) => {
      const next: CocoWorkspaceMode = state.mode === 'simple' ? 'pro' : 'simple'
      writePersistedCocoWorkspaceMode(next)
      return { mode: next }
    }),
  setCollaborationHubTab: (tab) => set({ collaborationHubTab: tab })
}))

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      useCocoWorkspaceModeStore.setState({ mode: readPersistedCocoWorkspaceMode() })
    }
  })
}

export function isSimpleWorkspaceMode(mode: CocoWorkspaceMode): boolean {
  return mode === 'simple'
}

export const SIMPLE_MODE_SETTINGS_SECTION_IDS: ReadonlySet<string> = new Set([
  'general',
  'appearance',
  'agents',
  'chat',
  'automations',
  'bots',
  'mcp-servers',
  'notifications',
  'orchestration'
])

export function filterSettingsNavGroupsForMode<
  TGroup extends { id: string; sections: { id: string }[] }
>(groups: readonly TGroup[], mode: CocoWorkspaceMode, activeSectionId?: string): TGroup[] {
  if (mode === 'pro') {
    return [...groups]
  }
  return groups
    .map((group) => ({
      ...group,
      sections: group.sections.filter(
        (section) =>
          SIMPLE_MODE_SETTINGS_SECTION_IDS.has(section.id) ||
          section.id === activeSectionId ||
          section.id.startsWith('bot:')
      )
    }))
    .filter((group) => group.sections.length > 0)
}
