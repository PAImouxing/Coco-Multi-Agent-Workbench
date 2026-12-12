import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  detectCustomChromiumBrowsers,
  resolveCustomChromiumUserDataRoot,
  selectBrowserProfile
} from './browser-cookie-detection'
import { mergeCustomBrowserUserDataDir } from '../../../../shared/browser/profiles/custom-browser-user-data-dir'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function writeFakeChromiumUserData(root: string): void {
  mkdirSync(join(root, 'Default', 'Network'), { recursive: true })
  mkdirSync(join(root, 'Profile 2', 'Network'), { recursive: true })
  writeFileSync(join(root, 'Default', 'Network', 'Cookies'), 'sqlite-stub')
  writeFileSync(join(root, 'Profile 2', 'Network', 'Cookies'), 'sqlite-stub')
  writeFileSync(
    join(root, 'Local State'),
    JSON.stringify({
      profile: {
        info_cache: {
          Default: { name: '主账号', user_name: 'main@gmail.com' },
          'Profile 2': { name: '工作号', user_name: 'work@company.com' }
        }
      }
    })
  )
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('custom Chrome / Chromium user data directory discovery', () => {
  it('discovers profiles with email labels from a custom User Data directory and supports switching profiles', async () => {
    const root = makeTempDir('coco-custom-chrome-')
    writeFakeChromiumUserData(root)

    const detected = await detectCustomChromiumBrowsers([
      { id: 'custom-lody', label: 'Lody Chrome', userDataDir: root }
    ])

    expect(detected).toHaveLength(1)
    expect(detected[0].sourceId).toBe('custom-lody')
    expect(detected[0].label).toBe('Lody Chrome')
    expect(detected[0].userDataDir).toBe(root)
    expect(detected[0].profiles).toEqual([
      { name: '主账号 (main@gmail.com)', directory: 'Default' },
      { name: '工作号 (work@company.com)', directory: 'Profile 2' }
    ])

    const switched = await selectBrowserProfile(detected[0], 'Profile 2')
    expect(switched).not.toBeNull()
    expect(switched?.selectedProfile).toBe('Profile 2')
    expect(switched?.cookiesPath).toBe(join(root, 'Profile 2', 'Network', 'Cookies'))
  })

  it('normalizes a selected Profile subdirectory up to its parent User Data root and deduplicates entries', async () => {
    const root = makeTempDir('coco-custom-chrome-sub-')
    writeFakeChromiumUserData(root)

    expect(await resolveCustomChromiumUserDataRoot(join(root, 'Profile 2'))).toBe(root)
    expect(await resolveCustomChromiumUserDataRoot(root)).toBe(root)

    const first = mergeCustomBrowserUserDataDir([], root, 'Lody Chrome')
    expect(first).toHaveLength(1)
    const deduped = mergeCustomBrowserUserDataDir(first, `${root}\\`, 'Lody Chrome Copy')
    expect(deduped).toHaveLength(1)
    expect(deduped[0].userDataDir).toBe(first[0].userDataDir)
  })

  it('skips missing or invalid custom directories safely and rejects path-traversal profile names', async () => {
    const emptyDir = makeTempDir('coco-custom-chrome-empty-')
    const detected = await detectCustomChromiumBrowsers([
      { id: 'missing', label: 'Missing', userDataDir: join(emptyDir, 'not-exist') },
      { id: 'empty', label: 'Empty', userDataDir: emptyDir }
    ])
    expect(detected).toEqual([])

    const validRoot = makeTempDir('coco-custom-chrome-valid-')
    writeFakeChromiumUserData(validRoot)
    const [browser] = await detectCustomChromiumBrowsers([
      { id: 'valid', label: 'Valid', userDataDir: validRoot }
    ])
    expect(await selectBrowserProfile(browser, '../Default')).toBeNull()
  })

  it('returns empty list when no custom directories are configured', async () => {
    expect(await detectCustomChromiumBrowsers([])).toEqual([])
  })
})
