import { describe, expect, it } from 'vitest'
import {
  hasRunnableWslShell,
  listWindowsTerminalShellChoices
} from './windows-terminal-shell-choices'

describe('windows-terminal-shell-choices WSL distro guard', () => {
  it('treats WSL as non-runnable when kernel exists but zero Linux distros are installed', () => {
    expect(hasRunnableWslShell({ wslAvailable: true, wslDistros: [] })).toBe(false)
    expect(hasRunnableWslShell({ wslAvailable: true, wslDistros: ['   '] })).toBe(false)
    expect(hasRunnableWslShell({ wslAvailable: false, wslDistros: ['Ubuntu'] })).toBe(false)
    expect(hasRunnableWslShell({ wslAvailable: true, wslDistros: ['Ubuntu'] })).toBe(true)
  })

  it('omits wsl.exe from new-terminal choices when wslDistroCount is zero', () => {
    const noDistro = listWindowsTerminalShellChoices({
      defaultWindowsShell: 'powershell.exe',
      gitBashAvailable: false,
      wslAvailable: true,
      wslDistroCount: 0
    })
    expect(noDistro).toEqual(['powershell.exe', 'cmd.exe'])

    const withDistro = listWindowsTerminalShellChoices({
      defaultWindowsShell: 'powershell.exe',
      gitBashAvailable: true,
      wslAvailable: true,
      wslDistroCount: 1
    })
    expect(withDistro).toEqual(['powershell.exe', 'cmd.exe', 'git-bash', 'wsl.exe'])
  })
})
