// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AntigravityOrchestratorSettingsSnapshot } from '../../../../../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import type { SessionOptionSelectChoice } from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import { computeOrchestratorSubmenuPosition } from './antigravity-orchestrator-menu'
import { NativeChatModelCombobox } from './NativeChatModelCombobox'

const ANTIGRAVITY_CHOICES: SessionOptionSelectChoice[] = [
  { value: 'Orchestrator (Neon)', label: 'Orchestrator (Neon)' },
  { value: 'Orchestrator (Carbon)', label: 'Orchestrator (Carbon)' },
  { value: 'Orchestrator (Argon)', label: 'Orchestrator (Argon)' },
  { value: 'gemini-4-neon', label: 'Gemini 4 Neon' },
  { value: 'claude-opus-5.5', label: 'Claude Opus 5.5' }
]

describe('Antigravity orchestrator submenu positioning', () => {
  it('places submenu on the right when viewport space allows and flips left automatically when tight', () => {
    const rightPos = computeOrchestratorSubmenuPosition({
      parentRect: { left: 120, right: 420, top: 200, bottom: 480 },
      rowRect: { left: 128, right: 412, top: 240, bottom: 272 },
      viewportWidth: 1280,
      viewportHeight: 800,
      submenuWidth: 268,
      submenuHeight: 240
    })
    expect(rightPos.placement).toBe('right')
    expect(rightPos.left).toBe(428)

    const leftPos = computeOrchestratorSubmenuPosition({
      parentRect: { left: 960, right: 1250, top: 200, bottom: 480 },
      rowRect: { left: 968, right: 1242, top: 240, bottom: 272 },
      viewportWidth: 1280,
      viewportHeight: 800,
      submenuWidth: 268,
      submenuHeight: 240
    })
    expect(leftPos.placement).toBe('left')
    expect(leftPos.left).toBe(960 - 268 - 8)
  })
})

