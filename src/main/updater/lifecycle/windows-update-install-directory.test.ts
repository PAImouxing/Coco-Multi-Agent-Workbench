import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveWindowsUpdateInstallDirectory } from './windows-update-install-directory'

const roots: string[] = []

function installLayout(
  directory: string,
  exeName = 'Coco.exe',
  uninstallerName = 'Uninstall Coco.exe'
): string {
  mkdirSync(join(directory, 'locales'), { recursive: true })
  mkdirSync(join(directory, 'resources'), { recursive: true })
  writeFileSync(join(directory, exeName), '')
  writeFileSync(join(directory, uninstallerName), '')
  return directory
}

describe('resolveWindowsUpdateInstallDirectory', () => {
  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true })
    }
  })

  // Pinning the uninstaller's staging copy registers a Temp folder as InstallLocation (#54220).
  it('pins a moved install but not the uninstaller staging copy', () => {
    const root = mkdtempSync(join(tmpdir(), 'orca-install-directory-'))
    roots.push(root)
    expect(
      resolveWindowsUpdateInstallDirectory(
        'win32',
        join(installLayout(join(root, 'moved')), 'Coco.exe')
      )
    ).toBe(join(root, 'moved'))
    expect(
      resolveWindowsUpdateInstallDirectory(
        'win32',
        join(installLayout(join(root, 'legacy'), 'Orca.exe', 'Uninstall Orca.exe'), 'Orca.exe')
      )
    ).toBe(join(root, 'legacy'))
    // GetTempFileName does not zero-pad its hex counter, so $PLUGINSDIR can be nsk1D.tmp.
    for (const pluginsDirectory of ['nsa98FB.tmp', 'nsk1D.tmp']) {
      expect(
        resolveWindowsUpdateInstallDirectory(
          'win32',
          join(installLayout(join(root, pluginsDirectory, 'old-install')), 'Coco.exe')
        )
      ).toBeUndefined()
    }
  })
})
