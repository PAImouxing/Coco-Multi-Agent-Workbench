// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AntigravityOrchestratorSettingsSnapshot } from '../../../../../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import type { AgentSessionModelOption } from '../../../../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import {
  resetAgentModelCatalogCacheForTests,
  seedAgentModelCatalogForTests
} from '@/components/team-preset/useTeamAgentModelCatalog'
import { AntigravityOrchestratorSettingsModal } from './AntigravityOrchestratorSettingsModal'

const DYNAMIC_MODELS: AgentSessionModelOption[] = [
  {
    id: 'gemini-pro-orchestrator-neon',
    label: 'Orchestrator (Neon)',
    isDefault: false,
    efforts: []
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini Neon',
    isDefault: false,
    efforts: [
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
      { value: 'xhigh', label: 'XHigh' }
    ]
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    isDefault: false,
    efforts: [
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
      { value: 'xhigh', label: 'XHigh' }
    ]
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini Carbon',
    isDefault: false,
    efforts: [
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' }
    ]
  },
  {
    id: 'acme-future-x',
    label: 'Acme Future X',
    isDefault: false,
    efforts: []
  }
]

describe('AntigravityOrchestratorSettingsModal dynamic catalog, effort linkage & sparse safety', () => {
  afterEach(() => {
    cleanup()
    resetAgentModelCatalogCacheForTests()
    Reflect.deleteProperty(window, 'api')
  })

  it('uses dynamic catalog, prioritizes Orchestrator(...) for planner, marks unknown models, and warns without silent downgrade on incompatible effort', async () => {
    seedAgentModelCatalogForTests('antigravity', '', { models: DYNAMIC_MODELS })

    const readOrchestratorSettings = vi.fn(
      async (): Promise<AntigravityOrchestratorSettingsSnapshot> => ({
        settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
        exists: true,
        revision: 'rev-1',
        orchestrator: {
          plannerModel: 'gemini-helium',
          plannerEffort: 'xhigh',
          executorModel: 'gemini-4-neon',
          executorEffort: 'high'
        }
      })
    )
    const updateOrchestratorSettings = vi.fn(
      async (): Promise<AntigravityOrchestratorSettingsSnapshot> => ({
        settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
        exists: true,
        revision: 'rev-2',
        orchestrator: {}
      })
    )
    Object.assign(window, {
      api: {
        antigravityAccounts: {
          onSelectedElsewhere: () => () => {},
          readOrchestratorSettings,
          updateOrchestratorSettings
        }
      }
    })

    render(<AntigravityOrchestratorSettingsModal open onClose={vi.fn()} />)
    await screen.findByRole('dialog', { name: 'Antigravity 编排器设置' })
    await waitFor(() => expect(readOrchestratorSettings).toHaveBeenCalled())

    const plannerSelect = screen.getByLabelText<HTMLSelectElement>('编排器规划模型')
    const plannerEffortSelect = screen.getByLabelText<HTMLSelectElement>('编排器规划思考档位')
    const executorSelect = screen.getByLabelText<HTMLSelectElement>('编排器执行器模型')

    // Planner puts Orchestrator(...) first after "跟随客户端默认" and tags unknown models clearly
    const plannerOptionTexts = Array.from(plannerSelect.options).map((o) => o.text)
    expect(plannerOptionTexts[1]).toContain('Orchestrator (Neon)')
    expect(plannerOptionTexts[1]).toContain('官方规划')
    expect(
      plannerOptionTexts.some((t) => t.includes('Acme Future X') && t.includes('未知新模型'))
    ).toBe(true)

    // Executor lists regular models (not Orchestrator(...)) and tags unknown models
    const executorOptionTexts = Array.from(executorSelect.options).map((o) => o.text)
    expect(executorOptionTexts.some((t) => t.includes('Orchestrator (Neon)'))).toBe(false)
    expect(
      executorOptionTexts.some((t) => t.includes('Acme Future X') && t.includes('未知新模型'))
    ).toBe(true)

    // Switching planner from Gemini Helium (xhigh) to Gemini Carbon (max high) must NOT silently downgrade effort
    fireEvent.change(plannerSelect, { target: { value: 'gemini-4-carbon' } })
    expect(plannerEffortSelect.value).toBe('xhigh')
    expect(plannerEffortSelect.dataset.incompatible).toBe('true')
    expect(screen.getByText(/不会自动降档/)).not.toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存并同步' }).disabled).toBe(
      true
    )

    // Choosing "跟随客户端默认" clears incompatibility and submits null delete for plannerEffort
    fireEvent.change(plannerEffortSelect, { target: { value: '' } })
    expect(plannerEffortSelect.dataset.incompatible).toBe('false')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存并同步' }).disabled).toBe(
      false
    )

    fireEvent.click(screen.getByRole('button', { name: '保存并同步' }))
    await waitFor(() => {
      expect(updateOrchestratorSettings).toHaveBeenCalledWith(
        {
          plannerModel: 'gemini-4-carbon',
          plannerEffort: null
        },
        {
          base: {
            plannerModel: 'gemini-helium',
            plannerEffort: 'xhigh',
            executorModel: 'gemini-4-neon',
            executorEffort: 'high'
          }
        }
      )
    })
  })

  it('writes nothing when reverting a changed field back to original or refreshing catalog, and surfaces external conflicts', async () => {
    seedAgentModelCatalogForTests('antigravity', '', { models: DYNAMIC_MODELS })
    const onClose = vi.fn()
    const readOrchestratorSettings = vi.fn(
      async (): Promise<AntigravityOrchestratorSettingsSnapshot> => ({
        settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
        exists: true,
        revision: 'rev-1',
        orchestrator: {
          plannerModel: 'gemini-4-neon',
          executorModel: 'gemini-helium'
        }
      })
    )
    const updateOrchestratorSettings = vi.fn(
      async (_patch, options): Promise<AntigravityOrchestratorSettingsSnapshot> => {
        if (options?.force) {
          return {
            settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
            exists: true,
            revision: 'rev-3',
            orchestrator: {
              plannerModel: 'gemini-4-neon',
              executorModel: 'gemini-4-carbon'
            }
          }
        }
        return {
          settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
          exists: true,
          revision: 'rev-2',
          orchestrator: {
            plannerModel: 'gemini-4-neon',
            executorModel: 'acme-future-x'
          },
          conflicts: [
            {
              field: 'executorModel',
              baseValue: 'gemini-helium',
              diskValue: 'acme-future-x',
              attemptedValue: 'gemini-4-carbon'
            }
          ]
        }
      }
    )
    Object.assign(window, {
      api: {
        antigravityAccounts: {
          onSelectedElsewhere: () => () => {},
          readOrchestratorSettings,
          updateOrchestratorSettings
        }
      }
    })

    const { rerender } = render(<AntigravityOrchestratorSettingsModal open onClose={onClose} />)
    await screen.findByRole('dialog', { name: 'Antigravity 编排器设置' })
    await waitFor(() => expect(readOrchestratorSettings).toHaveBeenCalled())

    // Refreshing model catalog triggers zero disk writes
    fireEvent.click(screen.getByRole('button', { name: '刷新模型' }))
    expect(updateOrchestratorSettings).not.toHaveBeenCalled()

    // Changing executorModel then reverting back to original value triggers zero disk writes on save
    const executorSelect = screen.getByLabelText<HTMLSelectElement>('编排器执行器模型')
    fireEvent.change(executorSelect, { target: { value: 'gemini-4-carbon' } })
    fireEvent.change(executorSelect, { target: { value: 'gemini-helium' } })
    fireEvent.click(screen.getByRole('button', { name: '保存并同步' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(updateOrchestratorSettings).not.toHaveBeenCalled()

    // Reopen and trigger external conflict
    rerender(<AntigravityOrchestratorSettingsModal open={false} onClose={onClose} />)
    rerender(<AntigravityOrchestratorSettingsModal open onClose={onClose} />)
    await screen.findByRole('dialog', { name: 'Antigravity 编排器设置' })
    await waitFor(() => expect(readOrchestratorSettings).toHaveBeenCalledTimes(2))

    fireEvent.change(screen.getByLabelText('编排器执行器模型'), {
      target: { value: 'gemini-4-carbon' }
    })
    fireEvent.click(screen.getByRole('button', { name: '保存并同步' }))

    await screen.findByText(/检测到配置文件已被外部修改/)
    expect(screen.getByText(/acme-future-x/)).not.toBeNull()
    expect(onClose).toHaveBeenCalledTimes(1)

    // Clicking force overwrite retries with force: true and closes
    fireEvent.click(screen.getByRole('button', { name: '仍以我的修改覆盖' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2))
    expect(updateOrchestratorSettings).toHaveBeenLastCalledWith(
      { executorModel: 'gemini-4-carbon' },
      expect.objectContaining({ force: true })
    )
  })

  it('preserves original edit baseline after conflict so untouched external fields are never overwritten and normal save cannot bypass conflict', async () => {
    seedAgentModelCatalogForTests('antigravity', '', { models: DYNAMIC_MODELS })
    const onClose = vi.fn()
    const readOrchestratorSettings = vi.fn(
      async (): Promise<AntigravityOrchestratorSettingsSnapshot> => ({
        settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
        exists: true,
        revision: 'rev-1',
        orchestrator: {
          plannerModel: 'gemini-4-neon',
          executorModel: 'gemini-helium'
        }
      })
    )
    const updateOrchestratorSettings = vi.fn(
      async (patch, options): Promise<AntigravityOrchestratorSettingsSnapshot> => {
        if (options?.force) {
          return {
            settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
            exists: true,
            orchestrator: {
              plannerModel:
                typeof patch.plannerModel === 'string' ? patch.plannerModel : 'acme-future-x',
              executorModel: 'gemini-4-carbon'
            }
          }
        }
        return {
          settingsPath: 'C:\\Users\\demo\\.gemini\\antigravity-cli\\settings.json',
          exists: true,
          orchestrator: {
            plannerModel: 'acme-future-x',
            executorModel: 'gemini-4-carbon'
          },
          conflicts: [
            {
              field: 'plannerModel',
              baseValue: 'gemini-4-neon',
              diskValue: 'acme-future-x',
              attemptedValue: typeof patch.plannerModel === 'string' ? patch.plannerModel : null
            }
          ]
        }
      }
    )
    Object.assign(window, {
      api: {
        antigravityAccounts: {
          onSelectedElsewhere: () => () => {},
          readOrchestratorSettings,
          updateOrchestratorSettings
        }
      }
    })

    render(<AntigravityOrchestratorSettingsModal open onClose={onClose} />)
    await screen.findByRole('dialog', { name: 'Antigravity 编排器设置' })
    await waitFor(() => expect(readOrchestratorSettings).toHaveBeenCalledTimes(1))

    // User edits only plannerModel; external disk changed both plannerModel and executorModel.
    fireEvent.change(screen.getByLabelText('编排器规划模型'), {
      target: { value: 'gemini-pro-orchestrator-neon' }
    })
    fireEvent.click(screen.getByRole('button', { name: '保存并同步' }))
    await screen.findByText(/检测到配置文件已被外部修改/)

    // Unresolved conflict blocks normal save from bypassing conflict handling.
    const normalSaveBtn = screen.getByRole<HTMLButtonElement>('button', { name: '保存并同步' })
    expect(normalSaveBtn.disabled).toBe(true)

    // Even if user changes plannerModel again, normal save still checks against original baseline and never submits untouched executorModel.
    fireEvent.change(screen.getByLabelText('编排器规划模型'), {
      target: { value: 'gemini-helium' }
    })
    expect(normalSaveBtn.disabled).toBe(false)
    fireEvent.click(normalSaveBtn)
    await screen.findByText(/检测到配置文件已被外部修改/)
    expect(updateOrchestratorSettings).toHaveBeenLastCalledWith(
      { plannerModel: 'gemini-helium' },
      {
        base: {
          plannerModel: 'gemini-4-neon',
          executorModel: 'gemini-helium'
        }
      }
    )

    // Force overwrite submits ONLY the user-modified plannerModel key, preserving external executorModel on disk.
    fireEvent.click(screen.getByRole('button', { name: '仍以我的修改覆盖' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(updateOrchestratorSettings).toHaveBeenLastCalledWith(
      { plannerModel: 'gemini-helium' },
      {
        base: {
          plannerModel: 'gemini-4-neon',
          executorModel: 'gemini-helium'
        },
        force: true
      }
    )
    const lastPatch = updateOrchestratorSettings.mock.calls.at(-1)?.[0]
    expect(lastPatch).not.toHaveProperty('executorModel')
  })
})