describe('NativeChatModelCombobox Antigravity orchestrator folding', () => {
  afterEach(() => {
    cleanup()
    Reflect.deleteProperty(window, 'api')
  })

  it('folds Orchestrator(...) choices into one row, opens submenu, and forwards official model IDs', () => {
    const onSelect = vi.fn()
    render(
      <NativeChatModelCombobox
        choices={ANTIGRAVITY_CHOICES}
        currentValue="Orchestrator (Neon)"
        readOnly={false}
        readOnlyReason={null}
        busy={false}
        onSelect={onSelect}
      />
    )

    const parentRow = screen.getByTestId('antigravity-orchestrator-row')
    expect(parentRow.textContent).toContain('编排器')
    expect(parentRow.textContent).toContain('Gemini 4 Neon')
    expect(parentRow.textContent).toContain('新')
    // Flat Orchestrator(...) entries must not appear directly in the main list.
    expect(screen.queryByText('Orchestrator (Carbon)')).toBeNull()
    expect(screen.queryByText('Orchestrator (Argon)')).toBeNull()
    expect(screen.getByText('Claude Opus 5.5')).not.toBeNull()

    fireEvent.click(parentRow)
    const submenu = screen.getByTestId('antigravity-orchestrator-submenu')
    expect(submenu.textContent).toContain('选择本对话的编排器规划模型')
    expect(submenu.textContent).toContain('Gemini 4 Carbon')

    const carbonBtn = submenu.querySelector<HTMLButtonElement>(
      '[data-orchestrator-model-id="Orchestrator (Carbon)"]'
    )
    expect(carbonBtn).not.toBeNull()
    fireEvent.click(carbonBtn!)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('Orchestrator (Carbon)')
  })

  it('opens the orchestrator settings modal and syncs sparse settings through preload API', async () => {
    const readOrchestratorSettings = vi.fn(async () => ({
      settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
      exists: true,
      orchestrator: {
        enabled: true,
        plannerModel: 'Gemini 4 Neon',
        plannerEffort: 'medium',
        executorModel: 'Gemini 4 Hydrogen',
        executorEffort: 'low'
      }
    }))
    const updateOrchestratorSettings = vi.fn(async (patch) => ({
      settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
      exists: true,
      orchestrator: { ...patch }
    }))
    Object.assign(window, {
      api: {
        antigravityAccounts: {
          onSelectedElsewhere: () => () => {},
          readOrchestratorSettings,
          updateOrchestratorSettings
        }
      }
    })

    render(
      <NativeChatModelCombobox
        choices={ANTIGRAVITY_CHOICES}
        currentValue="Orchestrator (Neon)"
        readOnly={false}
        readOnlyReason={null}
        busy={false}
        onSelect={vi.fn()}
      />
    )

    fireEvent.click(screen.getByTestId('antigravity-orchestrator-row'))
    fireEvent.click(screen.getByTestId('antigravity-orchestrator-settings-trigger'))

    const dialog = await screen.findByRole('dialog', { name: 'Antigravity 编排器设置' })
    expect(dialog).not.toBeNull()
    await waitFor(() => {
      expect(readOrchestratorSettings).toHaveBeenCalled()
    })

    const executorSelect = screen.getByLabelText('编排器执行器模型')
    fireEvent.change(executorSelect, { target: { value: 'Claude Sonnet 5.5' } })
    fireEvent.click(screen.getByRole('button', { name: '保存并同步' }))

    // 按 P1-5 真正稀疏更新：仅提交用户实际修改过的字段，绝不把未修改的界面默认值全量覆写进配置
    await waitFor(() => {
      expect(updateOrchestratorSettings).toHaveBeenCalledWith({
        executorModel: 'Claude Sonnet 5.5'
      })
    })
  })

  it('closes without writing disk when user modifies no fields and disables save on malformed settings', async () => {
    const readOrchestratorSettings = vi.fn(
      async (): Promise<AntigravityOrchestratorSettingsSnapshot> => ({
        settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
        exists: true,
        orchestrator: {}
      })
    )
    const updateOrchestratorSettings = vi.fn(async () => ({
      settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
      exists: true,
      orchestrator: {}
    }))
    Object.assign(window, {
      api: {
        antigravityAccounts: {
          onSelectedElsewhere: () => () => {},
          readOrchestratorSettings,
          updateOrchestratorSettings
        }
      }
    })

    render(
      <NativeChatModelCombobox
        choices={ANTIGRAVITY_CHOICES}
        currentValue="Orchestrator (Neon)"
        readOnly={false}
        readOnlyReason={null}
        busy={false}
        onSelect={vi.fn()}
      />
    )

    fireEvent.click(screen.getByTestId('antigravity-orchestrator-row'))
    fireEvent.click(screen.getByTestId('antigravity-orchestrator-settings-trigger'))
    await screen.findByRole('dialog', { name: 'Antigravity 编排器设置' })
    await waitFor(() => {
      expect(readOrchestratorSettings).toHaveBeenCalled()
    })

    // 未改动任何字段直接点保存，关闭弹窗且不触发写盘
    fireEvent.click(screen.getByRole('button', { name: '保存并同步' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Antigravity 编排器设置' })).toBeNull()
    })
    expect(updateOrchestratorSettings).not.toHaveBeenCalled()

    // malformed 快照时禁用保存按钮
    readOrchestratorSettings.mockResolvedValue({
      settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
      exists: true,
      orchestrator: {},
      malformed: true
    })
    fireEvent.click(screen.getByTestId('antigravity-orchestrator-row'))
    fireEvent.click(screen.getByTestId('antigravity-orchestrator-settings-trigger'))
    await screen.findByRole('dialog', { name: 'Antigravity 编排器设置' })
    const saveBtn = screen.getByRole('button', { name: '保存并同步' })
    await waitFor(() => {
      expect(saveBtn).toHaveProperty('disabled', true)
    })
  })
})
