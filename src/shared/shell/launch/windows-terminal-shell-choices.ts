import { WINDOWS_GIT_BASH_SHELL, type BuiltInWindowsTerminalShell } from './windows-terminal-shell'

/** 仅当 WSL 内核可用且已安装至少一个 Linux 发行版时，才允许将其作为新终端 Shell 入口。 */
export function hasRunnableWslShell(capabilities: {
  wslAvailable: boolean
  wslDistros: readonly string[]
}): boolean {
  return (
    capabilities.wslAvailable && capabilities.wslDistros.some((distro) => distro.trim().length > 0)
  )
}

/** The shells a new terminal on a Windows host can start in, the host's default first. */
export function listWindowsTerminalShellChoices({
  defaultWindowsShell,
  gitBashAvailable,
  wslAvailable,
  wslDistroCount,
  includeHostShells = true,
  includeWslShell = true
}: {
  defaultWindowsShell: string | null | undefined
  gitBashAvailable: boolean
  wslAvailable: boolean
  wslDistroCount?: number
  includeHostShells?: boolean
  includeWslShell?: boolean
}): BuiltInWindowsTerminalShell[] {
  const shells: BuiltInWindowsTerminalShell[] = []
  if (includeHostShells) {
    shells.push('powershell.exe', 'cmd.exe')
    if (gitBashAvailable) {
      shells.push(WINDOWS_GIT_BASH_SHELL)
    }
  }
  const wslRunnable = wslAvailable && (wslDistroCount === undefined || wslDistroCount > 0)
  if (includeWslShell && wslRunnable) {
    shells.push('wsl.exe')
  }
  const first = shells.find((shell) => shell === defaultWindowsShell) ?? shells[0]
  return first === undefined ? [] : [first, ...shells.filter((shell) => shell !== first)]
}
