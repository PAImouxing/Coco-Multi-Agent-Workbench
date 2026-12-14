// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  filterSettingsNavGroupsForMode,
  isSimpleWorkspaceMode,
  readPersistedCocoWorkspaceMode,
  useCocoWorkspaceModeStore
} from './coco-workspace-mode'

describe('coco-workspace-mode', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useCocoWorkspaceModeStore.setState({ mode: 'simple' })
  })

  it('defaults to simple mode when nothing is persisted', () => {
    expect(readPersistedCocoWorkspaceMode()).toBe('simple')
    expect(isSimpleWorkspaceMode('simple')).toBe(true)
    expect(isSimpleWorkspaceMode('pro')).toBe(false)
  })

  it('persists mode changes and toggles cleanly between simple and pro', () => {
    useCocoWorkspaceModeStore.getState().setMode('pro')
    expect(useCocoWorkspaceModeStore.getState().mode).toBe('pro')
    expect(readPersistedCocoWorkspaceMode()).toBe('pro')

    useCocoWorkspaceModeStore.getState().toggleMode()
    expect(useCocoWorkspaceModeStore.getState().mode).toBe('simple')
    expect(readPersistedCocoWorkspaceMode()).toBe('simple')
  })

  it('filters settings navigation groups in simple mode and preserves all in pro mode', () => {
    const groups = [
      { id: 'basics', sections: [{ id: 'general' }, { id: 'shortcuts' }, { id: 'experimental' }] },
      { id: 'ai', sections: [{ id: 'agents' }, { id: 'bot:helper-1' }] }
    ]
    const simple = filterSettingsNavGroupsForMode(groups, 'simple')
    expect(simple.map((g) => g.sections.map((s) => s.id))).toEqual([
      ['general'],
      ['agents', 'bot:helper-1']
    ])

    const pro = filterSettingsNavGroupsForMode(groups, 'pro')
    expect(pro.map((g) => g.sections.map((s) => s.id))).toEqual([
      ['general', 'shortcuts', 'experimental'],
      ['agents', 'bot:helper-1']
    ])
  })

  it('tracks shared collaboration hub tab and syncs mode across storage events', () => {
    useCocoWorkspaceModeStore.getState().setCollaborationHubTab('manage')
    expect(useCocoWorkspaceModeStore.getState().collaborationHubTab).toBe('manage')

    window.localStorage.setItem('coco.workspace.mode.v1', 'pro')
    window.dispatchEvent(new StorageEvent('storage', { key: 'coco.workspace.mode.v1' }))
    expect(useCocoWorkspaceModeStore.getState().mode).toBe('pro')
  })
})
