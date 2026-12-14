import { describe, expect, it, vi } from 'vitest'
import { isSkippedStepIndex, resolveStepIndex } from './onboarding-flow-state'
import { STEPS } from './use-onboarding-flow-types'
import { applyOnboardingThemeSelection, pickBuiltInOnboardingLooks } from './ThemeStep'
import { builtInThemeLookId, type ThemeLook } from './onboarding-theme-looks'

function makeLook(kind: 'built-in' | 'terminal', base: 'light' | 'dark', id: string): ThemeLook {
  const palette = {
    background: '#ffffff',
    sidebar: '#fafafa',
    foreground: '#0a0a0a',
    mutedForeground: '#696969',
    border: '#e5e5e5',
    accent: '#f0f0f0',
    primary: '#171717',
    terminal: {
      background: '#ffffff',
      foreground: '#0a0a0a',
      muted: '#696969',
      red: '#cc0000',
      green: '#008800',
      yellow: '#aa8800',
      blue: '#0055cc',
      magenta: '#880088',
      cyan: '#007788'
    }
  }
  if (kind === 'built-in') {
    return { kind: 'built-in', id, label: id, source: '内置', base, palette }
  }
  return {
    kind: 'terminal',
    id,
    label: id,
    source: '终端调色板',
    base,
    terminalThemeName: id,
    palette
  }
}

describe('onboarding ThemeStep built-in light/dark selection', () => {
  it('keeps only Coco built-in light and dark cards and filters out plugin/terminal themes', () => {
    const picked = pickBuiltInOnboardingLooks({
      light: [
        makeLook('built-in', 'light', builtInThemeLookId('light')),
        makeLook('terminal', 'light', 'terminal:Catppuccin Latte')
      ],
      dark: [
        makeLook('built-in', 'dark', builtInThemeLookId('dark')),
        makeLook('terminal', 'dark', 'terminal:Dracula')
      ]
    })

    expect(picked.map((l) => l.id)).toEqual([
      builtInThemeLookId('light'),
      builtInThemeLookId('dark')
    ])
  })

  it('persists theme mode and clears third-party plugin theme slots when switching', () => {
    const onThemeChange = vi.fn()
    const updateSettings = vi.fn().mockResolvedValue(undefined)

    applyOnboardingThemeSelection('dark', onThemeChange, updateSettings)

    expect(onThemeChange).toHaveBeenCalledWith('dark')
    expect(updateSettings).toHaveBeenCalledWith({
      theme: 'dark',
      pluginAppThemeDark: null,
      pluginAppThemeLight: null
    })
  })

  it('always skips the theme step in onboarding flow navigation', () => {
    const themeIndex = STEPS.findIndex((step) => step.id === 'theme')
    const agentIndex = STEPS.findIndex((step) => step.id === 'agent')
    const integrationsIndex = STEPS.findIndex((step) => step.id === 'integrations')
    const options = { skipIntegrations: false, skipWindowsTerminal: false }

    expect(themeIndex).toBeGreaterThan(-1)
    expect(isSkippedStepIndex(themeIndex, options)).toBe(true)
    expect(resolveStepIndex(agentIndex + 1, options, 'forward')).toBe(integrationsIndex)
    expect(resolveStepIndex(integrationsIndex - 1, options, 'backward')).toBe(agentIndex)
  })
})
