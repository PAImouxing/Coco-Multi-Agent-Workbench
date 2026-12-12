import { dirname, join } from 'node:path'
import { pathExists } from '../../../storage/coco-async-file-io'
import { resolveChromiumCookiesPath } from '../chromium/chromium-cookie-path'
import {
  CHROMIUM_BROWSERS,
  browserRootPath,
  discoverProfiles,
  detectFirefox,
  firefoxProfilesRoot,
  isSafeBrowserProfileDirectory,
  type DetectedBrowser
} from './browser-cookie-source-profiles'
import {
  deriveCustomBrowserDirLabel,
  normalizeCustomBrowserDirPath,
  type CustomBrowserUserDataDir
} from '../../../../shared/browser/profiles/custom-browser-user-data-dir'
import { getCustomBrowserUserDataDirs } from './custom-browser-user-data-dirs-store'

export async function detectSafari(): Promise<DetectedBrowser | null> {
  if (process.platform !== 'darwin') {
    return null
  }
  const home = process.env.HOME ?? ''
  const candidates = [
    join(home, 'Library', 'Cookies', 'Cookies.binarycookies'),
    join(
      home,
      'Library',
      'Containers',
      'com.apple.Safari',
      'Data',
      'Library',
      'Cookies',
      'Cookies.binarycookies'
    )
  ]
  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      return {
        family: 'safari',
        label: 'Safari',
        cookiesPath: candidate,
        profiles: [{ name: 'Default', directory: 'Default' }],
        selectedProfile: 'Default'
      }
    }
  }
  return null
}

/** Accept either a Chromium User Data root or a direct Profile subdirectory inside it. */
export async function resolveCustomChromiumUserDataRoot(rawDir: string): Promise<string | null> {
  const normalized = normalizeCustomBrowserDirPath(rawDir)
  if (!normalized || !(await pathExists(normalized))) {
    return null
  }
  if (await pathExists(join(normalized, 'Local State'))) {
    return normalized
  }
  const parent = dirname(normalized)
  if (parent && parent !== normalized && (await pathExists(join(parent, 'Local State')))) {
    return parent
  }
  if (resolveChromiumCookiesPath(normalized)) {
    return parent && parent !== normalized ? parent : normalized
  }
  return normalized
}

export async function detectCustomChromiumBrowsers(
  customDirs: readonly CustomBrowserUserDataDir[] = getCustomBrowserUserDataDirs()
): Promise<DetectedBrowser[]> {
  const detected: DetectedBrowser[] = []
  const seenRoots = new Set<string>()
  for (const entry of customDirs) {
    const root = await resolveCustomChromiumUserDataRoot(entry.userDataDir)
    if (!root) {
      continue
    }
    const dedupKey = root.toLowerCase()
    if (seenRoots.has(dedupKey)) {
      continue
    }
    seenRoots.add(dedupKey)
    const profiles = discoverProfiles(root)
    const label = entry.label.trim() || deriveCustomBrowserDirLabel(root)
    for (const profile of profiles) {
      const profileDir = join(root, profile.directory)
      const cookiesPath = resolveChromiumCookiesPath(profileDir)
      if (cookiesPath) {
        detected.push({
          family: 'chromium',
          sourceId: entry.id,
          userDataDir: root,
          label,
          keychainService: 'Chrome Safe Storage',
          keychainAccount: 'Chrome',
          cookiesPath,
          profiles,
          selectedProfile: profile.directory
        })
        break
      }
    }
  }
  return detected
}

export async function detectInstalledBrowsers(
  customDirs: readonly CustomBrowserUserDataDir[] = getCustomBrowserUserDataDirs()
): Promise<DetectedBrowser[]> {
  const detected: DetectedBrowser[] = []
  for (const browser of CHROMIUM_BROWSERS) {
    const root = browserRootPath(browser)
    if (!root) {
      continue
    }
    const profiles = discoverProfiles(root)
    for (const profile of profiles) {
      const profileDir = join(root, profile.directory)
      const cookiesPath = resolveChromiumCookiesPath(profileDir)
      if (cookiesPath) {
        detected.push({
          family: browser.family,
          userDataDir: root,
          label: browser.label,
          keychainService: browser.keychainService,
          keychainAccount: browser.keychainAccount,
          cookiesPath,
          profiles,
          selectedProfile: profile.directory
        })
        break
      }
    }
  }

  for (const customBrowser of await detectCustomChromiumBrowsers(customDirs)) {
    detected.push(customBrowser)
  }

  const firefox = detectFirefox()
  if (firefox) {
    detected.push(firefox)
  }

  const safari = await detectSafari()
  if (safari) {
    detected.push(safari)
  }

  return detected
}

export async function selectBrowserProfile(
  browser: DetectedBrowser,
  profileDirectory: string
): Promise<DetectedBrowser | null> {
  if (!isSafeBrowserProfileDirectory(profileDirectory)) {
    return null
  }
  if (browser.family === 'firefox') {
    const profilesRoot = firefoxProfilesRoot()
    if (!profilesRoot) {
      return null
    }
    const cookiesPath = join(profilesRoot, profileDirectory, 'cookies.sqlite')
    if (!(await pathExists(cookiesPath))) {
      return null
    }
    return { ...browser, cookiesPath, selectedProfile: profileDirectory }
  }

  const browserDef = CHROMIUM_BROWSERS.find((b) => b.family === browser.family)
  const root = browser.userDataDir ?? (browserDef ? browserRootPath(browserDef) : null)
  if (!root) {
    return null
  }
  const profileDir = join(root, profileDirectory)
  const cookiesPath = resolveChromiumCookiesPath(profileDir)
  if (!cookiesPath) {
    return null
  }
  return {
    ...browser,
    cookiesPath,
    selectedProfile: profileDirectory
  }
}
