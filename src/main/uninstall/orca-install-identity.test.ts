import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveOrcaInstallIdentity } from './orca-install-identity'

const BASE_WIN_ENV: NodeJS.ProcessEnv = {
  LOCALAPPDATA: 'C:\\Users\\tester\\AppData\\Local',
  ProgramFiles: 'C:\\Program Files',
  'ProgramFiles(x86)': 'C:\\Program Files (x86)'
}

function makeWindowsExists(existingPaths: readonly string[]) {
  const normalized = new Set(existingPaths.map((p) => p.toLowerCase()))
  return async (target: string): Promise<boolean> => normalized.has(target.toLowerCase())
}

describe('resolveOrcaInstallIdentity (Windows coexistence)', () => {
  it('returns null otherOrcaBuildName when only this Coco install exists', async () => {
    const result = await resolveOrcaInstallIdentity({
      platform: 'win32',
      isPackaged: true,
      exePath: 'C:\\Users\\tester\\AppData\\Local\\Programs\\Coco\\Coco.exe',
      homeDir: 'C:\\Users\\tester',
      env: BASE_WIN_ENV,
      linuxPackageType: null,
      exists: makeWindowsExists(['C:\\Users\\tester\\AppData\\Local\\Programs\\Coco\\Coco.exe'])
    })

    expect(result.installKind).toBe('windows-installer')
    expect(result.otherOrcaBuildName).toBeNull()
  })

  it('detects coexisting per-user upstream Orca so shared ~/.orca/agent-hooks are preserved', async () => {
    const result = await resolveOrcaInstallIdentity({
      platform: 'win32',
      isPackaged: true,
      exePath: 'C:\\Users\\tester\\AppData\\Local\\Programs\\Coco\\Coco.exe',
      homeDir: 'C:\\Users\\tester',
      env: BASE_WIN_ENV,
      linuxPackageType: null,
      exists: makeWindowsExists([
        'C:\\Users\\tester\\AppData\\Local\\Programs\\Coco\\Coco.exe',
        'C:\\Users\\tester\\AppData\\Local\\Programs\\Orca\\Orca.exe'
      ])
    })

    expect(result.otherOrcaBuildName).toBe(
      'Orca in C:\\Users\\tester\\AppData\\Local\\Programs\\Orca'
    )
  })

  it('detects coexisting per-machine upstream Orca in Program Files', async () => {
    const result = await resolveOrcaInstallIdentity({
      platform: 'win32',
      isPackaged: true,
      exePath: 'C:\\Users\\tester\\AppData\\Local\\Programs\\Coco\\Coco.exe',
      homeDir: 'C:\\Users\\tester',
      env: BASE_WIN_ENV,
      linuxPackageType: null,
      exists: makeWindowsExists([
        'C:\\Users\\tester\\AppData\\Local\\Programs\\Coco\\Coco.exe',
        'C:\\Program Files\\Orca\\Orca.exe'
      ])
    })

    expect(result.otherOrcaBuildName).toBe('Orca in C:\\Program Files\\Orca')
  })

  it('detects another Coco installation beside the current one', async () => {
    const result = await resolveOrcaInstallIdentity({
      platform: 'win32',
      isPackaged: true,
      exePath: 'C:\\Users\\tester\\AppData\\Local\\Programs\\Coco\\Coco.exe',
      homeDir: 'C:\\Users\\tester',
      env: BASE_WIN_ENV,
      linuxPackageType: null,
      exists: makeWindowsExists([
        'C:\\Users\\tester\\AppData\\Local\\Programs\\Coco\\Coco.exe',
        'C:\\Program Files\\Coco\\Coco.exe'
      ])
    })

    expect(result.otherOrcaBuildName).toBe('Coco in C:\\Program Files\\Coco')
  })
})

describe('NSIS uninstall coexistence guards (static contract)', () => {
  const nsisDir = join(process.cwd(), 'config', 'nsis')
  const hooks = readFileSync(join(nsisDir, 'orca-installer-hooks.nsh'), 'utf8')
  const otherCheck = readFileSync(join(nsisDir, 'orca-other-install-check.nsh'), 'utf8')
  const processCheck = readFileSync(join(nsisDir, 'orca-process-check.nsh'), 'utf8')

  it('does not globally taskkill orca-terminal-daemon.exe by image name', () => {
    expect(hooks).not.toContain('taskkill /F /IM "orca-terminal-daemon.exe"')
    expect(hooks).toContain('!insertmacro ORCA_KILL_PROCESSES_UNDER_DIR "$INSTDIR"')
    expect(hooks).toContain(
      '!insertmacro ORCA_KILL_PROCESSES_UNDER_DIR "$LOCALAPPDATA\\Coco\\daemon-host"'
    )
    expect(hooks).toContain(
      '!insertmacro ORCA_KILL_PROCESSES_UNDER_DIR "$LOCALAPPDATA\\Coco\\daemon-host-profiles"'
    )
  })

  it('guards agent-hooks removal with ORCA_SHARED_HOOKS_KEEP_STATE checking upstream Orca', () => {
    expect(hooks).toContain('!insertmacro ORCA_SHARED_HOOKS_KEEP_STATE')
    expect(otherCheck).toContain('!macro ORCA_SHARED_HOOKS_KEEP_STATE OUT')
    expect(otherCheck).toContain('$LOCALAPPDATA\\Programs\\Orca\\Orca.exe')
    expect(otherCheck).toContain('$PROGRAMFILES64\\Orca\\Orca.exe')
  })

  it('keeps Push/Pop register stack balanced in ORCA_KILL_PROCESSES_UNDER_DIR', () => {
    const start = processCheck.indexOf('!macro ORCA_KILL_PROCESSES_UNDER_DIR DIR')
    expect(start).toBeGreaterThan(-1)
    const macroBody = processCheck.slice(start)
    const pushed = [...macroBody.matchAll(/^\s*Push\s+(\$\w+)/gm)].map((m) => m[1])
    const popped = [...macroBody.matchAll(/^\s*Pop\s+(\$\w+)/gm)].map((m) => m[1])
    // Exclude `Pop $R1` right after `System::Alloc 556`
    const registerPops = popped.filter((_, index) => index > 0)
    expect(pushed.length).toBeGreaterThan(0)
    expect(registerPops).toEqual(pushed.toReversed())
  })
})
