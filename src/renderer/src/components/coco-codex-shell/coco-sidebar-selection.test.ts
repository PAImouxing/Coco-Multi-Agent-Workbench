import { describe, expect, it } from 'vitest'
import {
  applySidebarRowClickSelection,
  clampContextMenuPosition,
  EMPTY_SIDEBAR_SELECTION,
  executeBatchSessionDelete,
  pruneSidebarSelection,
  resolveSidebarContextTargets,
  shouldTriggerSidebarDeleteShortcut
} from './coco-sidebar-selection'
import { applyHideVaultSessions, MAX_HIDDEN_VAULT_KEYS } from './coco-vault-session-actions'
import { sanitizePersistedHiddenVaultKeys } from './coco-codex-shell-persistence'
import type { CocoRecentSession } from './coco-codex-shell-types'

const makeSession = (id: string, title = id): CocoRecentSession => ({
  id,
  title,
  agentId: 'codex',
  updatedAt: 1
})

describe('coco-sidebar-selection', () => {
  const orderedIds = ['s-1', 's-2', 'vault:v-1', 'vault:v-2', 'vault:v-3']

  it('supports forward and reverse Shift range selection across local and vault sessions', () => {
    const step1 = applySidebarRowClickSelection(EMPTY_SIDEBAR_SELECTION, {
      clickedId: 's-2',
      scope: 'recent',
      orderedIds,
      activeSessionId: 's-1',
      shiftKey: false,
      toggleKey: false
    })
    expect(step1.handled).toBe(false)
    expect(step1.nextState.anchorId).toBe('s-2')

    const forward = applySidebarRowClickSelection(step1.nextState, {
      clickedId: 'vault:v-2',
      scope: 'recent',
      orderedIds,
      activeSessionId: 's-2',
      shiftKey: true,
      toggleKey: false
    })
    expect(forward.handled).toBe(true)
    expect(forward.nextState.selectedIds).toEqual(['s-2', 'vault:v-1', 'vault:v-2'])

    const reverse = applySidebarRowClickSelection(forward.nextState, {
      clickedId: 's-1',
      scope: 'recent',
      orderedIds,
      activeSessionId: 's-2',
      shiftKey: true,
      toggleKey: false
    })
    expect(reverse.handled).toBe(true)
    expect(reverse.nextState.selectedIds).toEqual(['s-1', 's-2'])
  })

  it('uses activeSessionId as Shift anchor when no anchor has been set yet', () => {
    const res = applySidebarRowClickSelection(EMPTY_SIDEBAR_SELECTION, {
      clickedId: 'vault:v-1',
      scope: 'recent',
      orderedIds,
      activeSessionId: 's-1',
      shiftKey: true,
      toggleKey: false
    })
    expect(res.handled).toBe(true)
    expect(res.nextState.selectedIds).toEqual(['s-1', 's-2', 'vault:v-1'])
  })

  it('toggles individual items with Ctrl/Cmd and isolates selection across scopes', () => {
    const add1 = applySidebarRowClickSelection(EMPTY_SIDEBAR_SELECTION, {
      clickedId: 's-1',
      scope: 'recent',
      orderedIds,
      activeSessionId: null,
      shiftKey: false,
      toggleKey: true
    })
    const add2 = applySidebarRowClickSelection(add1.nextState, {
      clickedId: 'vault:v-2',
      scope: 'recent',
      orderedIds,
      activeSessionId: null,
      shiftKey: false,
      toggleKey: true
    })
    expect(add2.nextState.selectedIds).toEqual(['s-1', 'vault:v-2'])

    const remove1 = applySidebarRowClickSelection(add2.nextState, {
      clickedId: 's-1',
      scope: 'recent',
      orderedIds,
      activeSessionId: null,
      shiftKey: false,
      toggleKey: true
    })
    expect(remove1.nextState.selectedIds).toEqual(['vault:v-2'])

    const switchScope = applySidebarRowClickSelection(remove1.nextState, {
      clickedId: 'arch-1',
      scope: 'archived',
      orderedIds: ['arch-1', 'arch-2'],
      activeSessionId: null,
      shiftKey: false,
      toggleKey: true
    })
    expect(switchScope.nextState.scope).toBe('archived')
    expect(switchScope.nextState.selectedIds).toEqual(['arch-1'])
  })

  it('resolves batch targets only when right-clicking inside an active multi-selection', () => {
    const sessions = orderedIds.map((id) => makeSession(id))
    const selectedState = {
      scope: 'recent' as const,
      selectedIds: ['vault:v-2', 's-2', 'vault:v-1'],
      anchorId: 's-2'
    }

    const inside = resolveSidebarContextTargets(selectedState, sessions[2], 'recent', sessions)
    expect(inside.isBatch).toBe(true)
    expect(inside.shouldClearSelection).toBe(false)
    expect(inside.targets.map((s) => s.id)).toEqual(['s-2', 'vault:v-1', 'vault:v-2'])

    const outside = resolveSidebarContextTargets(selectedState, sessions[0], 'recent', sessions)
    expect(outside.isBatch).toBe(false)
    expect(outside.shouldClearSelection).toBe(true)
    expect(outside.targets.map((s) => s.id)).toEqual(['s-1'])
  })

  it('prunes deleted ids from selection and clamps context menu inside viewport', () => {
    const pruned = pruneSidebarSelection(
      { scope: 'recent', selectedIds: ['s-1', 'gone-id'], anchorId: 'gone-id' },
      { recent: new Set(['s-1', 's-2']), archived: new Set() }
    )
    expect(pruned.selectedIds).toEqual(['s-1'])
    expect(pruned.anchorId).toBeNull()

    const clamped = clampContextMenuPosition(1250, 780, 200, 180, 1280, 800)
    expect(clamped.left).toBe(1070)
    expect(clamped.top).toBe(610)
  })

  it('reports partial failures cleanly without dropping failed items during batch delete', async () => {
    const targets = [
      makeSession('a', 'Home 1'),
      makeSession('b', 'Home 2'),
      makeSession('c', 'Home 3')
    ]
    const summary = await executeBatchSessionDelete(targets, async (s) => {
      if (s.id === 'b') {
        return { ok: false, error: '底层拒绝删除（session-in-use）' }
      }
      return { ok: true }
    })
    expect(summary.succeededIds).toEqual(['a', 'c'])
    expect(summary.failed).toEqual([
      { id: 'b', title: 'Home 2', error: '底层拒绝删除（session-in-use）' }
    ])
  })

  it('triggers Delete/Backspace shortcut only when selection exists and no input or modal is active', () => {
    expect(shouldTriggerSidebarDeleteShortcut({ key: 'Delete' }, 3, false)).toBe(true)
    expect(shouldTriggerSidebarDeleteShortcut({ key: 'Backspace' }, 1, false)).toBe(true)
    expect(shouldTriggerSidebarDeleteShortcut({ key: 'Delete' }, 0, false)).toBe(false)
    expect(shouldTriggerSidebarDeleteShortcut({ key: 'Delete' }, 2, true)).toBe(false)
    expect(
      shouldTriggerSidebarDeleteShortcut({ key: 'Backspace', isComposing: true }, 2, false)
    ).toBe(false)
    expect(shouldTriggerSidebarDeleteShortcut({ key: 'Delete', ctrlKey: true }, 2, false)).toBe(
      false
    )
    expect(
      shouldTriggerSidebarDeleteShortcut({ key: 'Backspace', targetTagName: 'textarea' }, 2, false)
    ).toBe(false)
    expect(
      shouldTriggerSidebarDeleteShortcut({ key: 'Delete', targetTagName: 'INPUT' }, 2, false)
    ).toBe(false)
    expect(
      shouldTriggerSidebarDeleteShortcut(
        { key: 'Delete', targetTagName: 'DIV', targetContentEditable: true },
        2,
        false
      )
    ).toBe(false)
  })

  it('retains up to MAX_HIDDEN_VAULT_KEYS (5000) when clearing large external histories', () => {
    expect(MAX_HIDDEN_VAULT_KEYS).toBe(5000)
    const keys = Array.from({ length: 1200 }, (_, i) => `vault:ext-${i}`)
    const applied = applyHideVaultSessions([], [], null, null, keys)
    expect(applied?.hiddenVaultKeys.length).toBe(1200)
    expect(sanitizePersistedHiddenVaultKeys(keys).length).toBe(1200)
  })
})
